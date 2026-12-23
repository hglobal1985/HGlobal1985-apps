/**
 * 手機什麼時候可以響（杜杜龍 2026-12-23 通知全面優化）。只有這一份，推播、開課提醒、待辦提醒都問這裡，不要另外寫時段判斷。
 * - 重要（now）：只有深夜不響（nightFrom～quietTo，預設晚上 10 點～早上 8 點）。
 * - 一般（day）：晚上就不響（quietFrom～quietTo，目前設定晚上 8 點～早上 8 點）。
 * - 聊天訊息不在這裡：有人傳訊息一律馬上響。
 * quietFrom 和 quietTo 一樣＝整個不限制時段。
 */
import { NOTICE_TYPES, type AppSettings, type NoticeType } from "../contract.ts";

const H = 3600_000;
const TW = 8 * H;
type Cfg = Pick<AppSettings, "pushModes" | "quietFrom" | "quietTo" | "nightFrom">;

/** 這段時間不響嗎；不在的話，最近一段已經結束的不響時段（UTC 毫秒）。from === to＝不啟用。 */
export function quietWindow(now: number, from: number, to: number): { quiet: boolean; last: { start: number; end: number } | null } {
  if (from === to) return { quiet: false, last: null };
  const len = ((to - from + 24) % 24) * H;
  const tw = now + TW;
  const day0 = Math.floor(tw / 86_400_000) * 86_400_000;
  for (let d = 0; d <= 2; d++) {
    const start = day0 - d * 86_400_000 + from * H;
    if (start > tw) continue;
    if (tw < start + len) return { quiet: true, last: null };
    return { quiet: false, last: { start: start - TW, end: start + len - TW } };
  }
  return { quiet: false, last: null };
}

/** 深夜開始的時間：不可以比「白天才響」的停止時間還早（設反了就以晚的為準）；和早上恢復的時間一樣＝重要通知整晚都響。 */
const nightOf = (c: Cfg) => (c.nightFrom === c.quietTo || ((c.nightFrom - c.quietFrom + 24) % 24) < ((c.quietTo - c.quietFrom + 24) % 24) ? c.nightFrom : c.quietFrom);

/** 現在這一刻：哪些種類可以響、哪些永遠不響（其餘＝等時段到了再補送）。 */
export function ringNow(app: Cfg, now: number): { ok: NoticeType[]; never: NoticeType[] } {
  const off = app.quietFrom === app.quietTo;
  const day = off || !quietWindow(now, app.quietFrom, app.quietTo).quiet;
  const important = off || !quietWindow(now, nightOf(app), app.quietTo).quiet;
  const all = Object.keys(NOTICE_TYPES) as NoticeType[];
  return { ok: all.filter((t) => (app.pushModes[t] === "now" && important) || (app.pushModes[t] === "day" && day)), never: all.filter((t) => app.pushModes[t] === "off") };
}

/**
 * 「明天開課提醒」幾點發：平常晚上 8 點；如果那時候這種通知已經不響了，就提早到不響之前一小時。
 * （以前固定 8 點才發、偏偏 8 點起不響，結果隔天早上才跳出「明天開課」；杜杜龍 2026-12-23。）
 */
export function reminderHour(app: Cfg): number {
  if (app.quietFrom === app.quietTo) return 20;
  const stop = app.pushModes.reminder === "day" ? app.quietFrom : nightOf(app);
  return stop > 12 ? Math.min(20, stop - 1) : 20;
}
