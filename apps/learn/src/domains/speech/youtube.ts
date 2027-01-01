/**
 * 怎麼拿到一支 YouTube 影片的聲音：請外面的服務做，存起來永遠不刪（和影片編號綁在一起）。
 * 只用一款：Video Download API（要付費，拿到才扣錢）。每要一次就是一筆新的工作、可能再扣一次錢，所以要過就一直問進度，不可以重要；每一次都記在 yt_audio_log。
 * 什麼時候拿、先拿哪一支、拿不到幾次才算了，都在 pulls.ts；轉文字、聽課模式只用這裡存好的，不會自己去拿。
 */
import { type YtWay } from "../../shared.ts";
import type { Base } from "../../kernel/base.ts";
import { row, rows, run, st, write } from "../../kernel/db.ts";
import { HttpError } from "../../kernel/http.ts";
import { net } from "../../kernel/net.ts";
import { bump } from "../../kernel/versions.ts";
import { pour } from "../files/blobs.ts";
import { clock } from "../locker/catcher.ts";
import type { Say } from "./audio.ts";
import { rawGet } from "./raw-http.ts";
import { NO_KEY, NO_MONEY, book, rest, resting, usable, wayBad, wayOk, waysNow } from "./yt-ways.ts";

const HOST = "https://p.savenow.to";
const MAX = 600 * 1024 * 1024;
/** 等對方開始傳最多多久、傳到一半停住最多多久、整個下載最多多久：長影片一邊轉檔一邊傳會傳很久，只要還有在傳就繼續等。 */
const FIRST_MS = 180_000;
const IDLE_MS = 60_000;
const DOWNLOAD_MS = 600_000;
const SLOW = "對方太久沒有把聲音傳過來";
/** 要下載網址最多等多久（長影片要準備比較久）、每幾秒問一次。 */
const ASK_MS = 360_000;
const ASK_EVERY = 3000;
/** 最長收幾分鐘的影片：再長會扣很多倍的錢，直接不拿。 */
const LONGEST = 360;
const BROWSER: Record<string, string> = { "user-agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36", accept: "*/*" };
export const keepKey = (video: string): string => `yt-audio/${video}.mp3`;
/** 測試換掉：最底層的連線只有正式的執行環境才有。 */
export const deep = { get: rawGet };

/** video 這支影片拿不到、service 對方有問題、key 金鑰要人處理、money 要儲值、full 次數用完或正在休息（不算誰的錯）。 */
type Why = "video" | "service" | "key" | "money" | "full";
class WayFail extends Error {
  readonly why: Why;
  readonly calls: number;
  constructor(why: Why, message: string, calls = 0) {
    super(message);
    this.why = why;
    this.calls = calls;
  }
}
type Link = { url: string; calls: number; headers: Record<string, string>; tries: number };
const oneLine = (t: string, n: number): string => t.replace(/\s+/g, " ").trim().slice(0, n);

