/**
 * 每一頁共用的 <head>：分享預覽、圖示、加到主畫面、iPhone 設定、安全設定。
 * 對照舊網站的 apps/launch/scripts/embed-static.mjs、src/og.ts；改圖示或預覽卡只改這裡。
 */
import { TELEGRAM_BOOT } from "../../../../packages/server-shared/src/in-app-ua.ts";
import type { SkinId } from "../../../../packages/shared/src/festival.ts";
import { colorsOf } from "../../../../packages/skins/colors.ts";
import { skinFile } from "../../../../packages/skins/plain.ts";
import { stripCss, stripMeta, stripOf } from "../../../../packages/skins/strip.ts";
import { HOME_NAME, SITE_NAME } from "../../../../packages/shared/src/tab-title.ts";
import { esc } from "../../../app/stage/view/text.ts";
import type { BootData, Meta, ShellAssets } from "./types.ts";

export { SITE_NAME };
/**
 * 分享預覽的標籤。LINE、Facebook 只讀網頁原始碼，不會跑程式，所以一定要由伺服器寫好。
 * 沒有封面的用網站的預覽卡：鋪滿整張的橫圖（杜杜龍 2026-12-24），不可以用圓角的 App 圖示，LINE 會在四角露白。過節時用那一款佈景的。
 */
export function shareTags(m: Meta, skin: SkinId = "classic"): string {
  const origin = /^https?:\/\/[^/]+/.exec(m.url)?.[0] ?? "";
  const image = m.image || `${origin}${skinFile(skin, "share-card.jpg")}`;
  const d = esc((m.description || SITE_NAME).replace(/\s+/g, " ").trim().slice(0, 160));
  const t = esc(m.title);
  return `<title>${esc(m.tab ?? m.title)}</title><meta name="description" content="${d}"><meta property="og:site_name" content="${SITE_NAME}"><meta property="og:type" content="website"><meta property="og:title" content="${t}"><meta property="og:description" content="${d}"><meta property="og:url" content="${esc(m.url)}"><meta property="og:image" content="${esc(image)}"><meta name="twitter:card" content="summary">${m.index === false ? '<meta name="robots" content="noindex">' : ""}`;
}

/**
 * 不可以雙指縮放整頁（杜杜龍永久指示）；viewport-fit=cover 才量得到瀏海和底部橫條的高度。
 * 底色放在最前面：網頁一打開就是對的顏色，深色模式不會先閃一下白。
 */
export type HeadOptions = { meta: Meta; /** 正在過節的那一款：桌面圖示、預覽圖跟著換。 */ skin?: SkinId; assets: Pick<ShellAssets, "head">; css: string; /** 整頁的底色：短影音是深色，其他頁跟著深淺色。 */ dark?: boolean; /** 要最先下載的東西。 */ hints?: string; /** 內建瀏覽器那一頁不需要加到主畫面。 */ plain?: boolean; /** 放在 head 最後面的。 */ end?: string };
export function headHtml(o: HeadOptions): string {
  const { skin = "classic" } = o;
  const c = colorsOf(skin);
  const base = o.dark ? "html,body{background:#101512}" : `html,body{background:${c.light.background}}@media(prefers-color-scheme:dark){html,body{background:${c.dark.background}}}`; // 規矩例外：短影音後面的黑，每一款都一樣
  // 手機最上面那一條和主選單同色：先寫現在這一款的，開頭小程式馬上照深淺色、他自己切換過的改對；沒有小程式的那一頁讓瀏覽器自己挑。
  const top = o.plain ? stripMeta(skin) : `<meta name="theme-color" content="${stripOf(skin).light}">`;
  return `<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1, minimum-scale=1, maximum-scale=1, user-scalable=no, viewport-fit=cover"><meta name="color-scheme" content="${o.dark ? "dark" : "light dark"}">${top}${shareTags(o.meta, skin)}${o.hints ?? ""}<style>${o.plain ? "" : stripCss("classic")}${base}html,body{position:fixed;inset:0;width:100%;margin:0;overflow:hidden;overscroll-behavior:none;-webkit-text-size-adjust:100%}#root{position:absolute;inset:0;display:flex}${o.css}</style><script>${TELEGRAM_BOOT}</script>${
    o.plain ? "" : `<script>${o.assets.head}</script>`
  }<link rel="icon" type="image/png" sizes="32x32" href="${skinFile(skin, "favicon-32.png")}"><link rel="apple-touch-icon" sizes="180x180" href="${skinFile(skin, "apple-touch-icon.png")}"><meta name="mobile-web-app-capable" content="yes"><meta name="apple-mobile-web-app-capable" content="yes"><meta name="apple-mobile-web-app-title" content="${HOME_NAME}"><meta name="apple-mobile-web-app-status-bar-style" content="black-translucent">${o.end ?? ""}</head>`;
}

/** 資料放進網頁：放在不會執行的區塊裡，並且把 < 換掉，內容裡就算有 </script> 也跑不出去。 */
export const jsonBlock = (id: string, data: unknown): string => `<script type="application/json" id="${id}">${JSON.stringify(data).replace(/</g, "\\u003c").replace(/\u2028/g, "\\u2028").replace(/\u2029/g, "\\u2029")}</script>`;
/** hg＝舞台用的那一份（window.__HG）、boot＝App 用的那一份（window.__BOOT__）。 */
export const bootBlock = (boot: BootData | null, hg: unknown = null): string => jsonBlock("hg-data", { hg, boot });
