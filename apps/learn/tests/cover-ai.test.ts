/** AI 挑影片封面、抓不到畫面的影片。全部用假的 AI 和假的畫面。 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { lens, pickBatch, tickPicks } from "../src/domains/media/pick.ts";
import { NoBrowser } from "../src/domains/media/shots.ts";
import { best, dropBlank, marksOf, personMark, sampleTimes, totalOf } from "../src/domains/media/score.ts";
import { encodePng } from "../src/domains/media/image.ts";
import { camera } from "../src/domains/media/frames.ts";
import { dueStills } from "../src/domains/media/stills.ts";
import { Job } from "../src/kernel/jobs.ts";
import { COVER_AI, type CoverAiBoard, type CoverList } from "../src/shared.ts";
import { type World, world } from "./world.ts";

const png = (n: number): Uint8Array => encodePng({ data: new Uint8ClampedArray(48 * 27 * 4).fill(40 + n), width: 48, height: 27 });
const job = (w: World) => new Job(w.env, w.exec, { roster: w.roster, id: w.id }, "test", 1, 9);
/** 直接改資料表以後，讓全站重新讀目錄。 */
const renew = (w: World) => w.env.DB.raw.exec("INSERT INTO versions (k, n) VALUES ('catalog', 1) ON CONFLICT(k) DO UPDATE SET n = n + 1");
const reply = (face: number) => JSON.stringify({ face, expression: 5, clear: 5, text: 0, noBlock: 5, overall: face, reason: "臉很清楚" });
type Made = { w: World; asked: number[]; shots: string[]; fail: { on: string } };
/** 每一支給 4 格；AI 給第三格最高分。 */
async function start(): Promise<Made> {
  const [asked, shots, fail]: [number[], string[], { on: string }] = [[], [], { on: "" }];
  const run = async (model: string, input: any): Promise<unknown> => {
    if (model.includes("detr")) return [{ label: "person", score: 0.9, box: { xmin: 10, ymin: 5, xmax: 30, ymax: 25 } }];
    asked.push(1);
    if (fail.on === "ai") throw new Error("3040: Capacity temporarily exceeded");
    const n = asked.length % 4;
    return { response: reply(n === 3 ? 10 : 2), usage: { prompt_tokens: 100, completion_tokens: 20 }, input };
  };
  const w = await world({ env: { AI: { run } } as never });
  lens.grab = async (_b, x) => {
    shots.push(x.target);
    if (fail.on === "shot") throw new Error("YouTube 擋住了");
    return [10, 20, 30, 40].map((sec, i) => ({ sec: x.lo + sec, bytes: png(i) }));
  };
  w.env.DB.raw.exec("UPDATE lessons SET created_at = ''; DELETE FROM cover_picks");
  renew(w);
  return { w, asked, shots, fail };
}
const video = (w: World) => w.one<{ id: string; play_id: string }>("SELECT l.id, l.play_id FROM lessons l JOIN media m ON m.id = l.media_id WHERE m.type = 'youtube' AND l.cover_key IS NULL AND l.thumb_sec IS NULL AND l.id = 'l-n1'");
const board = async (w: World) => (await w.as("super").get("/api/v3/admin/cover-ai")).body as CoverAiBoard;
const list = async (w: World, q = "") => (await w.as("super").get(`/api/v3/admin/cover-ai/list${q}`)).body as CoverList;
const again = (w: World, id: string) => w.as("super").post("/api/v3/admin/cover-ai/again", { target: `lesson:${id}` });

test("算分：抽格、淘汰全黑的、人站的位置、照比重加總、相近的只留一張", () => {
  assert.deepEqual(sampleTimes(0, 100, 2, 0), [25, 75]);
  assert.deepEqual(sampleTimes(10, 10, 5, 5), [10]);
  const size = { width: 100, height: 100 };
  const at = (xmin: number, ymin: number, xmax: number, ymax: number) => [{ label: "person", score: 0.9, box: { xmin, ymin, xmax, ymax } }];
  assert.equal(personMark(at(30, 20, 70, 80), size), 9);
  assert.equal(personMark(at(10, 40, 90, 100), size), 4, "前排的後腦勺");
  assert.equal(personMark([], size), 4);
  const f = (sec: number, len: number) => ({ sec, bytes: new Uint8Array(len) });
  assert.deepEqual(dropBlank([f(1, 100), f(2, 10), f(3, 90), f(4, 95)]).map((x) => x.sec), [1, 3, 4]);
  const all = { face: 10, expression: 10, clear: 10, text: 10, noBlock: 10, overall: 10 };
  assert.equal(totalOf(COVER_AI.weights, { first: 5, person: 10, marks: all }), 100);
  assert.equal(totalOf(COVER_AI.weights, { first: 10, person: 10 }), 40);
  const m = (sec: number, score: number) => ({ ...f(sec, 1), first: 1, person: 1, score });
  assert.deepEqual(best([m(10, 50), m(10.5, 60), m(20, 40)]).map((x) => x.sec), [10.5, 20]);
  assert.deepEqual(marksOf(`好的：${reply(12)}`)!.marks.face, 10);
  assert.equal(marksOf("我不知道"), null);
});