// ---------- 要下載網址 ----------
type Reply = {
  success?: unknown; status?: string; progress?: number; download_url?: string | null; progress_url?: string; text?: string; message?: string;
  error_code?: string; failure_category?: string; retry_after_seconds?: number; confirm_email_url?: string; extended_duration?: { multiplier?: number };
};
/** 網址裡有金鑰（對方規定只能放在網址）：連不上的錯誤訊息一律自己寫，不可以把網址帶出去。 */
async function call(url: string, ms: number): Promise<{ status: number; data: Reply }> {
  try {
    const r = await net.fetch(url, { headers: { accept: "application/json" }, signal: AbortSignal.timeout(ms) });
    return { status: r.status, data: ((await r.json().catch(() => null)) as Reply | null) ?? {} };
  } catch {
    throw new WayFail("service", "連不上這款服務");
  }
}
/** 對方說不行：分清楚是誰的問題。沒拿到都不扣錢。 */
async function refused(b: Base, way: YtWay, status: number, d: Reply): Promise<WayFail> {
  if (d.error_code === "insufficient_balance") return new WayFail("money", d.confirm_email_url ? `${NO_MONEY}（信箱還沒確認，確認了有 25 次免費）` : NO_MONEY);
  if (status === 401 || status === 403) return new WayFail("key", `${NO_KEY}（${status}）`);
  if (d.error_code === "service_outage") {
    await rest(b, way, Math.min(3600, Math.max(300, Number(d.retry_after_seconds) || 0)), "YouTube 暫時擋住了這款服務");
    return new WayFail("full", "YouTube 暫時擋住了這款服務");
  }
  if (d.failure_category === "duration_limit") return new WayFail("video", `這支影片超過 ${LONGEST / 60} 小時，不拿`);
  if (d.failure_category === "live_stream" || d.failure_category === "live_stream_processing") return new WayFail("video", "直播還沒結束，或 YouTube 還在處理");
  const said = oneLine(String(d.message || d.text || ""), 120);
  return new WayFail(status >= 500 || status === 400 || status === 429 ? "service" : "video", `這支影片沒辦法取得聲音（${[status, said].filter(Boolean).join("：")}）`);
}
async function ask(b: Base, way: YtWay, video: string, until: number): Promise<Link> {
  const end = Math.min(until, Date.now() + ASK_MS);
  // 沒有指定音質時對方給 320：檔案大兩倍多，超長的影片會超過單檔上限。
  const q = new URLSearchParams({ format: "mp3", url: `https://www.youtube.com/watch?v=${video}`, wait: "25", audio_quality: "128", allow_extended_duration: "1", max_duration: String(LONGEST), apikey: b.env.VDA_API_KEY ?? "" });
  let { status, data } = await call(`${HOST}/api/v2/download?${q}`, 60_000);
  if (status !== 200) throw await refused(b, way, status, data);
  // 超過三小時的影片扣好幾倍的錢：次數也照倍數算，上限才準。
  const calls = Math.max(1, Math.ceil(Number(data.extended_duration?.multiplier) || 1));
  const next = data.progress_url ?? "";
  for (let missed = 0; ; ) {
    if (data.download_url && /^https:\/\//.test(data.download_url)) return { url: data.download_url, calls, headers: BROWSER, tries: 5 };
    if (data.status === "failed" || Number(data.progress) >= 1000) throw await refused(b, way, 200, data);
    if (!next.startsWith(`${HOST}/`)) throw new WayFail("service", "對方沒有給下載網址");
    // 對方可能等一下還是做好、扣了錢：照用掉一次算。
    if (Date.now() >= end) throw new WayFail("video", "等了很久對方還沒把聲音準備好", calls);
    await clock.sleep(ASK_EVERY);
    try {
      ({ status, data } = await call(next, 20_000));
    } catch (e) {
      [status, data] = [0, {}];
      if (missed >= 5) throw e;
    }
    // 問進度偶爾斷一次沒關係，連著六次才算它壞掉。
    missed = status === 200 ? 0 : missed + 1;
    if (missed > 5) throw new WayFail("service", `問不到進度（${status}）`, calls);
    if (status !== 200) data = {};
  }
}

// ---------- 下載 ----------
async function within<T>(p: Promise<T>, ms: number): Promise<T> {
  let t: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([p, new Promise<never>((_, no) => void (t = setTimeout(() => no(new Error(SLOW)), Math.max(0, ms))))]);
  } finally {
    clearTimeout(t);
  }
}
/** 傳到一半停住也會放棄。 */
function limited(body: ReadableStream<Uint8Array>, end: number): ReadableStream<Uint8Array> {
  const r = body.getReader();
  return new ReadableStream<Uint8Array>({
    async pull(c) {
      try {
        const { value, done } = await within(r.read(), Math.min(IDLE_MS, end - Date.now()));
        if (done) c.close();
        else c.enqueue(value);
      } catch (e) {
        void r.cancel().catch(() => undefined);
        c.error(e);
      }
    },
    cancel: (why) => r.cancel(why),
  });
}
const notSound = /text\/html|application\/json/;
/** 連下載網址：對方常常要一點時間才把檔案準備好（先回 502、404、網頁），所以多試幾次。 */
async function openLink(l: Link, stop: number): Promise<ReadableStream<Uint8Array>> {
  const end = Math.min(stop, Date.now() + FIRST_MS);
  let last = "";
  for (let i = 0; i <= l.tries && Date.now() < end; i++) {
    if (i) await clock.sleep(2000);
    try {
      const res = await within(net.fetch(l.url, { headers: l.headers, redirect: "follow", signal: AbortSignal.timeout(Math.max(1000, stop - Date.now())) }), end - Date.now());
      const type = res.headers.get("content-type") ?? "";
      if (res.ok && res.body && !notSound.test(type)) return res.body as ReadableStream<Uint8Array>;
      const said = oneLine(await res.text().catch(() => ""), 160);
      last = `${res.status} ${type}${said ? `，對方說：${said}` : ""}`;
      // Cloudflare 內建的下載把對方的回應當成壞掉：改用最底層的連線自己讀。
      if (!/^error code: 5\d\d/.test(said)) continue;
      const raw = await within(deep.get(l.url, l.headers), end - Date.now());
      if ("body" in raw && raw.status >= 200 && raw.status < 300 && !notSound.test(raw.headers["content-type"] ?? "")) return raw.body;
      last = `${last}，直連：${raw.status}`;
    } catch (e) {
      last = oneLine((e as Error).message, 60);
    }
  }
  throw new Error(last === SLOW ? SLOW : `聲音檔下載失敗（${last || "沒有回應"}）`);
}
/** 真的是 MP3 或 M4A 才收：對方有時給的是網頁。 */
export const isSoundHead = (h: Uint8Array): boolean => (h[0] === 0x49 && h[1] === 0x44 && h[2] === 0x33) || (h[0] === 0xff && ((h[1] ?? 0) & 0xe0) === 0xe0) || (h[4] === 0x66 && h[5] === 0x74 && h[6] === 0x79 && h[7] === 0x70);
async function download(b: Base, l: Link, key: string, until: number): Promise<number> {
  const end = Math.min(until, Date.now() + DOWNLOAD_MS);
  const size = await pour(b, key, limited(await openLink(l, end), end), "audio/mpeg", MAX);
  const h = await b.env.MEDIA.get(key, { range: { offset: 0, length: 12 } });
  if (h && isSoundHead(new Uint8Array(await new Response(h.body as ReadableStream).arrayBuffer()))) return size;
  await b.env.MEDIA.delete(key);
  throw new Error(`下載到的檔案不是聲音檔（${Math.round(size / 1024)} KB）`);
}

