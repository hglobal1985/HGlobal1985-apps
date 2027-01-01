/**
 * 先把 YouTube 的聲音拿好：和「AI 轉文字」是兩條線。AI 額度用完聲音照拿、聲音次數用完文字照轉、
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
  const w = await speechWorld({ env: { VDA_API_KEY: "secret-key" } });
  const db = w.env.DB.raw;
  db.exec(`DELETE FROM yt_audio; UPDATE lessons SET media_id = NULL WHERE id NOT IN (${lessons.map((x) => `'${x}'`).join(",")})`);
  // 每一筆教材換成自己的一支影片，長度一分鐘。
  for (const [i, id] of lessons.entries()) {
    db.prepare("INSERT OR REPLACE INTO media (id, type, ref, seconds, created_at) VALUES (?, 'youtube', ?, 60, '')").run(`yt:sound00000${i}`, `sound00000${i}`);
    db.prepare("UPDATE lessons SET media_id = ?, start_sec = NULL, end_sec = NULL WHERE id = ?").run(`yt:sound00000${i}`, id);
  }
  const rules = (key: string, v: object) => db.prepare("INSERT INTO settings (key, value_json, ver, updated_at) VALUES (?, ?, 1, '') ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json").run(key, JSON.stringify(v));
  rules("ytAudio", { ...o.rules });
  if (o.ai) rules("speech", o.ai);
  const [asked, loaded]: [string[], string[]] = [[], []];
  clock.sleep = async () => undefined;
  deep.get = async () => ({ status: 0, head: "" });
  net.fetch = (async (url: string) => {
    const u = new URL(url);
    if (u.hostname === "p.savenow.to" && u.pathname === "/api/progress") return (await o.step?.(u.searchParams.get("id")!)) ?? Response.json({ success: 1, progress: 1000, download_url: `https://sound.test/${u.searchParams.get("id")}` });
    if (u.hostname === "p.savenow.to") {
      assert.deepEqual([u.pathname, u.searchParams.get("apikey")], ["/api/v2/download", "secret-key"]);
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
  assert.equal(w.used(), 3);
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

test("聲音次數用完：有聲音的照樣轉文字，還沒聲音的寫「等聲音」，不會擋住別人，也不算失敗", async () => {
  const w = await soundWorld(["l-n1", "l-n2", "l-new1"], { rules: { vdaDay: 1 } });
  await w.queue(["l-n1", "l-n2", "l-new1"]);
  await w.sound();
  assert.deepEqual([w.kept().length, w.asked.length], [1, 1], "一天一次就真的只拿一次");
  assert.match(((await w.text()) as { note: string }).note, /做好 1 支/);
  const states = w.all<{ state: string }>("SELECT state FROM transcripts ORDER BY state").map((x) => x.state);
  assert.deepEqual(states, ["done", "queued", "queued"]);
  const b = (await w.as("super").get<SpeechBoard>("/admin/speech")).body;
  assert.deepEqual([b.counts.sound, b.counts.queued, b.counts.done, b.counts.failed], [2, 0, 1, 0]);
  assert.match(b.pull.held, /今天的次數用完了/);
  assert.deepEqual([b.pull.have, b.pull.all, b.pull.left], [1, 3, 0]);
  const list = (await w.as("super").get<{ items: SpeechRow[]; total: number }>("/admin/speech/list?state=sound")).body;
  assert.equal(list.total, 2);
  assert.match(list.items[0]!.note, /排隊等著拿影片的聲音/);
  // 排程再叫醒幾次也不會多拿。
  assert.match((await tickSound(w.job())).note, /次數用完/);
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
  assert.deepEqual([w.asked.length, w.used(), w.kept().length], [1, 1, 1]);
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
  const w = await soundWorld(["l-n1", "l-n2"], { rules: { vdaDay: 2 } });
  w.db.exec("INSERT INTO yt_audio_log (video, way, ok, note, calls, at) VALUES ('x', 'vda', 0, '拿到一半斷掉了', 1, strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))");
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

test("金鑰失效：全部停下來、提醒杜杜龍；次數用完是正常的，不提醒", async () => {
  const w = await soundWorld(["l-n1", "l-n2"], { ask: () => new Response("bad key", { status: 401 }) });
  await w.sound();
  assert.equal(w.asked.length, 1);
  assert.equal(w.used(), 0, "被擋下來的不算用掉");
  assert.equal(w.one("SELECT COALESCE(MAX(tries), 0) AS n FROM yt_pulls").n, 0, "不是影片的錯");
  assert.equal(trouble(await waysNow(w.job())).length, 1);

  const x = await soundWorld(["l-n1", "l-n2"], { rules: { vdaDay: 1 } });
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

  const few = await soundWorld(["l-n1", "l-n2", "l-new1"], { rules: { aheadDay: 1 } });
  await few.sound();
  assert.equal(few.asked.length, 1, "先拿好也有自己的上限");
  assert.match((await few.board()).pull.held, /先拿好」的次數用完/);
  await few.queue(["l-n2"], true);
  await few.sound();
  assert.ok(few.asked.includes(few.video("l-n2")));

  const free = await soundWorld(["l-n1", "l-n2"], { rules: { aheadDay: 0, vdaDay: 0 } });
  const open = (await free.board()).pull;
  assert.deepEqual([open.held, open.left, open.perDay, open.days], ["", 1, 1, 2], "要付費的服務不可以設成不限：0 會變成最少的 1 次");
  await free.sound();
  assert.equal(free.asked.length, 1);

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

test("順序：按過優先的 → 清單裡、常被看的 → 新的課；還沒上架的最後", async () => {
  const w = await soundWorld(["l-n1", "l-n2", "l-new1", "l-new2"]);
  const day = new Date().toISOString().slice(0, 10);
  w.env.EVENTS.raw.exec("DELETE FROM views; DELETE FROM reel_days");
  w.db.exec("DELETE FROM list_items");
  w.env.EVENTS.raw.exec(`INSERT INTO views (day, who, page, target_id, n, first_at, last_at) VALUES ('${day}', 'a', 'lesson', 'l-n2', 9, '', ''), ('2026-01-01', 'a', 'lesson', 'l-new2', 999, '', '')`);
  await w.queue(["l-new1"], true);
  const order = (await sorted(w.job(), await missing(w.job()))).map((x) => x.video);
  assert.equal(order.length, 4);
  assert.deepEqual(order.slice(0, 2), [w.video("l-new1"), w.video("l-n2")]);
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
  const w = await soundWorld(["l-n1", "l-n2", "l-new1"], { rules: { vdaDay: 1, vdaMonth: 150 } });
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
  assert.equal(w.used(), 3, "超過三小時的照倍數算次數");
});

test("餘額用完：停下來、提醒要儲值、不算影片的錯；儲值後按測試成功就馬上恢復", async () => {
  let poor = true;
  const w = await soundWorld(["l-n1", "l-n2"], { ask: () => (poor ? Response.json({ success: false, message: "Not enough balance", error_code: "insufficient_balance" }, { status: 400 }) : (undefined as never)) });
  await w.sound();
  assert.deepEqual([w.asked.length, w.used(), w.one("SELECT COALESCE(MAX(tries), 0) AS n FROM yt_pulls").n], [1, 0, 0]);
  assert.match(trouble(await waysNow(w.job()))[0]!.label, /要儲值/);
  assert.match((await w.board()).pull.held, /要儲值/);
  poor = false;
  await w.as("super").post("/admin/yt-audio/test", { url: `https://youtu.be/${w.video("l-n1")}` });
  await w.settle();
  assert.deepEqual(trouble(await waysNow(w.job())), []);
  // 剛才卡住的那一支自己還在等，時間到就接著拿。
  w.db.exec("UPDATE yt_pulls SET wake_at = ''");
  await w.sound();
  assert.equal(w.kept().length, 2);
});

test("YouTube 擋住對方：先休息，不算影片的錯；連不上的時候，紀錄裡不會出現金鑰", async () => {
  const w = await soundWorld(["l-n1", "l-n2"], { ask: () => Response.json({ success: 0, progress: 1000, download_url: null, text: "x", error_code: "service_outage", retry_after_seconds: 300 }) });
  await w.sound();
  assert.deepEqual([w.asked.length, w.used(), (await waysNow(w.job()))[0]!.why], [1, 0, "YouTube 暫時擋住了這款服務"]);
  const x = await soundWorld(["l-n1"], { ask: () => Promise.reject(new Error("https://p.savenow.to/api/v2/download?apikey=secret-key")) });
  await x.sound();
  assert.doesNotMatch(JSON.stringify([x.all("SELECT * FROM yt_audio_log"), x.all("SELECT * FROM yt_pulls"), await x.board()]), /secret-key/);
});

test("自動拿的參數照後台的設定送；M4A 存成 M4A；亂填的用預設", async () => {
  const sent: URLSearchParams[] = [];
  const spy = (w: Awaited<ReturnType<typeof soundWorld>>) => {
    const go = net.fetch;
    net.fetch = (async (url: string, o: RequestInit) => {
      if (url.startsWith("https://p.savenow.to/api/v2/")) sent.push(new URL(url).searchParams);
      return go(url, o);
    }) as typeof net.fetch;
    return w;
  };
  const w = spy(await soundWorld(["l-n1"], { rules: { format: "m4a", kbps: 64, lang: "zh-TW", long: false, maxMin: 90, wait: 10 } }));
  await w.sound();
  assert.deepEqual(Object.fromEntries(sent[0]!), { format: "m4a", url: "https://www.youtube.com/watch?v=sound000000", wait: "10", audio_quality: "64", audio_language: "zh-TW", max_duration: "90", apikey: "secret-key" });
  assert.equal(w.one<{ audio_key: string }>("SELECT audio_key FROM yt_audio").audio_key, "yt-audio/sound000000.m4a");
  const x = spy(await soundWorld(["l-n1"], { rules: { format: "exe", kbps: 999, lang: "xx" } }));
  await x.sound();
  assert.deepEqual([sent[1]!.get("format"), sent[1]!.get("audio_quality"), sent[1]!.get("audio_language"), sent[1]!.get("allow_extended_duration")], ["mp3", "128", null, "1"]);
});

test("自己下載一支：參數照選的送、沒有用的不送；等得到下載網址；算在上限裡；只有杜杜龍能用", async () => {
  const w = await soundWorld(["l-n1"], { rules: { vdaDay: 2 } });
  const sent: URL[] = [];
  let n = 0;
  net.fetch = (async (url: string) => {
    sent.push(new URL(url));
    if (url.includes("/progress")) return Response.json(++n < 2 ? { success: 0, progress: 400 } : { success: 1, progress: 1000, download_url: "https://file.test/a.mp4" });
    return Response.json({ success: true, status: "processing", progress: 0, title: "示範", progress_url: "https://p.savenow.to/api/progress?id=v2_stream_1" });
  }) as typeof net.fetch;
  const me = w.as("super");
  const ask = { url: "https://youtu.be/abc", format: "1440", kbps: 320, lang: "ja", from: 30, to: 90, long: true, maxMin: 60, exact: true, split: true };
  const a = (await me.post("/admin/yt-audio/grab", ask)).body;
  assert.deepEqual([a.done, a.title, a.job], [false, "示範", "/api/progress?id=v2_stream_1"]);
  assert.equal(sent[0]!.pathname, "/ajax/download.php", "分開兩個檔要走另一個入口");
  const q = Object.fromEntries(sent[0]!.searchParams);
  assert.deepEqual([q.start_time, q.end_time, q.no_merge, q.audio_quality, q.require_quality, q.allow_extended_duration, q.max_duration, q.audio_language], ["30", "90", "1", undefined, undefined, "1", "60", "ja"]);
  const b = (await me.post("/admin/yt-audio/grab/step", { id: a.id, job: a.job })).body;
  assert.deepEqual([b.done, b.link, n], [true, "https://file.test/a.mp4", 2]);
  assert.deepEqual([w.used(), w.kept().length], [2, 0], "1440p 比較貴，算兩次；不存在我們的空間");
  assert.equal((await me.post("/admin/yt-audio/grab/step", { id: a.id, job: a.job })).status, 400, "做完的不再問");
  assert.equal((await me.post("/admin/yt-audio/grab", ask)).status, 429, "到了上限就停");
  assert.equal((await me.post("/admin/yt-audio/grab", { ...ask, url: "abc" })).status, 400);
  assert.equal((await me.post("/admin/yt-audio/grab", { ...ask, to: 10 })).status, 400);
  assert.equal((await w.as("partner").post("/admin/yt-audio/grab", ask)).status, 403);
  assert.equal(JSON.stringify([a, b]).includes("secret-key"), false);
});