test("以前搬來的影片不會自己挑；有人按才排進去；挑好就換封面，同一段影片一起換", async () => {
  const { w, shots } = await start();
  await tickPicks(job(w));
  assert.equal(shots.length, 0);
  const b0 = await board(w);
  assert.ok(b0.lessons.rest > 1 && b0.lessons.wait === 0 && b0.usd === 0);
  assert.equal((await w.as("president").post("/api/v3/admin/cover-ai/all", { what: "rest" })).status, 403);
  assert.equal(((await w.as("super").post("/api/v3/admin/cover-ai/all", { what: "rest" })).body as { n: number }).n, b0.lessons.rest);
  assert.equal((await board(w)).lessons.wait, b0.lessons.rest);
  await w.drain(true);
  const { id, play_id } = video(w);
  assert.equal(new Set(shots).size, shots.length, "同一段影片只挑一次");
  assert.ok(shots.length <= COVER_AI.perRun, "一批不超過設定的支數");
  w.env.DB.raw.exec("DELETE FROM cover_picks");
  assert.equal((await again(w, id)).status, 200);
  await w.drain(true);
  const l = w.one<any>("SELECT ai_sec, still_key, still_src FROM lessons WHERE id = ?", id);
  const p = w.one<any>("SELECT * FROM cover_picks WHERE target LIKE 'lesson:%'");
  assert.equal(p.status, "done");
  assert.equal(JSON.parse(p.picks_json)[0].sec, l.ai_sec);
  assert.match(l.still_key, /^lesson\//);
  assert.ok(l.still_src.endsWith(`@${l.ai_sec}`));
  assert.equal(w.all("SELECT DISTINCT ai_sec FROM lessons WHERE play_id = ? AND thumb_sec IS NULL AND cover_key IS NULL", play_id).length, 1);
  // 後台換成第二張：之後全部重挑也不動它
  const me = w.as("super");
  const all = await list(w);
  const shown = all.items[0]!;
  assert.deepEqual([all.n.ai, all.n.mine, shown.target, shown.chosen, shown.manual, shown.own], [1, 0, p.target, 0, false, null], "挑好的排最前面，先用 AI 分數最高的那一張");
  assert.ok(all.n.none > 0 && all.n.all === all.n.ai + all.n.none, "還沒挑過的也看得到");
  assert.equal(shown.items[0]!.why, "臉很清楚");
  assert.equal((await me.post("/api/v3/admin/cover-ai/use", { target: p.target, at: 1 })).status, 200);
  assert.equal(w.one<any>("SELECT ai_sec FROM lessons WHERE id = ?", id).ai_sec, shown.items[1]!.sec);
  assert.deepEqual((await list(w, "?show=mine")).items.map((x) => [x.target, x.chosen]), [[p.target, 1]]);
  assert.equal((await list(w, `?q=${encodeURIComponent("沒有這種名字")}`)).n.all, 0);
  assert.equal((await w.as("president").get("/api/v3/admin/cover-ai/list")).status, 403);
  await me.post("/api/v3/admin/cover-ai/all", { what: "lessons" });
  assert.equal(w.one<any>("SELECT status FROM cover_picks WHERE target = ?", p.target).status, "done");
  // 改回自動：回到分數最高的那一張
  assert.equal((await me.post("/api/v3/admin/cover-ai/auto", { target: p.target })).status, 200);
  assert.equal(w.one<any>("SELECT ai_sec FROM lessons WHERE id = ?", id).ai_sec, shown.items[0]!.sec);
  assert.equal((await list(w, "?show=ai")).items[0]!.manual, false);
  // 編輯課程時自己選了封面的：看得到用哪一張，但不能在這裡換掉
  w.env.DB.raw.exec(`UPDATE lessons SET thumb_sec = 33 WHERE play_id = '${play_id}'`);
  renew(w);
  assert.ok((await list(w, "?show=mine")).items[0]!.own);
  assert.equal((await me.post("/api/v3/admin/cover-ai/use", { target: p.target, at: 1 })).status, 409);
  // 取消排隊
  await me.del("/api/v3/admin/cover-ai/wait");
  assert.equal(w.one<any>("SELECT COUNT(*) n FROM cover_picks WHERE status = 'wait'").n, 0);
});

test("新加的影片自動挑；換了起訖重挑；關掉總開關就停", async () => {
  const { w, shots } = await start();
  const { id } = video(w);
  w.env.DB.raw.exec(`UPDATE lessons SET created_at = '2026-12-20T00:00:00.000Z' WHERE id = '${id}'`);
  renew(w);
  const hour = () => { const j = job(w); Object.defineProperty(j, "ms", { value: Date.parse("2026-12-26T04:01:00Z") }); return j; };
  await tickPicks(hour());
  assert.equal(shots.length, 1);
  await tickPicks(hour());
  assert.equal(shots.length, 1, "挑好的不會再挑");
  w.env.DB.raw.exec(`UPDATE lessons SET start_sec = 60 WHERE id = '${id}'`);
  renew(w);
  await tickPicks(hour());
  assert.equal(shots.length, 2);
  assert.equal((await w.as("super").put("/api/v3/admin/settings/cover-ai", { change: { on: false } })).status, 200);
  assert.equal((await w.as("super").post("/api/v3/admin/cover-ai/all", { what: "rest" })).status, 409);
  assert.equal((await list(w)).items.find((x) => x.target === `lesson:${id}`)!.items.length > 1, true, "挑好的照樣看得到");
});

test("YouTube 連續失敗兩支就休息；AI 額度用完就停，不算那一支失敗", async () => {
  const { w, shots, fail } = await start();
  fail.on = "shot";
  await w.as("super").post("/api/v3/admin/cover-ai/all", { what: "rest" });
  await w.drain(true);
  assert.equal(w.one<any>("SELECT COUNT(*) n FROM cover_picks WHERE status = 'fail' AND note = 'YouTube 擋住了'").n, 2);
  assert.ok((await board(w)).restUntil);
  // 雲端瀏覽器停了（免費時數快用完）：留在排隊的地方，不算失敗。
  const before = w.one<any>("SELECT COUNT(*) n FROM cover_picks WHERE status = 'wait'").n;
  assert.ok(before);
  const [grab, seen] = [lens.grab, shots.length];
  lens.grab = async () => { throw new NoBrowser("免費時數快用完了"); };
  w.env.DB.raw.exec("UPDATE cover_picks SET at = '2020-01-01T00:00:00.000Z' WHERE status = 'fail'");
  assert.match(await pickBatch(job(w)), /快用完了/);
  assert.equal(w.one<any>("SELECT COUNT(*) n FROM cover_picks WHERE status = 'wait'").n, before);
  w.env.DB.raw.exec("UPDATE cover_picks SET at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE status = 'fail'");
  lens.grab = grab;
  assert.equal(shots.length, seen);
  const n = shots.length;
  await pickBatch(job(w));
  assert.equal(shots.filter((x) => x.startsWith("lesson:")).length, n, "休息的時候不碰 YouTube");
  w.env.DB.raw.exec("DELETE FROM cover_picks WHERE status = 'fail'; INSERT OR REPLACE INTO ai_usage (day, neurons) VALUES (strftime('%Y-%m-%d', 'now'), 9000)");
  fail.on = "";
  const note = await pickBatch(job(w));
  assert.match(note, /額度/);
  assert.equal(w.one<any>("SELECT COUNT(*) n FROM cover_picks WHERE status = 'fail'").n, 0);
});

test("自己選的那一秒是 AI 挑過的：直接用現成的那一張；抓不到的可以再試一次", async () => {
  const { w } = await start();
  const { id } = video(w);
  await again(w, id);
  await w.drain(true);
  const sec = JSON.parse(w.one<any>("SELECT picks_json FROM cover_picks WHERE target LIKE 'lesson:%'").picks_json)[1].sec;
  const real = camera.shoot;
  let shot = 0;
  camera.shoot = async () => (shot++, null);
  try {
    w.env.DB.raw.exec(`UPDATE lessons SET thumb_sec = ${sec}, still_due = '2020-01-01T00:00:00.000Z' WHERE id = '${id}'`);
    await dueStills(job(w));
    assert.equal(shot, 0);
    assert.ok(w.one<any>("SELECT still_src FROM lessons WHERE id = ?", id).still_src.endsWith(`@${sec}`));
    w.env.DB.raw.exec(`UPDATE lessons SET thumb_sec = 5, still_tries = 5, still_due = NULL WHERE id = '${id}'`);
    renew(w);
    const me = w.as("super");
    const b = (await me.get("/api/v3/admin/cover-rules")).body as { items: { id: string }[]; sum: { all: number } };
    assert.deepEqual(b.items.map((x) => x.id), [id]);
    assert.equal(((await me.post("/api/v3/admin/cover-rules/again", {})).body as { n: number }).n, 1);
    assert.ok(w.one<any>("SELECT still_due FROM lessons WHERE id = ?", id).still_due);
  } finally {
    camera.shoot = real;
  }
});

test("舊照片重新壓縮：只動太大的封面、海報、相簿；按了才開始、可以停、每張只壓一次", async () => {
  const { isFat, saveFat, shrinkSome } = await import("../src/domains/media/shrink.ts");
  assert.deepEqual([isFat("edm/c/a.jpg", 900_000), isFat("edm/c/a.jpg", 9000), isFat("lesson/p/a.jpg", 900_000), isFat("brand/b/a.png", 900_000)], [true, false, false, false]);
  const { fakeImages } = await import("../../../packages/devkit/src/index.ts");
  const w = await world({ env: { IMAGES: fakeImages() } as never });
  const big = new Uint8Array(600_000);
  big.set(png(1));
  await w.env.MEDIA.put("edm/c-night/big.jpg", big);
  await saveFat(job(w), [{ key: "edm/c-night/big.jpg", bytes: big.length }, { key: "cover/c-new/big.jpg", bytes: 700_000 }]);
  const me = w.as("super");
  assert.equal((await me.get("/api/v3/admin/shrink")).body.left, 2);
  await shrinkSome(job(w));
  assert.equal((await w.env.MEDIA.head("edm/c-night/big.jpg"))!.size, 600_000, "沒有按就不動");
  assert.equal((await me.post("/api/v3/admin/shrink", { on: true })).body.on, true);
  await w.drain(true);
  const b = (await me.get("/api/v3/admin/shrink")).body;
  assert.deepEqual([b.left, b.done, b.on], [0, 1, false]);
  assert.ok(b.saved > 0 && (await w.env.MEDIA.head("edm/c-night/big.jpg"))!.size < 600_000);
  await saveFat(job(w), [{ key: "edm/c-night/big.jpg", bytes: 600_000 }]);
  assert.equal((await me.get("/api/v3/admin/shrink")).body.left, 0, "壓過的不會再排進來");
  assert.equal((await w.as("president").get("/api/v3/admin/shrink")).status, 403);
});
test("改了海報的欄位：以前讀過的照新的重新整理，字不用重讀", async () => {
  const seen: string[] = [];
  const run = async (_m: string, x: any) => (seen.push(JSON.stringify(x)), { response: JSON.stringify({ 地點: "台中" }), usage: { prompt_tokens: 50, completion_tokens: 10 } });
  const w = await world({ env: { AI: { run } } as never });
  w.env.DB.raw.exec("DELETE FROM image_texts; INSERT INTO image_texts (image, kind, state, text, at) VALUES ('edm/a/1.jpg', 'poster', 'done', '地點 台中', '2026-01-01'), ('album/a/1.jpg', 'photo', 'done', '別動', '2026-01-01')");
  const me = w.as("super");
  assert.equal((await me.put("/api/v3/admin/settings/posters", { change: { list: [{ name: "地點", hint: "在哪裡" }] } })).status, 200);
  assert.equal((await me.post("/api/v3/admin/posters/again", {})).body.n, 1);
  await w.drain(true);
  assert.equal(seen.length, 1);
  assert.deepEqual(JSON.parse(w.one<any>("SELECT fields_json FROM image_texts WHERE image = 'edm/a/1.jpg'").fields_json), [["地點", "台中"]]);
  assert.equal((await me.get("/api/v3/admin/posters")).body.busy, null);
});