/** 做完了：把先記的那一筆改成真正的結果。 */
const settle = (b: Base, id: number, o: { ok: boolean; note: string; ms: number; calls: number; bytes?: number }): Promise<number> =>
  run(b.db, "UPDATE yt_audio_log SET ok = ?2, note = ?3, ms = ?4, calls = ?5, bytes = ?6 WHERE id = ?1", id, o.ok ? 1 : 0, o.note.replace(/(https?:\/\/\S{60})\S*/g, "$1…").slice(0, 300), Math.max(1, o.ms), o.calls, o.bytes ?? 0);
/** 拿一次。拿不到丟 WayFail，該休息的已經讓它休息了。until＝做到什麼時候一定要停（工作的時間到了會被關掉）。 */
async function tryWay(b: Base, way: YtWay, video: string, key: string, say: Say, until: number): Promise<number> {
  const t0 = Date.now();
  const id = await book(b, way, video);
  if (id === null) throw new WayFail("full", "次數用完了");
  let calls = 0;
  try {
    await say("請對方準備聲音");
    const link = await ask(b, way, video, until);
    calls = link.calls;
    await say("下載聲音檔");
    // 下載網址一小時內有效、已經扣過錢了：傳到一半斷掉，用同一個網址再下載一次，不重新要。
    const bytes = await download(b, link, key, until).catch((e: unknown) => {
      if (until - Date.now() < 120_000) throw e;
      return clock.sleep(3000).then(() => download(b, link, key, until));
    });
    await settle(b, id, { ok: true, note: "", ms: Date.now() - t0, calls, bytes });
    await wayOk(b, way);
    return bytes;
  } catch (e) {
    const message = e instanceof HttpError || e instanceof Error ? e.message : "下載途中斷線";
    // 等太久＝這支影片太長，不是它壞掉。
    const why: Why = e instanceof WayFail ? e.why : message === SLOW ? "video" : "service";
    await settle(b, id, { ok: false, note: message, ms: Date.now() - t0, calls: e instanceof WayFail ? e.calls : calls });
    if (why === "key") await rest(b, way, 6 * 3600, NO_KEY);
    if (why === "money") await rest(b, way, 6 * 3600, NO_MONEY);
    if (why === "service") await wayBad(b, way);
    throw new WayFail(why, message);
  }
}

