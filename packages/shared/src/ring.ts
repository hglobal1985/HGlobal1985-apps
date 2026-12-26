/**
 * 手機什麼時候可以響：全站只有這一份，推播、上課提醒、後台的時間表都問這裡，不要另外寫時段判斷。
 * - 重要（ring）：只有深夜不響（nightFrom～quietTo，預設晚上 10 點～早上 8 點）。
 * - 一般（quiet）：晚上就不響（quietFrom～quietTo，預設晚上 8 點～早上 8 點），早上合成一則補送。
 * - 聊天訊息不在這裡：有人傳訊息一律馬上響。
 */
import { type NoticePush, noticeDef } from "./notice-types/index.ts";
import type { NoticeRules } from "./settings/talk.ts";

const H = 3600_000;
const DAY = 24 * H;
const TW = 8 * H;
type Hours = Pick<NoticeRules, "quietFrom" | "quietTo" | "nightFrom">;

/** 這一種通知現在的設定：後台改過就用改的；沒登記的、固定不響的＝不響。 */
export function pushMode(r: Pick<NoticeRules, "push">, type: string): NoticePush {
  const d = noticeDef(type);
  return !d || d.push === "none" ? "none" : (r.push[type] ?? d.push);
}
/** 深夜從幾點開始：不可以比「一般的停止時間」還早（設反了就以晚的為準）；和早上恢復的時間一樣＝重要的整晚都響。 */
const nightOf = (r: Hours) => (r.nightFrom === r.quietTo || (r.nightFrom - r.quietFrom + 24) % 24 < (r.quietTo - r.quietFrom + 24) % 24 ? r.nightFrom : r.quietFrom);

/** 現在在不響的時段裡嗎：在的話回它什麼時候結束（毫秒），不在回 null。from 和 to 一樣＝沒有這段時間。 */
export function quietUntil(now: number, from: number, to: number): number | null {
  if (from === to) return null;
  const len = ((to - from + 24) % 24) * H;
  const tw = now + TW;
  const today = Math.floor(tw / DAY) * DAY;
  // 昨天晚上開始、還沒結束的，或今天開始的。
  for (const start of [today - DAY + from * H, today + from * H]) if (tw >= start && tw < start + len) return start + len - TW;
  return null;
}
/** 最早什麼時候可以響；null＝永遠不響。 */
export function ringAt(r: Hours, mode: NoticePush, now: number): number | null {
  if (mode === "none") return null;
  if (r.quietFrom === r.quietTo) return now;
  return quietUntil(now, mode === "quiet" ? r.quietFrom : nightOf(r), r.quietTo) ?? now;
}
/**
 * 「明天開課」幾點發：平常前一天晚上 8 點；那時候這種通知已經不響了，就提早到不響之前一小時
 * （不然隔天早上才跳出「明天開課」，變成錯的消息）。
 */
export function reminderHour(r: Hours & Pick<NoticeRules, "push">): number {
  if (r.quietFrom === r.quietTo) return 20;
  const stop = pushMode(r, "reminder") === "quiet" ? r.quietFrom : nightOf(r);
  return stop > 12 ? Math.min(20, stop - 1) : 20;
}
