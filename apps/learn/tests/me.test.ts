/** 「我的」：格子照身分排、數字、學習紀錄、按讚的內容、上台紀錄、訂閱的人。 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { type Followers, type MeHistory, type MeLikes, type MePage, type MeStage, ME_TILE_KEYS, cleanMeTiles, twDay } from "../src/shared.ts";
import { type World, world } from "./world.ts";

type Who = Parameters<World["as"]>[0];
const me = async (w: World, who: Who) => (await w.as(who).get<MePage>("/me")).body;
/** 看過的影片：[播放編號, 課程, 看到幾成, 幾號看的]。100＝看完。 */
const saw = (w: World, who: string, list: [string, string, number, string][]): void =>
  w.env.WATCH.raw.exec(`INSERT INTO watch (member_id, play_id, lesson_id, course_id, cells, pct, pos_sec, seconds, done_at, first_at, last_at) VALUES ${list.map(([play, course, pct, at]) => `('${who}', '${play}', 'x', '${course}', '', ${pct}, 30, 60, ${pct === 100 ? `'${at}'` : "NULL"}, '${at}', '${at}')`).join(", ")}`);
const day = (n: number) => `2026-12-${String(n).padStart(2, "0")}T01:00:00.000Z`;

test("格子：訪客也看得到；每種身分照總部排的順序，沒排到的接在後面、一格都不會少", async () => {
  const w = await world();
  const g = await me(w, "guest");
  assert.deepEqual([g.learn, g.resume, g.notes, g.off], [null, [], {}, {}]);
  assert.equal(g.tiles.length, ME_TILE_KEYS.length);
  const next = { ...cleanMeTiles(null), partner: ["orders", "pass", "沒有這格"] };
  assert.equal((await w.as("super").put("/admin/settings/me-tiles", { change: next })).status, 200);
  assert.equal((await w.as("partner").put("/admin/settings/me-tiles", { change: next })).status, 403);
  const p = (await me(w, "partner")).tiles;
  assert.deepEqual(p.slice(0, 2), ["orders", "pass"]);
  assert.deepEqual([...p].sort(), [...ME_TILE_KEYS].sort());
  assert.deepEqual((await me(w, "consumer")).tiles, cleanMeTiles(null).consumer);
});

test("數字：學習時數、連續天數和首頁一樣；每一格右邊的小字；不能用的說原因", async () => {
  const w = await world();
  const ago = (n: number) => twDay(Date.now() - n * 86_400_000);
  w.env.WATCH.raw.exec(`INSERT INTO learn_totals (member_id, seconds, lessons) VALUES ('partner', 7200, 3); INSERT INTO watch_days (day, member_id, unit_id, seconds, lessons) VALUES ('${ago(1)}', 'partner', 'u1', 600, 1)`);
  await w.as("partner").post("/home/water", {});
  w.env.DB.raw.exec(`DELETE FROM lists; DELETE FROM orders WHERE member_id = 'partner'; DELETE FROM follows;
    INSERT INTO lists (id, member_id, title, slug, created_at, updated_at) VALUES ('x1', 'partner', '一', 'a', '${day(1)}', '${day(1)}'), ('x2', 'partner', '二', 'b', '${day(1)}', '${day(1)}');
    INSERT INTO follows (member_id, kind, target_id, at) VALUES ('newbie', 'channel', 'partner', '${day(1)}'), ('super', 'channel', 'partner', '${day(2)}')`);
  const p = await me(w, "partner");
  assert.deepEqual(p.learn, { seconds: 7200, lessons: 3, streak: 2 });
  assert.equal(p.fans, 2);
  assert.equal(p.notes.lists, "2 份");
  assert.equal(p.notes.orders, undefined);
  assert.match(p.notes.stage!, /^\d+ 堂$/);
  const o = await me(w, "outsider");
  assert.ok(o.off.channel);
  assert.match(o.off.space!, /以上才能用/);
  const f = (await w.as("guest").get<Followers>("/followers?kind=channel&id=partner")).body;
  assert.deepEqual([f.n, f.items.map((x) => x.id)], [2, ["super", "newbie"]]);
  assert.equal((await w.as("guest").get("/followers?kind=亂寫&id=partner")).status, 400);
});

