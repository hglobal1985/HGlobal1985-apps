/**
 * 螢幕不要自己變暗、關掉：`useKeepAwake()`，離開那一頁就恢復。行動條碼（QrCode）已經內建，不用再寫。
 * 網頁沒有辦法調亮度，只能不讓它暗下去；不支援的瀏覽器就算了。切到別的 App 再回來，要重新要一次。
 */
import { useEffect } from "react";

type Lock = { release: () => Promise<void> };
export function useKeepAwake(on = true): void {
  useEffect(() => {
    const wake = (navigator as { wakeLock?: { request: (kind: "screen") => Promise<Lock> } }).wakeLock;
    if (!on || !wake) return;
    let lock: Lock | null = null;
    let gone = false;
    const ask = () => {
      if (document.visibilityState !== "visible") return;
      void wake.request("screen").then(
        (x) => {
          if (gone) return void x.release();
          lock = x;
        },
        () => undefined, // 快沒電、省電模式時手機會拒絕
      );
    };
    ask();
    document.addEventListener("visibilitychange", ask);
    return () => {
      gone = true;
      document.removeEventListener("visibilitychange", ask);
      void lock?.release().catch(() => undefined);
    };
  }, [on]);
}
