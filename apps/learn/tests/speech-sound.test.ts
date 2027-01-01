/**
 * 先把 YouTube 的聲音拿好：和「AI 轉文字」是兩條線。AI 額度用完聲音照拿、聲音點數用完文字照轉、
 * 同一支不會拿兩次、拿不到不會一直試、每一個開關和上限。外面的服務全部是假的。
 */
import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import type { Heard, SpeechBoard, SpeechRow, YtBoard } from "../src/shared.ts";
import { tick } from "../src/kernel/cron.ts";
import { net } from "../src/kernel/net.ts";
import { clock } from "../src/domains/locker/catcher.ts";
import { grab, missing, sorted } from "../src/domains/speech/pull-list.ts";
import { runSound, tickSound } from "../src/domains/speech/pulls.ts";
import { queueSpeech, runSpeech } from "../src/domains/speech/work.ts";
import { deep } from "../src/domains/speech/youtube.ts";
import { trouble, waysNow } from "../src/domains/speech/yt-ways.ts";
import { mp3, speechWorld } from "./speech-world.ts";

const [real, raw, sleep] = [net.fetch, deep.get, clock.sleep];
afterEach(() => void ((net.fetch = real), (deep.get = raw), (clock.sleep = sleep)));

type Fake = { step?: (id: string) => Response | Promise<Response>; ask?: (video: string) => Response | Promise<Response>; load?: (video: string) => Response | Promise<Response> };
/** 取聲音的服務是假的；教材只剩這幾支 YouTube 影片。asked＝真的去要過哪幾支。 */
async function soundWorld(lessons: string[], o: Fake & { rules?: object; ai?: object } = {}) {
  const w = await speechWorld({ env: { RAPIDAPI_KEY: "secret-key" } });
  const db = w.env.DB.raw;
  db.exec(`DELETE FROM yt_audio; UPDATE lessons SET media_id = NULL WHERE id NOT IN (${lessons.map((x) => `'${x}'`).join(",")})`);
  // 每一筆教材換成自己的一支影片，長度一分鐘。
  for (const [i, id] of lessons.entries()) {
    db.prepare("INSERT OR REPLACE INTO media (id, type, ref, seconds, created_at) VALUES (?, 'youtube', ?, 60, '')").run(`yt:sound00000${i}`, `sound00000${i}`);
    db.prepare("UPDATE lessons SET media_id = ?, start_sec = NULL, end_sec = NULL WHERE id = ?").run(`yt:sound00000${i}`, id);
  }
  const rules = (key: string, v: object) => db.prepare("INSERT INTO settings (key, value_json, ver, updated_at) VALUES (?, ?, 1, '') ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json").run(key, JSON.stringify(v));
  rules("ytAudio", { format: "mp3", aheadMin: 0, ...o.rules });
  if (o.ai) rules("speech", o.ai);
  const [asked, loaded]: [string[], string[]] = [[], []];
  clock.sleep = async () => undefined;
  deep.get = async () => ({ status: 0, head: "" });
  net.fetch = (async (url: string, init?: RequestInit) => {
    const u = new URL(url);
    if (u.hostname === "p.savenow.to") return (await o.step?.(u.searchParams.get("id")!)) ?? Response.json({ success: 1, progress: 1000, download_url: `https://sound.test/${u.searchParams.get("id")}` });
    if (u.hostname === "youtube-info-download-api.p.rapidapi.com") {
      const h = new Headers(init?.headers);
      assert.deepEqual([u.pathname, h.get("x-rapidapi-key"), h.get("x-rapidapi-host")], ["/ajax/download.php", "secret-key", u.hostname]);
      const video = new URL(u.searchParams.get("url")!).searchParams.get("v")!;
      asked.push(video);
      return (await o.ask?.(video)) ?? Response.json({ success: true, status: "ready", progress: 1000, download_url: `https://sound.test/${video}` });
    }
    if (u.hostname === "sound.test") {
      const video = u.pathname.slice(1);
      loaded.push(video);
      return (await o.load?.(video)) ?? new Response(mp3(60, Number(video.slice(-1))) as BodyInit, { headers: { "content-type": "audio/mpeg" } });
    }
    throw new Error(`測試不可以連到外面：${url}`);
  }) as typeof net.fetch;
  await w.renew();
  const video = (id: string): string => w.one<{ media_id: string }>("SELECT media_id FROM lessons WHERE id = ?", id).media_id.slice(3);
  const kept = (): string[] => w.all<{ video: string }>("SELECT video FROM yt_audio ORDER BY created_at, video").map((x) => x.video);
  const used = (): number => w.one<{ n: number }>("SELECT COALESCE(SUM(calls), 0) AS n FROM yt_audio_log").n;
  const state = (id: string) => w.one<{ state: string; note: string }>("SELECT state, note FROM transcripts WHERE src = ?", `yt:${video(id)}`);
  const queue = (ids: string[], first = false) => queueSpeech(w.job(), ids.map((x) => `yt:${video(x)}`), { lane: "batch", by: "super", first });
  const sound = () => runSound(w.job(14));
  const text = () => runSpeech(w.job(), { lane: "batch" });
  /** 時間到了：可以再試一次。 */
  const later = () => db.exec("UPDATE yt_pulls SET wake_at = ''; UPDATE yt_ways SET rest_until = '', bad = 0");
  const noAi = () => db.exec(`INSERT INTO ai_usage (day, neurons) VALUES ('${new Date().toISOString().slice(0, 10)}', 1000000)`);
  const board = async () => (await w.as("super").get<YtBoard>("/admin/yt-audio")).body;
  return Object.assign(w, { asked, loaded, video, kept, used, state, queue, sound, text, later, noAi, rules, board, db });
}

