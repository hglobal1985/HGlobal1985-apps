import { useEffect } from "react";

/**
 * 網頁版：瀏覽器不允許網頁調整螢幕亮度（沒有這種功能），能做的是「螢幕保持常亮」（Screen Wake Lock）：
 * 顯示 QR Code 時手機不會自動變暗、休眠，方便對方掃描；QR Code 收起來就放開（杜杜龍 2026-12-10）。
 * App（iOS／Android）版會真的把亮度調到最亮，見 qr-bright.ts。
 */
type Sentinel = { release: () => Promise<void> };
let count = 0;
let lock: Sentinel | null = null;

async function acquire() {
  try {
    const wl = (navigator as unknown as { wakeLock?: { request: (t: "screen") => Promise<Sentinel> } }).wakeLock;
    if (wl && count > 0 && !lock) lock = await wl.request("screen");
  } catch {
    // 不支援或被拒絕（例如省電模式）就算了，不影響顯示。
  }
}

export function useQrBright(): void {
  useEffect(() => {
    if (typeof navigator === "undefined") return;
    count++;
    void acquire();
    // 切到別的 App 再回來時，瀏覽器會自動放開常亮，要重新要一次。
    const again = () => {
      if (document.visibilityState === "visible") {
        lock = null;
        void acquire();
      }
    };
    document.addEventListener("visibilitychange", again);
    return () => {
      document.removeEventListener("visibilitychange", again);
      count--;
      if (count === 0 && lock) {
        void lock.release().catch(() => undefined);
        lock = null;
      }
    };
  }, []);
}