test("學習紀錄：學習中和已看完；只打開沒看的、下架的不列；拿掉一門課可以復原", async () => {
  const w = await world();
  saw(w, "partner", [["l-n1", "c-night", 40, day(5)], ["l-n2", "c-night", 20, day(6)], ["l-g1", "c-good", 100, day(7)], ["l-new1", "c-new", 0, day(8)], ["l-o1", "c-old", 50, day(9)], ["l-k1", "c-link", 50, day(4)]]);
  const at = async (q = "") => (await w.as("partner").get<MeHistory>(`/me/history${q}`)).body;
  let h = await at();
  assert.deepEqual([h.items.map((x) => [x.tile.id, x.pct]), h.open, h.done], [[["l-n2", 20], ["l-n1", 40], ["l-k1", 50]], 3, 1]);
  assert.deepEqual((await at("?tab=done")).items.map((x) => x.tile.id), ["l-g1"]);
  assert.deepEqual((await me(w, "partner")).resume.map((x) => x.tile.id), ["l-n2", "l-n1", "l-k1"]);
  await w.as("partner").post("/courses/c-night/hide", {});
  // 沒打開過的課沒有紀錄可以藏，先記一筆再拿掉。
  w.env.WATCH.raw.exec("INSERT OR REPLACE INTO course_state (member_id, course_id, opened_at, hidden) VALUES ('partner', 'c-night', '2026-12-05', 0)");
  await w.as("partner").post("/courses/c-night/hide", {});
  h = await at();
  assert.deepEqual([h.items.map((x) => x.tile.id), h.open], [["l-k1"], 1]);
  assert.deepEqual((await me(w, "partner")).resume.map((x) => x.tile.id), ["l-k1"]);
  await w.as("partner").post("/courses/c-night/hide", { on: false });
  assert.equal((await at()).open, 3);
  assert.equal((await w.as("guest").get("/me/history")).status, 401);
});

test("學習紀錄：一頁三十筆，同一秒的也不會漏或重複", async () => {
  const w = await world();
  const ids = Array.from({ length: 40 }, (_, i) => `m${i}`);
  w.env.DB.raw.exec(`INSERT INTO lessons (id, course_id, pos, title, play_id, media_id, minutes, created_at) SELECT value, 'c-good', 50 + key, '第' || key, value, (SELECT media_id FROM lessons WHERE id = 'l-g1'), 4, '${day(1)}' FROM json_each('${JSON.stringify(ids)}'); UPDATE versions SET n = n + 1`);
  saw(w, "newbie", ids.map((id, i) => [id, "c-good", 50, day(i < 35 ? 9 : 8)]));
  const a = (await w.as("newbie").get<MeHistory>("/me/history")).body;
  const b = (await w.as("newbie").get<MeHistory>(`/me/history?after=${encodeURIComponent(a.next!)}`)).body;
  assert.deepEqual([a.items.length, b.items.length, b.next, a.open], [30, 10, null, 40]);
  assert.equal(new Set([...a.items, ...b.items].map((x) => x.tile.id)).size, 40);
});

test("按讚的內容：影片、照片、短影音都列，下架的不列；上台紀錄一堂一列", async () => {
  const w = await world();
  w.env.DB.raw.exec(`DELETE FROM likes; INSERT INTO clips (id, kind, target_id, title, file_key, seconds, width, height, created_at, updated_at) VALUES ('clip1', 'series', 's-night', '精彩一刻', 'a.mp4', 50, 1080, 1920, '${day(1)}', '${day(1)}');
    INSERT INTO likes (kind, target_id, member_id, at) VALUES ('play', 'l-n1', 'partner', '${day(3)}'), ('play', 'l-o1', 'partner', '${day(4)}'), ('clip', 'clip1', 'partner', '${day(5)}'), ('comment', 'c1', 'partner', '${day(6)}'); UPDATE versions SET n = n + 1`);
  const l = (await w.as("partner").get<MeLikes>("/me/likes")).body;
  assert.deepEqual(l.items.map((x) => [x.id, x.path]), [["clip1", "/reel/clip1"], ["l-n1", l.items[1]!.path]]);
  const s = (await w.as("partner").get<MeStage>("/me/stage")).body;
  assert.equal(s.person, "林示範");
  assert.ok(s.items.length >= 5);
  assert.equal(s.items.some((x) => x.course.id === "c-old"), false);
  assert.deepEqual((await w.as("newbie").get<MeStage>("/me/stage")).body, { person: null, items: [] });
});
