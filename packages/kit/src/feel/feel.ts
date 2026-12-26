/**
 * 每按一下的回應：聲音＋震動。預設都開，「我的 → 設定」各有一個開關。
 *   feel("tap")      一般的按鈕（Press、Button 已經自動做了，不用自己叫）
 *   feel("like")     按讚；feel("done") 完成；feel("open") 打開面板；feel("error") 不行
 * 每一款佈景有自己的聲音（skin/<代號>/index.ts 的 sound）。真正發聲的程式第一次用到才下載。
 */
import type { SoundNote } from "../skin/types.ts";
import { getPrefs } from "../store/prefs.ts";

export type Feel = "tap" | "open" | "close" | "like" | "done" | "error";

let engine: Promise<typeof import("./engine")> | null = null;
/** 先準備好（外框閒下來時呼叫一次），第一聲才不會慢半拍。 */
export const warmFeel = (): void => void (engine ??= import("./engine")).catch(() => (engine = null));

export function feel(kind: Feel | false): void {
  if (!kind) return;
  const { sound, buzz } = getPrefs();
  if (!sound && !buzz) return;
  (engine ??= import("./engine")).then(
    (e) => e.react(kind, { sound, buzz }),
    () => (engine = null),
  );
}
/** 佈景裡的小玩意自己的聲音（火車的汽笛…）：會員關掉音效就不響。 */
export function ring(notes: readonly SoundNote[]): void {
  if (!getPrefs().sound) return;
  (engine ??= import("./engine")).then(
    (e) => e.ring(notes),
    () => (engine = null),
  );
}
