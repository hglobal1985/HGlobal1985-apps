import { Platform } from "react-native";
import { inAppNow, type InAppInfo } from "../../../server-shared/src/in-app-ua";

export type { InAppInfo };
export { openInSystemBrowser } from "./open-system-browser";

/**
 * App 內建瀏覽器（杜杜龍 2026-11-17 統一稱呼）：LINE、Facebook、Instagram、微信…點連結時在自己視窗裡開的網頁，功能常被限制
 * （例如不准程式代按播放）。對照：手機自己的 Chrome、Safari 叫「系統瀏覽器」。
 * 偵測靠瀏覽器識別字串（Telegram 靠它放在網頁裡的物件）；App 清單在 packages/server-shared/src/in-app-ua.ts（伺服器也用同一份）。
 */
let cached: InAppInfo | null | undefined;
/** 目前是否在 App 內建瀏覽器裡；不是（或不是網頁版）回 null。 */
export function inAppBrowser(): InAppInfo | null {
  if (cached !== undefined) return cached;
  if (Platform.OS !== "web" || typeof navigator === "undefined") return (cached = null);
  return (cached = inAppNow());
}
