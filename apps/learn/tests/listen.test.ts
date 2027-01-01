/** 聽課模式：整門課、整份清單、自己排的那幾筆；看不到的不給；關掉螢幕能不能繼續；會員中心沒回答時不可以把清單清掉。 */
import assert from "node:assert/strict";
import { test } from "node:test";
import type { CoursePage, Heard, HeardList, ListenMore, PlayInfo } from "../src/shared.ts";
import { Job } from "../src/kernel/jobs.ts";
import { cookieName } from "../src/kernel/session.ts";
import { tickSmall } from "../src/domains/speech/small.ts";
import { courseRows } from "../dev/seed.ts";
import { type World, world } from "./world.ts";

const secret = { env: { MEDIA_URL_SECRET: "test-key" } };
const ask = async (w: World, who: string, q: string) => (await w.as(who).get<{ items: Heard[] }>(`/listen?${q}`)).body.items;
const ids = (l: readonly Heard[]) => l.map((x) => x.tile.id);
async function fresh(w: World) {
  w.env.DB.raw.exec("UPDATE versions SET n = n + 1; INSERT INTO versions (k, n) VALUES ('speech', 1) ON CONFLICT(k) DO UPDATE SET n = n + 1");
  w.env.MEMORY!.versionsAt = 0;
  await w.as("guest").get("/listen?ids=l-n1");
  await w.drain();
}

test("整門課照順序，只給有影音、打得開的；從某一筆開始就從那裡接下去", async () => {
  const w = await world(secret);
  const page = (await w.as("partner").get<CoursePage>("/courses/c-night")).body;
  const want = page.lessons.filter((l) => l.media && !page.full.includes(l.id)).map((l) => l.id);
  assert.ok(want.length >= 3);
  assert.deepEqual(ids(await ask(w, "partner", "course=c-night")), want);
  assert.deepEqual(ids(await ask(w, "partner", `course=c-night&from=${want[1]}`)), want.slice(1));
  assert.ok((await ask(w, "partner", "course=c-night")).every((x) => x.course === "c-night" && x.tile.path.startsWith("/night/2026?") && x.tile.gate === null));
  assert.deepEqual(await ask(w, "guest", "course=c-class"), [], "還沒報名的課，一筆都不給");
  assert.equal((await w.as("partner").get("/listen?course=nothere")).status, 404);
});

test("YouTube 影片存過聲音檔的，關掉螢幕也會繼續；播放資料多給一個聲音檔的網址", async () => {
  const w = await world(secret);
  const ref = w.one<{ ref: string }>("SELECT m.ref FROM lessons l JOIN media m ON m.id = l.media_id WHERE l.id = 'l-n1'")!.ref;
  const dark = async () => (await ask(w, "partner", "ids=l-n1"))[0]!.dark;
  const sound = async () => (await w.as("partner").get<PlayInfo>("/lessons/l-n1/play")).body.sound;
  w.env.DB.raw.exec("DELETE FROM yt_audio");
  await fresh(w);
  assert.deepEqual([await dark(), await sound()], [false, null]);
  w.env.DB.raw.exec(`INSERT INTO yt_audio (video, audio_key, bytes, way, created_at) VALUES ('${ref}', 'yt-audio/${ref}.mp3', 9, 'catcher', '2026-12-01')`);
  await fresh(w);
  assert.equal(await dark(), true);
  assert.match((await sound())!, /^\/api\/v2\/media\/audio\?k=yt-audio%2F/);
});

test("壓小的那一份：Mac 放上檔案桶、記下來以後才會給；原本的照樣給，存到手機的可以選", async () => {
  const w = await world(secret);
  const ref = w.one<{ ref: string }>("SELECT m.ref FROM lessons l JOIN media m ON m.id = l.media_id WHERE l.id = 'l-n1'")!.ref;
  w.env.DB.raw.exec(`DELETE FROM yt_audio; INSERT INTO yt_audio (video, audio_key, bytes, way, created_at) VALUES ('${ref}', 'yt-audio/${ref}.m4a', 9, 'rapid', '2027-01-01')`);
  await fresh(w);
  const info = async () => (await w.as("partner").get<PlayInfo>("/lessons/l-n1/play")).body;
  const file = async (q: string) => (await w.as("partner").get<{ url: string }>(`/lessons/l-n1/sound${q}`)).body.url;
  assert.equal((await info()).opus, null);
  assert.equal(await file("?opus=1"), (await info()).sound, "還沒有壓小的，給原本的");
  await w.env.MEDIA.put(`yt-audio/s/${ref}.m4a`, "small");
  await w.env.MEDIA.put("yt-audio/s/奇怪的名字.m4a", "no");
  const job = new Job(w.env, w.exec, { roster: w.roster, id: w.id }, "speech.small", 1, 5);
  assert.match((await tickSmall(job)).note, /新的 1 支，還有 0 支/);
  assert.equal((await tickSmall(job)).note, "都壓好了");
  await fresh(w);
  await info(); // 先給記憶體裡的舊的，背景換成新的
  await w.drain();
  const i = await info();
  assert.match(i.opus!, /k=yt-audio%2Fs%2F/);
  assert.doesNotMatch(i.sound!, /k=yt-audio%2Fs%2F/);
  assert.deepEqual([await file("?opus=1"), await file("")], [i.opus, i.sound]);
});

