/**
 * 網頁的安全設定（跟著每一頁一起送的檔頭）。
 * 重點：網頁裡只有我們自己寫的程式跑得起來（用內容編號核對），就算有人把程式碼塞進標題、留言也不會執行；
 * 別的網站也不能把我們放在它的框裡騙人按。
 */
import type { ShellAssets } from "./types.ts";

/** 用得到的外部程式：Google 雲端硬碟挑檔案、Cloudflare 流量統計。要多加一個來源，先想清楚能不能放在自己網站。 */
const SCRIPTS = ["https://apis.google.com", "https://accounts.google.com", "https://static.cloudflareinsights.com"];

export function contentPolicy(a: Pick<ShellAssets, "hashes">): string {
  return [
    "default-src 'self'",
    `script-src 'self' ${a.hashes.map((h) => `'${h}'`).join(" ")} ${SCRIPTS.join(" ")}`,
    "style-src 'self' 'unsafe-inline' https://accounts.google.com",
    "img-src 'self' data: blob: https:",
    "media-src 'self' data: blob: https:",
    "font-src 'self' data:",
    "connect-src 'self' https: wss:",
    "frame-src 'self' https: blob:",
    "worker-src 'self' blob:",
    "manifest-src 'self'",
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join("; ");
}
/** 每一頁網頁都要加的檔頭。guide＝內建瀏覽器那一頁：每次都要重新問，不可以存起來。 */
export function pageHeaders(a: Pick<ShellAssets, "hashes">, kind: "page" | "guide" = "page"): Record<string, string> {
  return {
    "content-type": "text/html; charset=utf-8",
    // 網頁裡有這個人的資料：瀏覽器可以留著給「上一頁」用，但不可以存在中間的伺服器、也不可以直接拿舊的。
    "cache-control": kind === "guide" ? "no-store" : "private, no-cache",
    vary: "cookie, user-agent",
    "content-security-policy": contentPolicy(a),
    "x-content-type-options": "nosniff",
    "referrer-policy": "strict-origin-when-cross-origin",
    "x-frame-options": "DENY",
    "permissions-policy": "camera=(self), microphone=(self), geolocation=(), payment=(), usb=()",
  };
}