/** 存著的聲音檔；檔案真的還在才算。 */
export async function keptAudio(b: Base, video: string): Promise<string | null> {
  const r = await row<{ audio_key: string }>(b.db, "SELECT audio_key FROM yt_audio WHERE video = ?", video);
  return r && (await b.env.MEDIA.head(r.audio_key)) ? r.audio_key : null;
}
/** 哪些 YouTube 影片有存聲音檔（影片編號 → 檔案）。聽課模式、縮小時改播聲音都要問，平常在記憶體裡。 */
export async function soundFiles(b: Base): Promise<ReadonlyMap<string, string>> {
  const list = await b.snapshot("yt-audio", ["speech"], () => rows<{ video: string; audio_key: string }>(b.db, "SELECT video, audio_key FROM yt_audio"));
  const had = soundMaps.get(list);
  if (had) return had;
  const map = new Map(list.map((r) => [r.video, r.audio_key]));
  soundMaps.set(list, map);
  return map;
}
const soundMaps = new WeakMap<object, ReadonlyMap<string, string>>();
/** 後台「測試」：真的拿一次，會扣一次錢。拿到就存起來，以後轉文字直接用。 */
export async function testWay(b: Base, way: YtWay, video: string, until: number): Promise<{ ok: boolean; note: string }> {
  const key = keepKey(video);
  try {
    // 已經存過的不蓋掉：測試的那一份放在暫存的位置，試完就刪。
    const had = await keptAudio(b, video);
    const to = had ? `tr-audio/test-${video}.mp3` : key;
    const bytes = await tryWay(b, way, video, to, async () => undefined, until);
    if (had) await b.env.MEDIA.delete(to);
    else await keep(b, video, key, bytes, way);
    return { ok: true, note: `拿到了，${(bytes / 1_048_576).toFixed(1)} MB` };
  } catch (e) {
    return { ok: false, note: e instanceof Error ? e.message : "沒有拿到" };
  }
}
/**
 * 存好了：聽課模式、縮小播放馬上用得到；正在等這支聲音的逐字稿馬上可以轉（以前拿不到才算沒做成的也接著做）。
 * 人按過「先停下來」的不動。
 */
const keep = (b: Base, video: string, key: string, bytes: number, way: string): Promise<number[]> => {
  const now = new Date().toISOString();
  return write(b.db, [
    st(b.db, "INSERT OR REPLACE INTO yt_audio (video, audio_key, bytes, way, created_at) VALUES (?, ?, ?, ?, ?)", video, key, bytes, way, now),
    st(b.db, "DELETE FROM yt_pulls WHERE video = ?", video),
    st(b.db, "UPDATE transcripts SET state = 'queued', wake_at = '', held_until = '', stage = '', note = '', tries = 0, updated_at = ?2 WHERE src = ?1 AND (state IN ('queued', 'wait') OR (state = 'work' AND held_until < ?2) OR (state = 'failed' AND have_json = '[]'))", `yt:${video}`, now),
    bump(b.db, "speech"),
  ]);
};
/** 拿不到的影片：總部在手機、電腦上選原始影片，只上傳聲音；從那一份複製過來，永遠留著。 */
export async function keepUploaded(b: Base, video: string, from: string): Promise<void> {
  const o = await b.env.MEDIA.get(from);
  const h = o && new Uint8Array(await new Response((await b.env.MEDIA.get(from, { range: { offset: 0, length: 12 } }))!.body as ReadableStream).arrayBuffer());
  if (!o || !h || !isSoundHead(h)) throw new Error("這個檔案不是聲音檔，請重新選一次影片");
  const key = keepKey(video);
  await keep(b, video, key, await pour(b, key, o.body as ReadableStream<Uint8Array>, "audio/mpeg", MAX), "upload");
}
/** 記著有、檔案卻不見了：把紀錄拿掉，之後會重新去拿一次。 */
export const forgetAudio = (b: Base, video: string): Promise<number[]> => write(b.db, [st(b.db, "DELETE FROM yt_audio WHERE video = ?", video), bump(b.db, "speech")]);

/** wait 有數字＝服務在休息，不是這支影片的錯，幾秒後再來；blamed＝是這支影片的問題（私人、已刪除、太長），多試也沒用。 */
export type Fetched = { got: true } | { got: false; why: string; wait: number | null; blamed: boolean };
/** 去拿一支。 */
export async function fetchSound(b: Base, video: string, say: Say, until: number): Promise<Fetched> {
  const key = keepKey(video);
  let [message, blamed, count] = ["", false, false];
  for (const { way, restUntil } of usable(await waysNow(b))) {
    // 剩不到兩分鐘就不開始了：一定拿不完，白白扣一次錢。
    if (restUntil || until - Date.now() < 120_000) continue;
    try {
      const bytes = await tryWay(b, way, video, key, say, until);
      await keep(b, video, key, bytes, way);
      return { got: true };
    } catch (e) {
      if (!(e instanceof WayFail)) throw e;
      message = e.message;
      blamed ||= e.why === "video";
      // 次數用完、金鑰不對不是真的試過；影片拿不到、對方出錯才算試了一次。
      count ||= e.why === "video" || e.why === "service";
    }
  }
  const after = await waysNow(b);
  const secTo = (at: number): number => Math.max(60, Math.ceil((at - Date.now()) / 1000));
  if (count) return { got: false, why: message, wait: null, blamed };
  const all = resting(after);
  return { got: false, why: all?.why ?? message, wait: all ? secTo(all.until) : 60, blamed };
}