test("AI 額度用完、整批轉文字關著：聲音照樣一支一支拿好，聽課模式馬上可以關螢幕聽", async () => {
  const w = await soundWorld(["l-n1", "l-n2", "l-new1"], { ai: { on: false } });
  w.noAi();
  await w.queue(["l-n1"]);
  const dark = async () => (await w.as("partner").get<{ items: Heard[] }>("/listen?ids=l-n2")).body.items[0]!.dark;
  assert.equal(await dark(), false);
  const { note } = (await w.sound()) as { note: string };
  assert.match(note, /拿到 3 支/);
  assert.deepEqual(w.kept().length, 3, "沒有排隊要轉文字的也先拿好");
  assert.equal(w.used(), 12, "MP3 一支 4 點");
  assert.equal(w.heard.length, 0, "AI 一個字都沒有轉");
  await w.renew();
  assert.equal(await dark(), true);
  assert.equal(w.one("SELECT COUNT(*) AS n FROM yt_pulls").n, 0, "拿到的不留在「正在拿」那張表");
  // 轉文字那一邊照舊：打開了但 AI 額度用完，就說等到什麼時候，不算沒做成。
  w.rules("speech", { on: true });
  await w.renew();
  const text = (await w.text()) as { note: string; again: number };
  assert.match(text.note, /額度/);
  assert.ok(text.again > 0, "額度恢復會自己接著轉");
  assert.deepEqual([w.state("l-n1").state, w.heard.length], ["queued", 0]);
});

test("聲音點數用完：有聲音的照樣轉文字，還沒聲音的寫「等聲音」，不會擋住別人，也不算失敗", async () => {
  const w = await soundWorld(["l-n1", "l-n2", "l-new1"], { rules: { rapidDay: 7 } });
  await w.queue(["l-n1", "l-n2", "l-new1"]);
  await w.sound();
  assert.deepEqual([w.kept().length, w.asked.length], [1, 1], "剩下的不夠再拿一支就停");
  assert.match(((await w.text()) as { note: string }).note, /做好 1 支/);
  const states = w.all<{ state: string }>("SELECT state FROM transcripts ORDER BY state").map((x) => x.state);
  assert.deepEqual(states, ["done", "queued", "queued"]);
  const b = (await w.as("super").get<SpeechBoard>("/admin/speech")).body;
  assert.deepEqual([b.counts.sound, b.counts.queued, b.counts.done, b.counts.failed], [2, 0, 1, 0]);
  assert.match(b.pull.held, /今天的點數用完了/);
  assert.deepEqual([b.pull.have, b.pull.all, b.pull.left], [1, 3, 0]);
  const list = (await w.as("super").get<{ items: SpeechRow[]; total: number }>("/admin/speech/list?state=sound")).body;
  assert.equal(list.total, 2);
  assert.match(list.items[0]!.note, /排隊等著拿影片的聲音/);
  // 排程再叫醒幾次也不會多拿。
  assert.match((await tickSound(w.job())).note, /點數用完/);
  await w.sound();
  assert.equal(w.asked.length, 1);
});

