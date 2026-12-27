/** 「YouTube 聲音」和「逐字稿」兩頁的說法（純計算，測試在 tests/admin-sound.test.ts）。 */
import { fileMonthUsd, twdText } from "@shared/cost.ts";
import { YT_WAYS, type YtBoard, type YtPull, type YtWayState } from "@shared/speech.ts";
import { sizeText } from "@shared/text.ts";
import { whenText } from "@shared/time.ts";

const GB = 1024 ** 3;
/** 大約多久：兩個星期以內說幾天，兩個月以內說幾個星期，再久說幾個月、幾年（半個也說）。 */
export function spanText(days: number): string {
  const half = (n: number, unit: string): string => {
    const x = Math.max(1, Math.round(n * 2) / 2);
    return x % 1 ? `${Math.floor(x)} ${unit}半`.replace("個月半", "個半月") : `${x} ${unit}`;
  };
  if (days < 14) return `${Math.max(1, Math.round(days))} 天`;
  if (days < 60) return `${Math.round(days / 7)} 個星期`;
  return days < 365 ? half(days / 30, "個月") : half(days / 365, "年");
}
/** 還要多久：「今天還能拿 4 次；照現在的次數一天大約 5 支，全部拿完大約還要 5 個半月」。 */
export function paceText(p: YtPull): string {
  const rest = p.all - p.have - p.bad;
  if (rest <= 0) return "";
  return [p.left === null ? "" : `今天還能拿 ${p.left} 次`, p.days ? `照現在的次數一天大約 ${p.perDay} 支，全部拿完大約還要 ${spanText(p.days)}` : ""].filter(Boolean).join("；");
}
/** 現在在做什麼、為什麼停。 */
export function nowText(p: YtPull): string {
  if (p.now) return `正在拿「${p.now.title}」：${p.now.stage}`;
  if (p.all - p.have - p.bad <= 0) return p.bad ? "能拿的都拿好了。" : "課程的影片都有聲音了。";
  return p.held || "等一下自動接著拿下一支，不用按。";
}
/** 剛剛沒拿到、拿不到的各幾支。 */
export const missText = (p: YtPull): string => [p.later ? `${p.later} 支剛剛沒拿到，時間到會自己再試` : "", p.bad ? `${p.bad} 支試了幾次都拿不到，要你看一下` : ""].filter(Boolean).join("；");

/** 聲音檔放一個月多少錢：免費的那 10 GB 別的檔案已經在用，所以照全部都要算。 */
const monthText = (bytes: number): string => {
  const t = twdText(fileMonthUsd(bytes / GB + 10));
  return t.startsWith("不到") ? t : `約 ${t}`;
};
export function keptText(k: YtBoard["kept"]): string {
  if (!k.n) return "還沒有存過。";
  return `現在一個月${monthText(k.bytes)}${k.allBytes > k.bytes ? `；全部拿完大約 ${sizeText(k.allBytes)}，一個月${monthText(k.allBytes)}` : ""}。`;
}

export type WaySay = { tone: "success" | "muted" | "warning" | "danger"; label: string; note: string };
const unit = (w: YtWayState): string => (w.way === "mp36" ? "點" : "次");
/** 用了幾次；超過或剛好用完就說「用完了」，不要寫成 312／300 讓人以為壞掉。 */
function used(label: string, n: number, cap: number, u: string): string {
  if (!cap) return `${label}用了 ${n} ${u}`;
  return n >= cap ? `${label}的 ${cap} ${u}用完了` : `${label}用了 ${n} ${u}，上限 ${cap}`;
}
/** 正在用的一款：現在能不能拿。次數用完、對方休息都會自己恢復；只有金鑰的事要人處理。 */
export function waySay(w: YtWayState): WaySay {
  const count = [w.dayCap || !w.monthCap ? used("今天", w.today, w.dayCap, unit(w)) : "", used("這個月", w.month, w.monthCap, unit(w))].filter(Boolean).join("；");
  if (w.missing) return { tone: "danger", label: "要處理", note: `${w.missing}，設定好才能用` };
  if (!w.restUntil) return { tone: "success", label: "可以用", note: count };
  const back = `${whenText(w.restUntil)} 自動恢復`;
  if (/金鑰/.test(w.why)) return { tone: "danger", label: "要處理", note: `${w.why}。到 RapidAPI 看訂閱還在不在` };
  if (/用完/.test(w.why)) {
    // 我們算的還沒到上限、對方卻說用完了：照對方說的講，不要兩句話打架。
    const theirs = !/用完了/.test(count);
    return { tone: "muted", label: w.why.startsWith("今天") ? "今天用完了" : "這個月用完了", note: `${theirs ? `對方說免費的用完了（這裡算到 ${w.month} ${unit(w)}）` : count}；${back}` };
  }
  return { tone: "warning", label: "休息一下", note: `${w.why}；${back}` };
}
/** 沒有在用的那幾款，一款一句。 */
export const idleText = (w: YtWayState): string => `${YT_WAYS[w.way]}${w.month ? `：這個月之前用過 ${w.month} ${unit(w)}` : ""}`;
