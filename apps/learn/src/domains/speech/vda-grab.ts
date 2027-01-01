/**
 * 後台「自己下載一支」：貼網址，格式、畫質、音質、語言、只要某一段…自己選，做好給一個一小時內有效的下載網址。
 * 不存在我們的空間。和自動拿的算在同一個次數上限裡。離開頁面就不再問；對方可能照樣做好、扣錢，所以照用掉算。
 */
import { VDA_ASK, VDA_FORMATS, VDA_KBPS, VDA_LANGS, VDA_MIN, type VdaAsk, type VdaStep, vdaWhy, vdaWrong } from "../../shared.ts";
import type { Ctx } from "../../kernel/ctx.ts";
import { row, run } from "../../kernel/db.ts";
import { fail } from "../../kernel/http.ts";
import { clock } from "../locker/catcher.ts";
import { HOST, type Reply, V2, WayFail, askUrl, call, refused, timesOf } from "./vda.ts";
import { byHand, settle } from "./youtube.ts";
import { book } from "./yt-ways.ts";

const WAY = "vda";
/** 一次問最多等這麼久才回；畫面再接著問。 */
const HOLD_MS = 20_000;
const EVERY = 2000;
const JOB = /^\/(api|ajax)\/progress(\.php)?\?id=[\w-]{1,80}$/;

function clean(v: Partial<Record<keyof VdaAsk, unknown>>): VdaAsk {
  const num = (x: unknown, lo: number, hi: number, or: number): number => (Number.isFinite(Number(x)) ? Math.min(hi, Math.max(lo, Math.round(Number(x)))) : or);
  const a: VdaAsk = {
    url: String(v.url ?? "").trim(), format: Object.hasOwn(VDA_FORMATS, String(v.format)) ? (v.format as VdaAsk["format"]) : VDA_ASK.format,
    kbps: (VDA_KBPS as readonly unknown[]).includes(v.kbps) ? (v.kbps as number) : VDA_ASK.kbps, lang: Object.hasOwn(VDA_LANGS, String(v.lang)) ? String(v.lang) : "",
    from: num(v.from, 0, 86_400, 0), to: num(v.to, 0, 86_400, 0), long: v.long === true, maxMin: num(v.maxMin, VDA_MIN.lo, VDA_MIN.hi, VDA_ASK.maxMin), exact: v.exact === true, split: v.split === true,
  };
  const wrong = vdaWrong(a);
  return wrong ? fail(400, "ask", wrong) : a;
}
const linkOf = (d: Reply): string => (d.download_url && /^https:\/\//.test(d.download_url) ? d.download_url : "");
/** 做好了、還在做，或丟出原因；結果記在同一筆紀錄。 */
async function look(c: Ctx, id: number, job: string, d: Reply, calls: number, ms: number): Promise<VdaStep> {
  const link = linkOf(d);
  const step: VdaStep = { id, job, done: !!link, link, title: String(d.title ?? "").slice(0, 200), note: "", percent: Math.min(100, Math.max(0, Math.round(Number(d.progress ?? 0) / 10))) };
  if (link) await settle(c, id, { ok: true, note: "", ms, calls });
  else if (d.status === "failed" || Number(d.progress) >= 1000) return lost(c, id, step, await refused(c, WAY, 200, d), ms);
  return step;
}
async function lost(c: Ctx, id: number, step: VdaStep, e: WayFail, ms: number): Promise<VdaStep> {
  await settle(c, id, { ok: false, note: e.message, ms, calls: e.calls });
  await byHand(c, WAY, e.why);
  return { ...step, done: true, note: e.message };
}

/** POST /admin/yt-audio/grab */
export async function grabOne(c: Ctx): Promise<VdaStep> {
  const a = clean(await c.body<Partial<Record<keyof VdaAsk, unknown>>>());
  if (!c.env.VDA_API_KEY) return fail(503, "not_ready", "還沒設定金鑰，設定好才能用");
  const why = vdaWhy(a);
  const t0 = Date.now();
  const id = await book(c, WAY, a.url.slice(0, 200));
  if (id === null) return fail(429, "full", "今天或這個月的次數用完了。要用的話，把「最多用幾次」調高");
  const split = a.split && !why.split;
  const q = {
    format: a.format, url: a.url, audio_quality: why.kbps ? "" : a.kbps, audio_language: a.lang, start_time: a.from || "", end_time: a.to || "", allow_extended_duration: a.long ? 1 : "", max_duration: a.maxMin,
    require_quality: a.exact && !why.exact ? 1 : "", no_merge: split ? 1 : "", wait: 15,
  };
  const empty: VdaStep = { id, job: "", done: false, link: "", title: "", note: "", percent: 0 };
  try {
    // 「畫面、聲音分開」只有另一個入口收。
    const { status, data } = await call(askUrl(c, split ? "/ajax/download.php" : V2, q), 50_000);
    if (status !== 200) return await lost(c, id, empty, await refused(c, WAY, status, data), Date.now() - t0);
    const calls = timesOf(data) * VDA_FORMATS[a.format].units;
    const next = (data.progress_url ?? "").startsWith(`${HOST}/`) ? data.progress_url!.slice(HOST.length) : data.id ? `/ajax/progress?id=${data.id}` : "";
    if (!linkOf(data) && !JOB.test(next)) return await lost(c, id, empty, data.success === false ? await refused(c, WAY, 200, data) : new WayFail("service", "對方沒有給下載網址"), Date.now() - t0);
    await run(c.db, "UPDATE yt_audio_log SET calls = ? WHERE id = ?", calls, id);
    return await look(c, id, next, data, calls, Date.now() - t0);
  } catch (e) {
    if (!(e instanceof WayFail)) throw e;
    return lost(c, id, empty, e, Date.now() - t0);
  }
}
/** POST /admin/yt-audio/grab/step：接著問同一筆；最多等二十秒。 */
export async function grabStep(c: Ctx): Promise<VdaStep> {
  const b = await c.body<{ id?: unknown; job?: unknown }>();
  const log = typeof b.id === "number" ? await row<{ calls: number; at: string; ms: number }>(c.db, "SELECT calls, at, ms FROM yt_audio_log WHERE id = ? AND way = ?", b.id, WAY) : null;
  if (!log || log.ms || typeof b.job !== "string" || !JOB.test(b.job)) return fail(400, "job", "找不到這一筆下載，請重新開始");
  const [end, age] = [Date.now() + HOLD_MS, (): number => Date.now() - Date.parse(log.at)];
  let step: VdaStep = { id: b.id as number, job: b.job, done: false, link: "", title: "", note: "", percent: 0 };
  for (;;) {
    // 偶爾問不到沒關係，下一次再問。
    const { status, data } = await call(HOST + b.job, 15_000).catch((): { status: number; data: Reply } => ({ status: 0, data: {} }));
    if (status === 200) step = await look(c, step.id, step.job, data, log.calls, age());
    if (step.done || Date.now() + EVERY > end) return step;
    await clock.sleep(EVERY);
  }
}
