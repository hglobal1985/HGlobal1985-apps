/**
 * 每按一下的回應：聲音＋震動。預設都開，「我的 → 設定」各有一個開關。
 *   feel("tap")      一般的按鈕（Press、Button 已經自動做了，不用自己叫）
 *   feel("like")     按讚；feel("done") 完成；feel("open") 打開面板；feel("error") 不行
 * 真正發聲的程式第一次用到才下載。
 */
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