test("一拿到聲音，等著的逐字稿馬上自己開始轉；不用人按", async () => {
  const w = await soundWorld(["l-n1"]);
  await w.queue(["l-n1"]);
  await w.settle();
  assert.equal(w.state("l-n1").state, "done");
  assert.equal(w.heard.length, 1);
});

test("排程自己會開始：沒有人按過任何東西，課程用到的影片也會拿好", async () => {
  const w = await soundWorld(["l-n1", "l-n2"]);
  await tick(w.env, w.exec, { roster: w.roster, id: w.id }, w.app.crons.filter((c) => c.name === "speech.sound"));
  await w.settle();
  assert.equal(w.kept().length, 2);
});

test("同一支同時有兩邊要拿：只有一邊會去拿，次數只扣一次", async () => {
  const w = await soundWorld(["l-n1"], { ask: async () => new Promise<Response>((ok) => setTimeout(() => ok(Response.json({ success: true, status: "ready", progress: 1000, download_url: "https://sound.test/sound000000" })), 20)) });
  await Promise.all([w.sound(), w.sound(), w.sound()]);
  assert.deepEqual([w.asked.length, w.used(), w.kept().length], [1, 4, 1]);
  // 背景正在拿的時候按「測試」：不會再扣一次。
  w.db.exec("DELETE FROM yt_audio");
  await w.renew();
  assert.ok(await grab(w.job(), "sound000000"));
  await w.as("super").post("/admin/yt-audio/test", { url: "https://youtu.be/sound000000" });
  await w.settle();
  assert.equal(w.asked.length, 1);
  assert.match(w.one("SELECT note FROM jobs WHERE key = 'speech.yttest'").note, /背景正在拿這一支/);
  // 拿到一半程式被關掉：過了一刻鐘別人可以接手。
  w.db.exec("UPDATE yt_pulls SET held_until = '2026-01-01T00:00:00.000Z'");
  await w.sound();
  assert.equal(w.kept().length, 1);
});

test("拿到一半斷掉的也算用掉一次：不會因為沒記到而超過上限", async () => {
  const w = await soundWorld(["l-n1", "l-n2"], { rules: { rapidDay: 8 } });
  w.db.exec("INSERT INTO yt_audio_log (video, way, ok, note, calls, at) VALUES ('x', 'rapid', 0, '拿到一半斷掉了', 4, strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))");
  await w.sound();
  assert.equal(w.kept().length, 1);
});

