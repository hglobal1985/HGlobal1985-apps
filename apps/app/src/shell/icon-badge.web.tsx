/**
 * 主畫面圖示上的紅色數字：跟分頁列「聊天」的數字一樣（iPhone 從主畫面打開的、電腦安裝版；安卓由系統自己照通知顯示）。
 * 沒打開的時候由推播改（sw/push.ts）；打開、看過了就由這裡改小、清掉。
 */
import { useEffect } from "react";
import { useSession } from "@kit/session";
import { badges } from "./slots.ts";

const nav = navigator as { setAppBadge?: (n: number) => Promise<void>; clearAppBadge?: () => Promise<void> };

export default function IconBadge() {
  const { state } = useSession();
  // 還沒問到有幾則之前先不動，不然剛打開會先消失一下；登出了就清掉
  const n = badges.use((b) => b.chat);
  const show = state === "guest" ? 0 : n;
  useEffect(() => {
    if (show === undefined || !nav.setAppBadge) return;
    void (show > 0 ? nav.setAppBadge(show) : nav.clearAppBadge?.())?.catch(() => undefined);
  }, [show]);
  return null;
}
