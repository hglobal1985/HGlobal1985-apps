/** 舊網站的操作紀錄搬過來：每一種動作都換成看得懂的中文，機器看的字不留。 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { LOG_GROUPS, logSay } from "../src/shared.ts";

type New = { action: string; kind: string; target_id: string; detail: string };
type Old = { action: string; target_type?: string; target_id: string; detail: string };
type Tool = { logOf(r: Old, x: object): New | string; squash(list: object[], minutes?: number): { at: string }[]; fieldsText(s: string): string };
// 搬資料的程式沒有型別檔，用變數載入（型別檢查就不會去找）
const path = "../../../tools/move/lib/old-log.mjs";
const { logOf, squash, fieldsText } = (await import(new URL(path, import.meta.url).href)) as Tool;

const x = {
  course: (id: string) => (id === "c1" ? { id: "c1", title: "銅章會議" } : id === "gone" ? { id: null, title: "以前的課" } : null),
  lesson: (id: string) => ({ "c1-a": "第一集" })[id],
  series: (n: string) => (n === "美力之星" ? "s-1" : null),
  unit: (n: string) => (/195$/.test(n) ? "c-195" : null),
  person: (n: string) => (n === "林示範" ? "p-1" : null),
  member: (id: string) => id,
  brand: () => true,
  order: (id: string) => id === "O1",
  recipe: () => "番茄麵",
  sync: () => "c1",
};
const to = (action: string, target_id: string, detail = "", target_type = "") => logOf({ action, target_id, detail, target_type }, x);

test("改了哪些欄位寫成中文，同一件事只寫一次", () => {
  assert.equal(fieldsText("title,event_start,event_end"), "改了標題、日期");
  assert.equal(fieldsText('{"minRankCode":"none"}'), "改了獎銜限制");
  assert.equal(fieldsText("inviteCode｜48門"), "改了邀請碼");
  assert.equal(fieldsText("沒看過的欄位"), "");
});
test("教材的紀錄歸到那一門課；系統自己補的長度不搬", () => {
  assert.deepEqual(to("lesson.update", "c1-a", "sharer,sharer_rank"), { action: "course.update", kind: "course", target_id: "c1", detail: "「第一集」改了分享人、分享人的獎銜" });
  assert.equal(typeof to("lesson.update", "c1-a", "duration_minutes"), "string");
  assert.deepEqual(to("lesson.delete", "c1-b"), { action: "course.update", kind: "course", target_id: "c1", detail: "刪除教材" });
  assert.deepEqual(to("lesson.update", "blk-c1", "title"), { action: "course.update", kind: "course", target_id: "c1", detail: "教材改了標題" });
  // 課已經刪掉：至少寫得出名字。
  assert.deepEqual(to("lesson.reorder", "gone"), { action: "course.update", kind: "course", target_id: "", detail: "「以前的課」：調整順序" });
});
test("圖片鑰匙、會員編號不留在說明裡；中心照號碼對", () => {
  assert.deepEqual(to("course.cover_upload", "c1", "cover/c1/abc.jpg"), { action: "course.update", kind: "course", target_id: "c1", detail: "換了封面" });
  assert.deepEqual(to("center.edm_upload", "高雄 195", "center/xx/yy.jpg"), { action: "photo.add", kind: "center", target_id: "c-195", detail: "edm" });
  assert.deepEqual(to("sharer.link", "林示範", "01a2-會員編號"), { action: "person.link", kind: "person", target_id: "p-1", detail: "" });
  assert.deepEqual(to("recipe.author", "r1", "01a2-會員編號"), { action: "recipe.author", kind: "recipe", target_id: "r1", detail: "番茄麵" });
  assert.deepEqual(to("youtube_sync.create", "ys1", "PLxxxx"), { action: "import.add", kind: "course", target_id: "c1", detail: "YouTube 播放清單" });
});
test("報名：還在的才搬；拿掉的功能不搬，寫得出屬於哪一類", () => {
  assert.deepEqual(to("order.paid", "O1"), { action: "order.ok", kind: "order", target_id: "O1", detail: "" });
  assert.equal(to("order.paid", "O2"), "已經不在的報名");
  for (const a of ["webhook.profile_changed", "announcement.add", "order.payment_report", "member.delete_app_data", "group.create"]) assert.equal(typeof to(a, "x"), "string", a);
  assert.equal(to("沒看過的.動作", "x"), "看不懂的舊動作");
});
test("換出來的每一種，分類都找得到、中文都讀得懂", () => {
  const kinds = new Set<string>(LOG_GROUPS.flatMap((g) => g.kinds as readonly string[]));
  const all: [string, string, string?, string?][] = [
    ["short_link.set", "series", "美力之星 → star"], ["short_link.set", "category", "話題 → topic"], ["keyword.rename", "category", "話題 → 軟性話題"], ["keyword.remove", "series", "舊系列"], ["keyword.add", "category", "產品"],
    ["zone.move", "amway_material", "5"], ["achievement.draw_videos", "-", "added=33"], ["usage.owner_device.add", "device", "820x1180@2:ios:tablet"], ["filecat.create", "f1", "公益"], ["list_bg.create", "g1"], ["list_bg.delete", "g1"],
    ["search_synonyms.save", "x", "3"], ["search_settings.save", "x", "semBoost"], ["ui_config.update", "x", "seriesOrder,ribbons"], ["ui_config.update", "x", "share"], ["ai_models.set", "x", "{}"], ["editor.update", "m1", "洛杉磯:新增課程"],
    ["series.settings", "美力之星", '{"sheetStrip":"x"}'], ["series.apply", "美力之星", "category"], ["series.order", "美力之星", "9"], ["series.cover_upload", "美力之星", "series/x"], ["brand.create", "b1", "新品牌"], ["brand.logo_upload", "b1", "brand/x"],
    ["sharer.merge", "林示範", "a → b"], ["sharer.rename", "林示範", "a → b"], ["sharer.photo_cover", "林示範", "x"], ["sharer.photo_remove", "林示範", "x"], ["sharer.unlink", "林示範"], ["sharer.defaults", "林示範"], ["order.view_legal_name", "O1"],
    ["roster.export", "c1", "4"], ["roster.remove", "O1", "c1"], ["center.parking_set", "高雄 195", "https://x"], ["center.schedule_upload", "高雄 195", "2026-11"], ["cover_media.add", "rcp:r1", "k"], ["cover_media.add", "高雄 195", "k", "center"], ["youtube_sync.delete_with_materials", "ys", "40"],
  ];
  for (const [action, id, detail, type] of all) {
    const r = to(action, id, detail, type) as New;
    assert.equal(typeof r, "object", action);
    assert.ok(kinds.has(r.kind), `${action} 的分類 ${r.kind}`);
    assert.doesNotMatch(logSay(r.action, r.kind), /[a-z]/, `${r.action} 沒有中文`);
    assert.doesNotMatch(r.detail, /https?:|series\/|brand\/|semBoost|sheetStrip/, `${action} 的說明`);
  }
});
test("十分鐘內重複做同一件事只留最後一筆；隔久一點、換一件事都照留", () => {
  const at = (m: number) => new Date(Date.UTC(2026, 11, 1, 0, m)).toISOString();
  const r = (m: number, detail = "調整順序") => ({ at: at(m), by_id: "a", action: "course.update", kind: "course", target_id: "c1", detail });
  assert.deepEqual(squash([r(0), r(5), r(12), r(13, "改了標題"), r(40)]).map((v) => v.at), [at(12), at(13), at(40)]);
});