test("影片是私人的：最多試兩次，間隔一小時以上，之後標成拿不到、寫原因；後面的照樣拿；按「再試」才會再去", async () => {
  let gone = true;
  const w = await soundWorld(["l-n1", "l-n2"], { ask: (v) => (gone && v === "sound000000" ? Response.json({ success: false, message: "私人影片" }, { status: 422 }) : (undefined as never)) });
  await w.queue(["l-n1", "l-n2"], true);
  await w.sound();
  assert.deepEqual(w.kept(), [w.video("l-n2")]);
  const p = w.one("SELECT * FROM yt_pulls");
  assert.deepEqual([p.state, p.tries], ["wait", 1]);
  assert.ok(Date.parse(p.wake_at) > Date.now() + 50 * 60_000);
  await w.sound();
  assert.equal(w.asked.length, 2, "時間還沒到，不會再去");
  w.later();
  await w.sound();
  assert.equal(w.one("SELECT state FROM yt_pulls").state, "bad");
  assert.deepEqual([w.state("l-n1").state, /拿不到這支影片的聲音：.*私人/.test(w.state("l-n1").note)], ["failed", true]);
  w.later();
  await w.sound();
  assert.equal(w.asked.length, 3, "試滿了就不再去，除非人按");

  const b = await w.board();
  assert.deepEqual([b.pull.bad, b.bad.length, b.bad[0]!.tries], [1, 1, 2]);
  assert.match(b.bad[0]!.note, /私人/);
  gone = false;
  assert.equal((await w.as("super").post("/admin/yt-audio/again", { video: b.bad[0]!.video })).body.n, 1);
  assert.equal(w.state("l-n1").state, "queued");
  await w.settle();
  assert.deepEqual([w.kept().length, w.state("l-n1").state], [2, "done"]);
});

test("對方的服務壞掉：連續三支就先休息，不會每一支都去撞；一支最多試四次", async () => {
  const w = await soundWorld(["l-n1", "l-n2", "l-new1", "l-new2"], { ask: () => new Response("bad gateway", { status: 502 }) });
  await w.sound();
  assert.equal(w.asked.length, 3);
  assert.match((await w.board()).pull.held, /連續三次有問題/);
  for (let i = 0; i < 8; i++) {
    w.later();
    w.db.exec("UPDATE yt_audio_log SET at = '2026-01-01T00:00:00.000Z'");
    await w.sound();
  }
  assert.deepEqual(w.all("SELECT state, tries FROM yt_pulls").map((x) => `${x.state}${x.tries}`), ["bad4", "bad4", "bad4", "bad4"]);
  assert.equal(w.asked.length, 16);
});

test("金鑰失效：全部停下來、提醒杜杜龍；點數用完是正常的，不提醒", async () => {
  const w = await soundWorld(["l-n1", "l-n2"], { ask: () => new Response("bad key", { status: 401 }) });
  await w.sound();
  assert.equal(w.asked.length, 1);
  assert.equal(w.used(), 0, "被擋下來的不算用掉");
  assert.equal(w.one("SELECT COALESCE(MAX(tries), 0) AS n FROM yt_pulls").n, 0, "不是影片的錯");
  assert.equal(trouble(await waysNow(w.job())).length, 1);

  const x = await soundWorld(["l-n1", "l-n2"], { rules: { rapidDay: 7 } });
  await x.sound();
  assert.deepEqual(trouble(await waysNow(x.job())), []);
});

test("開關和上限：總開關關掉就不拿；「先拿好」關掉只拿輪到要轉的；一天的次數有上限；用量保全喊停就等", async () => {
  const off = await soundWorld(["l-n1"], { rules: { on: false } });
  await off.sound();
  assert.equal(off.asked.length, 0);

  const late = await soundWorld(["l-n1", "l-n2", "l-new1"], { rules: { ahead: false } });
  await late.sound();
  assert.equal(late.asked.length, 0, "沒有人在等，就不先拿");
  await late.queue(["l-n1", "l-n2"]);
  await late.sound();
  assert.equal(late.asked.length, 1, "手上有一支可以轉了，先不拿下一支");
  await late.queue(["l-new1"], true);
  await late.sound();
  assert.deepEqual(late.asked.at(-1), late.video("l-new1"), "按了優先的照樣馬上拿");

  const few = await soundWorld(["l-n1", "l-n2", "l-new1"], { rules: { aheadDay: 4 } });
  await few.sound();
  assert.equal(few.asked.length, 1, "先拿好也有自己的上限");
  assert.match((await few.board()).pull.held, /先拿好」的點數用完/);
  await few.queue(["l-n2"], true);
  await few.sound();
  assert.ok(few.asked.includes(few.video("l-n2")));

  const free = await soundWorld(["l-n1", "l-n2"], { rules: { aheadDay: 0, rapidDay: 9999 } });
  const open = (await free.board()).pull;
  assert.deepEqual([open.held, open.left, open.perDay, open.days], ["", 125, 125, 1], "不可以超過對方免費給的 500 點");

  const held = await soundWorld(["l-n1"]);
  let paused = true;
  held.env.GUARD = { paused: async () => (paused ? { at: 1, reason: "這個月快用完了" } : null) } as never;
  held.env.MEMORY!.keep("guard", undefined, 0);
  await assert.rejects(held.sound(), /快用完了/);
  assert.equal(held.asked.length, 0);
  assert.match((await held.board()).pull.held, /用量保全/);
  paused = false;
  held.env.MEMORY!.keep("guard", undefined, 0);
  await held.sound();
  assert.equal(held.asked.length, 1);
});

