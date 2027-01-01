/** 附件給誰下載（每門課、全站預設）、課程裡的三種身分、中心名字不帶數字代碼（杜杜龍 2026-12-29）。 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { plainNames } from "../src/domains/members/unit-names.ts";
import type { CourseKinds, CoursePage, StudioOptions } from "../src/shared.ts";
import { type Client, type World, world } from "./world.ts";

const page = async (as: Client, id = "c-night") => (await as.get<CoursePage>(`/courses/${id}`)).body;
const fileOf = (p: CoursePage) => p.lessons.flatMap((l) => l.files).find((f) => f.id === "f-l-n4")!;
const open = (as: Client, play: boolean) => as.post("/materials/f-l-n4/open", play ? { play } : {});
const put = async (w: World, edits: Record<string, [unknown, unknown]>) => {
  const r = await w.as("super").post("/studio/courses/c-night/publish", { edits });
  assert.equal(r.status, 200, JSON.stringify(r.body));
};

test("看得到就能打開來看；下載預設白金以上，每門課可以自己改；沒有資格的寫原因", async () => {
  const w = await world();
  const me = w.as("newbie");
  const p = await page(me);
  assert.equal(p.info.download, "白金以上");
  assert.match(fileOf(p).save!.title, /白金以上才能下載/);
  assert.equal((await open(me, true)).status, 200);
  const no = await open(me, false);
  assert.deepEqual([no.status, no.body.error.code], [403, "no_download"]);
  await put(w, { "c.download": ["", "member"] });
  assert.equal(fileOf(await page(me)).save, undefined, "可以下載的不用寫原因");
  assert.equal((await open(me, false)).status, 200);
  assert.equal((await page(me)).info.download, "登入的會員");
  const bad = await w.as("super").post("/studio/courses/c-night/publish", { edits: { "c.download": ["member", "rank:Nobody"] } });
  assert.equal(bad.status, 400);
});
test("預覽和下載分開設：課程可以設、單一檔案也可以；不能預覽的打不開、寫原因", async () => {
  const w = await world();
  const me = w.as("newbie");
  await put(w, { "c.look": ["", "rank:Platinum"] });
  assert.match(fileOf(await page(me)).look!.title, /白金以上/);
  assert.equal((await open(me, true)).status, 403);
  w.env.DB.raw.exec("UPDATE attachments SET look_who = 'member', save_who = 'member' WHERE id = 'f-l-n4'; UPDATE versions SET n = n + 1");
  w.env.MEMORY!.versionsAt = 0;
  await page(me);
  await w.drain();
  assert.deepEqual([fileOf(await page(me)).look, fileOf(await page(me)).save], [undefined, undefined], "檔案自己的先算");
  assert.deepEqual([(await open(me, true)).status, (await open(me, false)).status], [200, 200]);
});
test("全站預設在「開關和數字」改，沒有另外設的課跟著變；修改紀錄寫得出是誰", async () => {
  const w = await world();
  const boss = w.as("super");
  assert.equal((await boss.get<StudioOptions>("/studio/options")).body.download, "白金以上");
  const { value, ver } = (await boss.get("/admin/switches")).body;
  const r = await boss.put("/admin/switches", { change: { downloads: { ...value.downloads, who: "member" } }, ver });
  assert.equal(r.status, 200);
  assert.equal((await open(w.as("newbie"), false)).status, 200);
  assert.equal((await boss.put("/admin/switches", { change: { downloads: { who: "rank:Nobody" } } })).status, 400);
  const log = (await boss.get("/admin/settings/switches/log")).body.items;
  assert.match(JSON.stringify(log), /檔案預設給誰下載：白金以上 → 登入的會員/);
});
test("課程設定的四種身分：超級管理員改了馬上生效、可以復原；其他能編輯的人只能看", async () => {
  const w = await world();
  w.env.DB.raw.exec("UPDATE courses SET inherit = 0"); // 不跟著系列的才能單獨改
  const at = "/studio/courses/c-night/kinds";
  const boss = w.as("super");
  const was = (await boss.get<CourseKinds>(at)).body;
  assert.ok(was.can && !was.kinds!.consumer.on && !was.kinds!.consumer.own);
  assert.match((await page(w.as("consumer"))).solve!.steps.join(), /改我的身分.*安麗事業經營者.*審核通過就能看/);
  assert.equal((await w.as("secretary").get<CourseKinds>(at)).body.can, false);
  assert.equal((await w.as("secretary").post(at, { kinds: { consumer: "show" }, ver: was.ver })).status, 403);
  const r = await boss.post(at, { kinds: { consumer: "show" }, ver: was.ver });
  assert.deepEqual([r.status, r.body.kinds.consumer], [200, { on: true, own: true, plain: false }]);
  const now = await page(w.as("consumer"));
  assert.deepEqual([now.card.gate.open, now.solve, now.info.kinds.includes("consumer")], [true, null, true]);
  assert.equal((await boss.post(at, { kinds: { consumer: "hide" }, ver: was.ver })).status, 409, "拿舊的版本來改會擋");
  assert.equal((await boss.post(`/undo/${r.body.undo.id}`)).status, 200);
  assert.equal((await boss.get<CourseKinds>(at)).body.kinds!.consumer.own, false);
  assert.equal((await page(w.as("consumer"))).card.gate.open, false);
  assert.equal((await boss.post(at, { kinds: { nobody: "show" } })).status, 400);
});
test("中心名字後面的數字代碼：會員中心直接回來的內容也拿掉，別的字不碰", () => {
  const units = [{ kind: "center" as const, name: "示範中心", full: "示範中心 288" }];
  assert.deepEqual(plainNames({ a: "示範中心 288", b: ["示範中心 288", "示範中心 288 號"], n: 288 }, units), { a: "示範中心", b: ["示範中心", "示範中心 288 號"], n: 288 });
});
