import { Platform } from "react-native";
import { cachedGet } from "@/api/client";
import type { FeedbackInfo } from "@/api/client";

/**
 * 問題回報用的畫面截圖與頁面資料（杜杜龍 2026-12-15）。截圖只在背景存檔傳送，不顯示給會員看。
 * 網頁版用 html2canvas「重畫」目前畫面（不是真的拍螢幕，影片畫面可能是黑的）；用到才下載。手機 App 版沒有截圖。
 */
export async function captureScreen(): Promise<Blob | null> {
  if (Platform.OS !== "web" || typeof document === "undefined") return null;
  try {
    const { default: html2canvas } = await import("html2canvas");
    const w = window.innerWidth;
    const h = window.innerHeight;
    const job = html2canvas(document.body, { x: 0, y: 0, width: w, height: h, windowWidth: w, windowHeight: h, scale: Math.min(window.devicePixelRatio || 1, 1.5), useCORS: true, logging: false, backgroundColor: "#ffffff", ignoreElements: (el) => (el as HTMLElement).dataset?.feedbackIgnore === "1" || el.tagName === "IFRAME" });
    // 畫面很複雜時最多等 8 秒，超過就不附截圖（回報照樣送得出去）。
    const canvas = await Promise.race([job, new Promise<null>((ok) => setTimeout(() => ok(null), 8000))]);
    if (!canvas) return null;
    return await new Promise<Blob | null>((ok) => canvas.toBlob((b) => ok(b), "image/jpeg", 0.72));
  } catch {
    return null;
  }
}

/** 目前在哪一頁（只取站內路徑與參數）。 */
export const currentPage = (): string => (typeof location !== "undefined" ? (location.pathname + location.search).slice(0, 300) : "/");

/** 自動附上的資料：裝置、螢幕、版本、模式（不含任何會員資料）。 */
export async function collectInfo(mode: string): Promise<FeedbackInfo> {
  const info: FeedbackInfo = { platform: Platform.OS, mode };
  if (Platform.OS !== "web" || typeof window === "undefined") return info;
  info.ua = navigator.userAgent.slice(0, 300);
  info.screen = `${screen.width}x${screen.height}@${window.devicePixelRatio || 1}`;
  info.viewport = `${window.innerWidth}x${window.innerHeight}`;
  info.lang = navigator.language;
  info.online = navigator.onLine;
  info.standalone = (navigator as unknown as { standalone?: boolean }).standalone === true || !!window.matchMedia?.("(display-mode: standalone)").matches;
  const v = await cachedGet<{ sha?: string | null; preview?: unknown }>("/version", 60_000).catch(() => null);
  if (v?.sha) info.version = v.sha.slice(0, 12);
  info.preview = !!v?.preview;
  return info;
}