test("整份清單：課程展開成一筆一筆，重複的只留一次；中心、照片這些跳過", async () => {
  const w = await world(secret);
  w.env.DB.raw.exec(`INSERT INTO lists (id, member_id, title, slug, created_at, updated_at) VALUES ('li1', 'partner', '通勤聽', 'go', '2026-12-01', '2026-12-01')`);
  for (const [i, [kind, ref]] of [["lesson", "l-n2"], ["course", "c-night"], ["center", "tpe"], ["lesson", "l-g1"]].entries()) w.env.DB.raw.exec(`INSERT INTO list_items (id, list_id, kind, ref, pos, at) VALUES ('i${i}', 'li1', '${kind}', '${ref}', ${i}, '2026-12-01')`);
  const got = ids(await ask(w, "partner", "list=li1"));
  assert.equal(got[0], "l-n2");
  assert.ok(got.includes("l-n1") && got.at(-1) === "l-g1");
  assert.equal(new Set(got).size, got.length);
});

test("手機裡排好的：拿新的名稱，刪掉的、現在不能聽的不回；會員中心沒回答時說一聲，手機才不會把清單清掉", async () => {
  const w = await world(secret);
  assert.deepEqual(ids(await ask(w, "partner", "ids=l-n2~c-night,nothere,l-n1")), ["l-n2", "l-n1"]);
  assert.deepEqual(await ask(w, "partner", "ids="), []);
  const sure = async (who: string, x: World, headers = {}) => (await x.as(who).get<HeardList>("/listen?ids=l-n1", headers)).body.sure;
  assert.deepEqual([await sure("partner", w), await sure("guest", w)], [true, true]);
  const down = await world({ ...secret, id: { "session/check": () => { throw new Error("會員中心沒回答"); } } });
  assert.equal(await sure("guest", down, { cookie: `${cookieName(down.env)}=partner.${"y".repeat(30)}` }), false);
});

test("給他挑的：聽到一半的在前面；最新的每門課最多兩筆，都是關掉螢幕也會繼續的，不重複", async () => {
  const w = await world(secret);
  w.env.DB.raw.exec("INSERT OR IGNORE INTO yt_audio (video, audio_key, created_at) SELECT DISTINCT ref, 'yt-audio/' || ref || '.mp3', '2026-12-01' FROM media WHERE type = 'youtube'");
  const play = (await w.as("partner").get<PlayInfo>("/lessons/l-n2/play")).body.play;
  w.env.WATCH.raw.exec(`INSERT INTO watch (member_id, play_id, lesson_id, course_id, pct, pos_sec, cells, first_at, last_at) VALUES ('partner', '${play}', 'l-n2', 'c-night', 40, 300, '', '2026-12-20T00:00:00.000Z', '2026-12-20T00:00:00.000Z')`);
  await fresh(w);
  const m = (await w.as("partner").get<ListenMore>("/listen/more")).body;
  assert.deepEqual([ids(m.resume), m.resume[0]!.pct], [["l-n2"], 40]);
  assert.ok(m.fresh.length > 0 && m.fresh.every((x) => x.dark && x.tile.id !== "l-n2"));
  const per = new Map<string, number>();
  for (const x of m.fresh) per.set(x.course, (per.get(x.course) ?? 0) + 1);
  assert.ok([...per.values()].every((n) => n <= 2));
  assert.deepEqual((await w.as("guest").get<ListenMore>("/listen/more")).body.resume, []);
});

test("存到手機：給聲音檔的網址；只有影片的說存不了；上一筆、下一筆照這門課的順序", async () => {
  const w = await world({ env: { MEDIA_URL_SECRET: "test-key" } });
  const file = (id: string, who = "partner") => w.as(who).get<{ url?: string; error?: string }>(`/lessons/${id}/sound`);
  assert.equal((await file("l-n1")).status, 409, "YouTube 還沒有聲音檔");
  await w.env.DB.batch(courseRows(w.env.DB, { id: "c-sound", no: 90, title: "錄音", kind: "list", series: "s-new", url: "sound", lessons: [{ id: "l-m1", title: "第一段", media: "r2:audio/x/1.m4a", seconds: 180 }, { id: "l-m2", title: "第二段", media: "r2:audio/x/2.m4a", seconds: 180 }] }));
  w.env.DB.raw.exec("UPDATE versions SET n = n + 1");
  w.env.MEMORY!.versionsAt = 0;
  await file("l-m1");
  await w.drain();
  assert.match((await file("l-m1")).body.url!, /^\/api\/v2\/media\/audio\?k=/);
  const info = (await w.as("partner").get<PlayInfo>("/lessons/l-m2/play")).body;
  assert.deepEqual([info.last?.id, info.next], ["l-m1", null]);
});
