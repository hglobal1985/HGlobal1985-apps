/** 要不要問他打開通知、在哪一頁問（純函式，測試看 tests/push-again.test.ts）。為什麼再問一次看 push-again.ts。 */
import type { PushHeal, PushState } from "./push.ts";

export type AskKind = "lost" | "again";

/** 現在要不要問、問哪一種。lost＝本來有開，被手機弄丟了，修不好才問；內建瀏覽器（LINE…）裡面開不了，不問也不算問過。 */
export function askWhich(x: { heal: PushHeal; state: PushState; turnedOff: boolean; askedLost: boolean; asked: boolean; inApp: boolean }): AskKind | null {
  if (x.state !== "off" && x.state !== "denied" && x.state !== "ios-needs-install") return null;
  if (x.heal === "lost" && !x.askedLost && !x.turnedOff) return "lost";
  return x.asked || x.inApp ? null : "again";
}
/**
 * 只在首頁、找課、聊天、我的這四頁問。短影音、分享進來的第一個畫面（課程、系列、中心…）、聽課、填資料、和人聊天打字時都不跳。
 */
export const askHere = (path: string): boolean => /^\/(?:home|find|chat|me)\/?$/.test(path);
