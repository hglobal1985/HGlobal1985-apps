import { inAppBrowser } from "@/lib/in-app-browser";

/**
 * 引導頁開關（杜杜龍 2026-12-23）：在 LINE、Facebook 等 App 的內建瀏覽器打開行動大學的任何網址，都只顯示同一個「花園大門」引導頁
 * （features/open-guide），按「走進校園」改用手機自己的瀏覽器打開同一個網址；網址後面的內容不載入。
 * 登入完成的回程網址（/auth/…）例外，避免登入做到一半被擋住。
 * 引導頁出現時，網址上的邀請碼（?r=）與至尊模式（?m=XL）不可以先讀掉，要原樣帶到手機的瀏覽器（invite-link.ts、mode-link.ts 會先問這裡）。
 */
export const guideOn = (): boolean => !!inAppBrowser() && !window.location.pathname.startsWith("/auth/");
