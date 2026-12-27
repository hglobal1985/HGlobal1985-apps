/** 手機通知的登記（手機 App 版上架時才開；網頁版見 push.web.ts，兩邊的名字要一樣）。 */
import { unblockSteps } from "./push-check.ts";
export type PushState = "unsupported" | "ios-needs-install" | "not-ready" | "denied" | "off" | "on";
export type PushHeal = "ok" | "lost" | "none";
/** 現在是什麼狀態、怎麼辦。 */
export const PUSH_SAY: Record<PushState, string> = {
  on: "有新消息時會跳出提醒，沒打開 App 也收得到。",
  off: "還沒打開：要打開 App 才看得到新消息。",
  denied: "你之前選了「不允許」。請到手機的「設定 → 通知」（或瀏覽器的網站設定）允許這個網站，再回來打開。",
  "ios-needs-install": "iPhone、iPad 要先把行動大學放到主畫面，再從主畫面的圖示打開，才收得到通知。",
  unsupported: "這個瀏覽器不能收通知，請改用 Chrome、Edge 或 Safari。",
  "not-ready": "手機通知還沒開放，開放後就能在這裡打開。",
};
export const pushState = (_who: string): Promise<PushState> => Promise.resolve("unsupported");
export const enablePush = (_who: string): Promise<PushState> => Promise.resolve("unsupported");
export const disablePush = (): Promise<PushState> => Promise.resolve("unsupported");
export const pushTurnedOff = (): boolean => false;
export const healPush = (_who: string): Promise<PushHeal> => Promise.resolve("none");
export const detachPush = (): Promise<void> => Promise.resolve();
export const thisDevice = (): Promise<string | null> => Promise.resolve(null);
/** 每次回到畫面就叫一次；回傳停止。 */
export const onBack = (_fn: () => void): (() => void) => () => undefined;
/** 這一台是哪一種系統：教他檢查設定時只列用得到的。 */
export const pushOs = (): "ios" | "android" | "desk" => "android";
export const howToUnblock = (): string[] => unblockSteps("android", "app");
export const inOtherApp = (): boolean => false;
