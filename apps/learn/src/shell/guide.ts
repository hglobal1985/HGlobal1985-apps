/**
 * LINE、Facebook、Instagram 等 App 的內建瀏覽器專用的首頁：先看到花園，按「走進校園」才用手機自己的瀏覽器打開同一個網址。
 * 很小的一頁，不載入 App，也不載入網址後面的內容。規則正本：docs/rules/member-central.md「花園大門引導頁」。
 */
import { inAppOf, telegramCookieOn } from "../../../../packages/server-shared/src/in-app-ua.ts";
import { headHtml } from "./head.ts";
import type { Meta, ShellAssets } from "./types.ts";

/** 要不要先給這一頁。登入回來的網址（/auth/…、/session/…）例外。抓分享預覽的機器人不會比對到。 */
export const wantsGuide = (path: string, ua: string, cookie: string | null): boolean => !/^\/(auth|session|api)\//.test(path) && (!!inAppOf(ua) || telegramCookieOn(cookie));

export type GuidePage = { meta: Meta; assets: ShellAssets };
/** 標題和分享預覽照原本那一頁的，App 的程式全部不放。伺服器回這一頁時要加 `cache-control: no-store`。 */
export function guidePage({ meta, assets }: GuidePage): string {
  const css = "body{display:flex}#root{flex:1}";
  return `<!DOCTYPE html><html lang="zh-Hant">${headHtml({ meta, assets, css, plain: true })}<body><div id="root"></div><script>${assets.guide}</script></body></html>`;
}
