/** 管理中心「今天」的排列（features/admin/today/model.ts）。 */
import assert from "node:assert/strict";
import { test } from "node:test";
import type { TodayPage } from "../../../packages/shared/src/admin.ts";
import { leftOf, sideOf, splitLine, tasksOf, without } from "../src/features/admin/today/model.ts";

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
});
test("滑得夠遠或甩得夠快才算", () => {
  assert.equal(sideOf(150, 0, 350), "right");
  assert.equal(sideOf(-60, -0.9, 350), "left");
  assert.equal(sideOf(60, 0.1, 350), null);
});
