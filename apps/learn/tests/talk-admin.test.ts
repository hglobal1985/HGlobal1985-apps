/** 後台「溝通」那幾頁：換秘書、會後會中心、解除 LINE 綁定都按了就生效、可以復原；綁定名單找得到人；頻道的排法可以先試排。 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { CHANNEL_TUNE } from "../src/shared.ts";
import { U, start as line } from "./line-world.ts";
import { pic, start as locker } from "./locker-world.ts";
import { world } from "./world.ts";

test("總部秘書：換人按了就生效；復原回到原本的（還沒指定過就回到有「總部秘書」職務的人）", async () => {
  const w = await world();
  const s = w.as("super");
  const first = (await s.get("/admin/chat")).body;
  assert.deepEqual([first.auto, first.secretaries.map((x: any) => x.id)], [true, ["secretary"]]);
  assert.ok(first.centers.length > 1 && first.centers.every((x: any) => x.id && x.name), "有中心可以選");
  const r = (await s.put("/admin/chat/secretaries", { ids: ["secretary", "reviewer"] })).body;
  assert.deepEqual([r.auto, r.secretaries.map((x: any) => x.id).sort()], [false, ["reviewer", "secretary"]]);
  const again = (await s.put("/admin/chat/secretaries", { ids: ["reviewer"] })).body;
  await s.post(`/undo/${again.undo.id}`);
  assert.deepEqual((await s.get("/admin/chat")).body.secretaries.map((x: any) => x.id).sort(), ["reviewer", "secretary"]);
  await s.post(`/undo/${r.undo.id}`);
  assert.equal((await s.get("/admin/chat")).body.auto, true, "回到還沒指定過");
});

test("會後會中心：改了可以復原，修改紀錄查得到", async () => {
  const w = await world();
  const s = w.as("super");
  const { amg, centers } = (await s.get("/admin/chat")).body;
  const r = (await s.put("/admin/chat/amg", { units: [centers[0].id], ver: amg.ver })).body;
  assert.deepEqual(r.amg.units, [centers[0].id]);
  assert.equal((await s.put("/admin/chat/amg", { units: ["沒有這個"], ver: r.amg.ver })).status, 400);
  assert.equal((await s.get("/admin/settings/chat/log")).body.items[0].text, "已改會後會中心");
  await s.post(`/undo/${r.undo.id}`);
  assert.deepEqual((await s.get("/admin/chat")).body.amg.units, []);
  assert.equal((await w.as("partner").get("/admin/settings/chat/log")).status, 403);
});

test("官方 LINE：綁定名單可以找人；解除按錯了可以復原，被別人綁走的不會搶回來", async () => {
  const w = await line();
  const s = w.as("super");
  await w.bind(U(1), "partner");
  await w.bind(U(2), "partner");
  await w.bind(U(3), "consumer");
  assert.match((await s.get("/admin/line")).body.hook, /\/api\/v2\/line\/webhook$/);
  const name = w.cards.find((x) => x.id === "partner")!.name;
  assert.equal((await s.get("/admin/line/binds")).body.items.length, 2);
  const found = (await s.get(`/admin/line/binds?q=${encodeURIComponent(name)}`)).body.items;
  assert.deepEqual(found.map((x: any) => [x.person.id, x.lines]), [["partner", 2]]);
  assert.equal((await s.get("/admin/line/binds?q=沒有這個人")).body.items.length, 0);
  const r = (await s.del("/admin/line/binds/partner")).body;
  assert.equal(r.count, 2);
  assert.equal((await s.get("/admin/line/binds")).body.items.length, 1);
  // 復原以前，其中一個已經被別人綁走
  await w.bind(U(2), "newbie");
  await s.post(`/undo/${r.undo.id}`);
  const now = (id: string) => w.all("SELECT line_id AS id FROM line_binds WHERE member_id = ? ORDER BY line_id", id).map((x) => x.id);
  assert.deepEqual([now("partner"), now("newbie")], [[U(1)], [U(2)]]);
});

test("Line雲端頻道：還沒發布的排法可以先試排，不會存起來", async () => {
  const w = await locker();
  const old = await w.add("partner", "舊的.png", {}, pic("a"));
  const fresh = await w.add("president", "新的.png", {}, pic("b"));
  w.env.DB.raw.prepare("UPDATE locker_files SET created_at = '2026-01-01T00:00:00.000Z' WHERE id = ?").run(old.id);
  w.env.DB.raw.prepare("INSERT INTO counts (kind, target_id, views) VALUES ('file', ?, 5000)").run(old.id);
  const s = w.as("super");
  const top = async (tune: object) => (await s.post("/admin/channel/look", { ...CHANNEL_TUNE, explorePct: 0, ...tune })).body.items.map((x: any) => x.id);
  assert.deepEqual(await top({ wFresh: 10, wPop: 0 }), [fresh.id, old.id], "只看新不新");
  assert.deepEqual(await top({ wFresh: 0, wPop: 10 }), [old.id, fresh.id], "只看熱不熱門");
  assert.deepEqual((await s.get("/admin/channel")).body.value, CHANNEL_TUNE, "還沒發布");
  assert.equal((await w.as("partner").post("/admin/channel/look", {})).status, 403);
});

test("課表還沒上傳：到了日子排進「今天」；提醒過先收起來，隔幾天還沒上傳才再出現；這個月不用了可以復原", async () => {
  const w = await world();
  const s = w.as("super");
  const today = async (who = "super") => ((await w.as(who).get("/admin/today")).body.groups as any[]).find((g) => g.kind === "schedule")?.items[0];
  await s.put("/admin/schedule-remind", { change: { startDay: 1, everyDays: 3 } });
  const it = await today();
  assert.match(it.title, /月課表，還有 \d+ 個中心沒上傳/);
  assert.deepEqual(it.buttons.map((b: any) => b.label), ["提醒會長和音控", "這個月不用了"]);
  assert.equal(await today("reviewer"), undefined, "不能用這一頁的人看不到");
  const r = (await s.post(it.buttons[1].path, it.buttons[1].body)).body;
  assert.equal(await today(), undefined);
  await s.post(`/undo/${r.undo.id}`);
  assert.ok(await today(), "復原又出現");
  assert.ok((await s.post(it.buttons[0].path)).body.centers >= 1);
  assert.equal(await today(), undefined, "剛提醒過");
  w.env.DB.raw.exec("UPDATE day_marks SET day = '2026-01-01' WHERE name LIKE 'sched-ask:%'");
  assert.ok(await today(), "過了幾天還沒上傳，再問一次");
  await s.put("/admin/schedule-remind", { change: { on: true } });
  assert.equal(await today(), undefined, "自動提醒開著，不用他管");
  assert.equal((await s.post("/admin/schedule-remind/skip", { month: "亂寫" })).status, 400);
});
