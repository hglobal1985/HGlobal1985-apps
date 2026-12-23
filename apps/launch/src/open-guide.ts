import { inAppOf, telegramCookieOn } from "../../../packages/server-shared/src/in-app-ua.ts";
import type { StaticFiles } from "./site.ts";

/**
 * 「花園大門」引導頁（杜杜龍 2026-12-23）：在 LINE、Facebook 等 App 的內建瀏覽器打開任何網址，伺服器直接送一個很小的網頁
 * （引導頁程式 /open-guide.js 直接寫在網頁裡，約 25 KB），不必先下載整個 App（1 MB 以上），舊手機也馬上看得到、動畫也順。
 * 引導頁本身在 apps/mobile/src/features/open-guide（boot.ts），部署時由 scripts/embed-static.mjs 打包。
 * 登入完成的回程網址（/auth/…）例外，和前台 lib/open-guide.ts 的 guideOn 同一條規則。
 */
export const wantsGuide = (req: Request, url: URL): boolean => !url.pathname.startsWith("/auth/") && (!!inAppOf(req.headers.get("user-agent") ?? "") || telegramCookieOn(req.headers.get("cookie")));

let script: string | undefined;

/** 留下原本網頁的標題、分享預覽、底色，拿掉整個 App 的程式，換成引導頁的程式。沒有打包到引導頁（本機沒跑 embed）回 null，照常送 App。 */
export function guidePage(html: string, files: StaticFiles): string | null {
  const boot = files["/open-guide.js"];
  const end = html.indexOf("</head>");
  if (!boot || end < 0) return null;
  script ??= new TextDecoder().decode(Uint8Array.from(atob(boot.data), (c) => c.charCodeAt(0))).replace(/<\/script/gi, "<\\/script");
  const head = html.slice(0, end).replace(/<script\b[\s\S]*?<\/script>/g, "").replace(/<style id="hg-(?:boot|wait)-css">[\s\S]*?<\/style>/g, "");
  return `${head}<style>body{margin:0}</style></head><body><div id="root"></div><script>${script}</script></body></html>`;
}