test("不到一小時的先暫停：自動只拿長的，有人按優先轉才拿短的", async () => {
  const w = await soundWorld(["l-n1", "l-n2", "l-new1", "l-new2"], { rules: { aheadMin: 60 } });
  w.db.exec(`UPDATE media SET seconds = 3600 WHERE id = 'yt:${w.video("l-n2")}'; UPDATE media SET seconds = 3599 WHERE id = 'yt:${w.video("l-new1")}'`);
  await w.renew();
  await w.queue(["l-n1", "l-new1"]);
  await w.sound();
  assert.deepEqual(w.asked, [w.video("l-n2")], "排進整批的短影片也不拿");
  const b = (await w.board()).pull;
  assert.deepEqual([b.paused, b.have, b.days, b.min], [3, 1, 0, 60]);
  const row = (await w.as("super").get<{ items: SpeechRow[] }>("/admin/speech/list?state=sound")).body.items.find((x) => x.src === `yt:${w.video("l-n1")}`)!;
  assert.match(row.note, /先暫停；按「優先轉」/);
  await w.queue(["l-n1"], true);
  await w.sound();
  assert.deepEqual(w.asked.slice(1), [w.video("l-n1")], "按了優先轉的那一支才拿");
  assert.equal((await w.board()).pull.paused, 2);
  w.rules("ytAudio", { format: "mp3", aheadMin: 0 });
  await w.renew();
  await w.sound();
  assert.equal(w.asked.length, 4, "改成 0 就全部都拿");
});
test("順序：按過優先的 → 新上架的教材 → 沒有上架時間的照課程日期 → 一樣新的才看誰常被看；還沒上架的最後", async () => {
  const w = await soundWorld(["l-n1", "l-n2", "l-new1", "l-new2"]);
  const day = new Date().toISOString().slice(0, 10);
  w.env.EVENTS.raw.exec("DELETE FROM views; DELETE FROM reel_days");
  w.db.exec("DELETE FROM list_items");
  w.env.EVENTS.raw.exec(`INSERT INTO views (day, who, page, target_id, n, first_at, last_at) VALUES ('${day}', 'a', 'lesson', 'l-n2', 9, '', ''), ('2026-01-01', 'a', 'lesson', 'l-new2', 999, '', '')`);
  // 四支放進同一門課，只差上架時間：l-n1 最新、l-new2 舊一點但很多人看、l-n2 沒有上架時間。
  const ids = (x: string): string => w.one<{ course_id: string }>("SELECT course_id FROM lessons WHERE id = ?", x).course_id;
  w.db.exec(`UPDATE courses SET status = 'published'; UPDATE lessons SET created_at = '', course_id = '${ids("l-n1")}', block_id = (SELECT block_id FROM lessons WHERE id = 'l-n1') WHERE id IN ('l-n1', 'l-n2', 'l-new1', 'l-new2');
    UPDATE lessons SET created_at = '2027-01-01T00:00:00.000Z' WHERE id = 'l-n1'; UPDATE lessons SET created_at = '2026-12-01T00:00:00.000Z' WHERE id = 'l-new2'`);
  await w.renew();
  await w.queue(["l-new1"], true);
  const order = (await sorted(w.job(), await missing(w.job()))).map((x) => x.video);
  assert.equal(order.length, 4);
  assert.deepEqual(order, ["l-new1", "l-n1", "l-new2", "l-n2"].map(w.video));
  w.db.exec("UPDATE lessons SET created_at = ''");
  await w.renew();
  assert.equal((await sorted(w.job(), await missing(w.job())))[1]!.video, w.video("l-n2"), "一樣新的，最近常被看的先");
  const plan = (sql: string, db: { prepare: (s: string) => { all: () => unknown[] } }) => JSON.stringify(db.prepare(`EXPLAIN QUERY PLAN ${sql}`).all());
  assert.match(plan("SELECT target_id AS id, SUM(n) AS n FROM views WHERE day >= '2026-12-01' AND +page = 'lesson' GROUP BY 1", w.env.EVENTS.raw as never), /SEARCH views USING PRIMARY KEY \(day>/);
  assert.match(plan("SELECT src, lane, prio, created_at FROM transcripts WHERE state IN ('queued', 'work', 'wait') AND src LIKE 'yt:%'", w.db as never), /SEARCH transcripts USING INDEX transcripts_next/);
});

test("存的聲音檔不見了：不算失敗，重新拿一次再轉", async () => {
  const w = await soundWorld(["l-n1"]);
  await w.sound();
  await w.env.MEDIA.delete("yt-audio/sound000000.mp3");
  await w.queue(["l-n1"]);
  await w.text();
  assert.equal(w.state("l-n1").state, "queued");
  await w.settle();
  assert.deepEqual([w.asked.length, w.state("l-n1").state], [2, "done"]);
});

test("後台那一頁：做到哪裡、還要多久、全部拿完多大；不能看的人進不去", async () => {
  const w = await soundWorld(["l-n1", "l-n2", "l-new1"], { rules: { rapidDay: 4 } });
  await w.sound();
  const b = await w.board();
  assert.deepEqual([b.pull.have, b.pull.all, b.pull.left, b.pull.perDay, b.pull.days], [1, 3, 0, 1, 2]);
  assert.equal(b.kept.allBytes, b.kept.bytes * 3);
  assert.deepEqual(b.tries.map((t) => t.ok), [true]);
  assert.equal((await w.as("partner").post("/admin/yt-audio/again", {})).status, 403);
});

test("長影片要等：一直問同一筆的進度，不會重新要（重要會再扣一次錢）；傳到一半斷掉用同一個網址再下載", async () => {
  let [n, broke] = [0, false];
  const w = await soundWorld(["l-n1"], {
    ask: (v) => Response.json({ success: true, status: "processing", progress: 10, id: v, progress_url: `https://p.savenow.to/api/progress?id=${v}`, extended_duration: { multiplier: 3 } }),
    step: () => (++n < 4 ? (n === 2 ? new Response("busy", { status: 502 }) : Response.json({ success: 0, progress: 500, text: "Converting" })) : (undefined as never)),
    load: () => (broke ? (undefined as never) : ((broke = true), new Response(new ReadableStream({ start: (c) => (c.enqueue(mp3(1)), c.error(new Error("斷線"))) }), { headers: { "content-type": "audio/mpeg" } }))),
  });
  await w.sound();
  assert.deepEqual([w.asked.length, n, w.loaded.length, w.kept().length], [1, 4, 2, 1]);
  assert.equal(w.used(), 12, "超過三小時的照倍數算點數");
});

test("還沒訂閱：停下來、提醒、不算影片的錯；訂好按測試成功就馬上恢復", async () => {
  let none = true;
  const w = await soundWorld(["l-n1", "l-n2"], { ask: () => (none ? Response.json({ message: "You are not subscribed to this API." }, { status: 403 }) : (undefined as never)) });
  await w.sound();
  assert.deepEqual([w.asked.length, w.used(), w.one("SELECT COALESCE(MAX(tries), 0) AS n FROM yt_pulls").n], [1, 0, 0]);
  assert.match(trouble(await waysNow(w.job()))[0]!.label, /還沒訂閱/);
  assert.match((await w.board()).pull.held, /還沒訂閱/);
  none = false;
  await w.as("super").post("/admin/yt-audio/test", { url: `https://youtu.be/${w.video("l-n1")}` });
  await w.settle();
  assert.deepEqual(trouble(await waysNow(w.job())), []);
  // 剛才卡住的那一支自己還在等，時間到就接著拿。
  w.db.exec("UPDATE yt_pulls SET wake_at = ''");
  await w.sound();
  assert.equal(w.kept().length, 2);
});

test("對方說今天的點數用完：休息到它說的時間，不提醒、不算影片的錯、不扣點數；扣幾點照對方寫的記", async () => {
  const w = await soundWorld(["l-n1", "l-n2"], { ask: () => Response.json({ message: "You have exceeded the DAILY quota for Units on your current plan, BASIC." }, { status: 429, headers: { "x-ratelimit-units-reset": "7200" } }) });
  await w.sound();
  const [now] = await waysNow(w.job());
  assert.deepEqual([w.asked.length, w.used(), now!.why, w.one("SELECT COALESCE(MAX(tries), 0) AS n FROM yt_pulls").n], [1, 0, "今天的點數用完了", 0]);
  assert.ok(Math.abs(Date.parse(now!.restUntil) - Date.now() - 7_200_000) < 60_000);
  assert.deepEqual(trouble([now!]), []);
  const x = await soundWorld(["l-n1"], { ask: (v) => Response.json({ success: true, progress: 1000, download_url: `https://sound.test/${v}` }, { headers: { "x-rapidapi-billing": "Requests=1; Units=5" } }) });
  await x.sound();
  assert.equal(x.used(), 5);
});

test("YouTube 擋住對方：先休息，不算影片的錯；連不上的時候，紀錄裡不會出現金鑰", async () => {
  const w = await soundWorld(["l-n1", "l-n2"], { ask: () => Response.json({ success: 0, progress: 1000, download_url: null, text: "x", error_code: "service_outage", retry_after_seconds: 300 }) });
  await w.sound();
  assert.deepEqual([w.asked.length, w.used(), (await waysNow(w.job()))[0]!.why], [1, 4, "YouTube 暫時擋住了這款服務"]);
  const x = await soundWorld(["l-n1"], { ask: () => Promise.reject(new Error("x-rapidapi-key: secret-key")) });
  await x.sound();
  assert.doesNotMatch(JSON.stringify([x.all("SELECT * FROM yt_audio_log"), x.all("SELECT * FROM yt_pulls"), await x.board()]), /secret-key/);
});

test("自動拿的參數照後台的設定送；M4A 存成 M4A；亂填的用預設", async () => {
  const sent: URLSearchParams[] = [];
  const spy = (w: Awaited<ReturnType<typeof soundWorld>>) => {
    const go = net.fetch;
    net.fetch = (async (url: string, o: RequestInit) => {
      if (url.startsWith("https://youtube-info-download-api.")) sent.push(new URL(url).searchParams);
      return go(url, o);
    }) as typeof net.fetch;
    return w;
  };
  const w = spy(await soundWorld(["l-n1"], { rules: { format: "m4a", kbps: 64, long: false, maxMin: 90 } }));
  await w.sound();
  assert.deepEqual(Object.fromEntries(sent[0]!), { format: "m4a", url: "https://www.youtube.com/watch?v=sound000000", max_duration: "90" }, "音質只有 MP3 能選，M4A 不送");
  assert.equal(w.one<{ audio_key: string }>("SELECT audio_key FROM yt_audio").audio_key, "yt-audio/sound000000.m4a");
  const x = spy(await soundWorld(["l-n1"], { rules: { format: "exe", kbps: 999 } }));
  await x.sound();
  assert.deepEqual([sent[1]!.get("format"), sent[1]!.get("audio_quality"), sent[1]!.get("allow_extended_duration")], ["m4a", null, "1"], "預設直接拿 M4A");
});

test("存成 M4A 48：轉檔主機關著就不去拿、寫原因；開著先拿 M4A 再壓小，只留壓好的；壓不成不用再扣一次點數", async () => {
  const w = await soundWorld(["l-n1"], { rules: { format: "small" }, load: () => new Response(new Uint8Array([0, 0, 0, 24, 0x66, 0x74, 0x79, 0x70, 77, 52, 65, 32]), { headers: { "content-type": "audio/mp4" } }) });
  let down = true;
  const sent: string[] = [];
  w.env.CONVERT = { fetch: async (url: string) => (sent.push(url), down ? new Response("x", { status: 503 }) : new Response(new Uint8Array(3000), { headers: { "content-type": "audio/mp4" } })) } as never;
  await w.sound();
  assert.deepEqual([w.asked.length, sent.length], [0, 0]);
  assert.match((await w.board()).pull.held, /轉檔主機.*雲端花費/);
  w.rules("spend", { box: true });
  await w.renew();
  await w.sound();
  assert.deepEqual([w.asked.length, w.used(), sent.length, w.kept().length], [1, 3, 1, 0], "M4A 一支 3 點");
  assert.match((await w.board()).pull.held, /沒辦法壓縮/);
  down = false;
  w.later();
  await w.sound();
  assert.deepEqual([w.asked.length, w.used(), w.kept().length], [1, 3, 1], "上次拿到的直接接著壓");
  assert.match(sent[1]!, /to=small/);
  assert.deepEqual({ ...w.one<{ audio_key: string; bytes: number }>("SELECT audio_key, bytes FROM yt_audio") }, { audio_key: "yt-audio/sound000000.m4a", bytes: 3000 });
  assert.equal(await w.env.MEDIA.head("tr-audio/yt-sound000000.m4a"), null, "原本那一份壓好就刪");
});

test("自己下載一支：參數照選的送、沒有用的不送；等得到下載網址；算在上限裡；只有杜杜龍能用", async () => {
  const w = await soundWorld(["l-n1"], { rules: { rapidDay: 8 } });
  const sent: URL[] = [];
  let n = 0;
  net.fetch = (async (url: string) => {
    sent.push(new URL(url));
    if (url.includes("/progress")) return Response.json(++n < 2 ? { success: 0, progress: 400 } : { success: 1, progress: 1000, download_url: "https://file.test/a.mp4" });
    return Response.json({ success: true, status: "processing", progress: 0, title: "示範", progress_url: "https://p.savenow.to/api/progress?id=v2_stream_1" });
  }) as typeof net.fetch;
  const me = w.as("super");
  const ask = { url: "https://youtu.be/abc", format: "1440", kbps: 320, from: 30, to: 90, long: true, maxMin: 60, split: true };
  const a = (await me.post("/admin/yt-audio/grab", ask)).body;
  assert.deepEqual([a.done, a.title, a.job], [false, "示範", "/api/progress?id=v2_stream_1"]);
  assert.equal(sent[0]!.pathname, "/ajax/download.php");
  const q = Object.fromEntries(sent[0]!.searchParams);
  assert.deepEqual([q.start_time, q.end_time, q.no_merge, q.audio_quality, q.allow_extended_duration, q.max_duration], ["30", "90", "1", undefined, "1", "60"]);
  const b = (await me.post("/admin/yt-audio/grab/step", { id: a.id, job: a.job })).body;
  assert.deepEqual([b.done, b.link, n], [true, "https://file.test/a.mp4", 2]);
  assert.deepEqual([w.used(), w.kept().length], [6, 0], "1440p 一支 6 點；不存在我們的空間");
  assert.equal((await me.post("/admin/yt-audio/grab/step", { id: a.id, job: a.job })).status, 400, "做完的不再問");
  assert.equal((await me.post("/admin/yt-audio/grab", ask)).status, 429, "到了上限就停");
  assert.equal((await me.post("/admin/yt-audio/grab", { ...ask, url: "abc" })).status, 400);
  assert.equal((await me.post("/admin/yt-audio/grab", { ...ask, to: 10 })).status, 400);
  assert.equal((await w.as("partner").post("/admin/yt-audio/grab", ask)).status, 403);
  assert.equal(JSON.stringify([a, b]).includes("secret-key"), false);
});
