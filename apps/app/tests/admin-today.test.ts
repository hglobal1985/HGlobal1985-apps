/** 管理中心「今天」的排列（features/admin/today/model.ts）。 */
import assert from "node:assert/strict";
import { test } from "node:test";
import type { TodayPage } from "../../../packages/shared/src/admin.ts";
import { alike, callsOf, leftOf, packsOf, sideOf, splitLine, tasksOf, without } from "../src/features/admin/today/model.ts";

const page: TodayPage = {
  n: 13,
  groups: [
    { kind: "order", label: "報名待審核", icon: "ph-ticket-fill", n: 12, items: [
      { id: "order:1", kind: "order", title: "林示範 想報名《示範課》", at: "2026-12-25T01:00:00.000Z", lines: ["中心：示範中心", "第一次報名"], buttons: [{ label: "通過", path: "/x", tone: "main" }, { label: "先不要", path: "/y", tone: "no" }, { label: "改成別的中心", path: "/z" }] },
      { id: "order:2", kind: "order", title: "王範例 想報名《示範課》", at: "2026-12-25T03:00:00.000Z" },
    ] },
    { kind: "tag", label: "新標籤", n: 1, items: [{ id: "tag:1", kind: "tag", title: "想新增標籤", at: "2026-12-25T02:00:00.000Z", buttons: [{ label: "好", path: "/a" }] }] },
  ],
  down: [],
  alerts: [{ kind: "quota", group: "quota", label: "免費額度快用完了", desc: "", link: "/admin/x", n: 1, note: "剩 3%", off: false, checkedAt: null }],
  doing: [],
  site: null,
};

test("新的在前面、主動提醒接在後面、晚點再看的放最後", () => {
  assert.deepEqual(tasksOf(page).map((t) => t.key), ["order:2", "tag:1", "order:1", "watch:quota"]);
  assert.deepEqual(tasksOf(page, ["tag:1", "order:2"]).map((t) => t.key), ["order:1", "watch:quota", "tag:1", "order:2"]);
  assert.equal(leftOf(page), 14);
});
test("兩顆主要的按鈕、其他選擇；只有一顆也算主要的", () => {
  const [, tag, order, watch] = tasksOf(page);
  assert.deepEqual([order!.main?.label, order!.no?.label, order!.more.map((b) => b.label)], ["通過", "先不要", ["改成別的中心"]]);
  assert.deepEqual([tag!.main?.label, tag!.no], ["好", null]);
  assert.deepEqual([watch!.main, watch!.link, watch!.lines], [null, "/admin/x", ["剩 3%"]]);
  assert.deepEqual(splitLine("中心：示範中心"), { k: "中心", v: "示範中心" });
  assert.deepEqual(splitLine("第一次報名"), { k: "", v: "第一次報名" });
});
test("按下去先拿掉那一件，數字跟著少；全部做完那一種就不見", () => {
  const next = without(page, "tag:1");
  assert.deepEqual([next.n, next.groups.map((g) => g.kind)], [12, ["order"]]);
  assert.equal(without(page, "order:1").n, 12);
  // AI助理 那裡的那一份沒有主動提醒（2026-12-27 就是少了這個，按「通過」整個沒有送出去）。
  const { n, groups, down } = page;
  assert.deepEqual(without({ n, groups, down }, "tag:1"), { n: 12, groups: [groups[0]], down });
});
test("滑得夠遠或甩得夠快才算", () => {
  assert.equal(sideOf(150, 0, 350), "right");
  assert.equal(sideOf(-60, -0.9, 350), "left");
  assert.equal(sideOf(60, 0.1, 350), null);
});
test("同一種很多件：可以一起按；要先填一句話的、主要那一顆不一樣的不算", () => {
  const b = (id: string, more: object = {}) => ({ label: "通過", path: "/orders/review", body: { ids: [id], ok: true }, tone: "main" as const, many: true as const, ...more });
  const item = (id: string, more: object = {}) => ({ id: `order:${id}`, kind: "order", title: id, at: "2026-12-25T01:00:00.000Z", buttons: [b(id, more)] });
  const of = (...items: ReturnType<typeof item>[]) => tasksOf({ ...page, groups: [{ kind: "order", label: "報名待審核", n: items.length, items }], alerts: [] });
  const two = of(item("a"), item("b"), item("c", { label: "接回林示範" }));
  assert.deepEqual(alike(two, two[0]).map((t) => t.key), ["order:a", "order:b"]);
  assert.deepEqual(alike(two, two[2]), [], "只有自己一件");
  const asks = of(item("a", { ask: { field: "why", hint: "" } }), item("b", { ask: { field: "why", hint: "" } }));
  assert.deepEqual(alike(asks, asks[0]), []);
  assert.deepEqual(packsOf({ ...page, groups: [{ kind: "order", label: "報名待審核", n: 9, items: [item("a"), item("b")] }], alerts: [] }, of(item("a"), item("b"))).map((p) => [p.kind, p.n, p.list.length, p.link]), [["order", 9, 2, null]]);
  const lost = { ...page, groups: [{ kind: "unsorted", label: "還沒歸到系列的課", n: 28, link: "/admin/content?series=x", items: [{ id: "unsorted:1", kind: "unsorted", title: "一", at: "" }] }], alerts: [] };
  assert.deepEqual(packsOf(lost, tasksOf(lost)).map((p) => p.link), ["/admin/content?series=x"], "沒有按鈕的，換到可以一起改的那一頁");
  // 說好可以合起來的合成一次送，其他的一件送一次。
  assert.deepEqual(callsOf([{ key: "1", b: b("a") }, { key: "2", b: b("b") }], { why: "好" }), [{ method: "POST", path: "/orders/review", body: { ids: ["a", "b"], ok: true, why: "好" }, keys: ["1", "2"] }]);
  assert.equal(callsOf([{ key: "1", b: { label: "上線", path: "/recipes/1/review" } }, { key: "2", b: { label: "上線", path: "/recipes/2/review" } }]).length, 2);
});
