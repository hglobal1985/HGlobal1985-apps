/**
 * 手機最上面那一條（瀏覽器的工具列、安卓桌面 App 的狀態列）：永遠和那一款的主選單同一個顏色，淺色深色都是（杜杜龍 2026-12-27，以後每一款都要一致）。
 * 每一款不用另外做：照 colors.ts 的 navBar 自己來。先畫的網頁用 --strip（stage.ts 幫每一款接在後面），App 打開以後由外框接手（apps/app/src/shell/frame.tsx 的 paintTop）。
 */
import { dark, light } from "../kit/src/theme/tokens.ts";
import type { SkinId } from "../shared/src/festival.ts";
import { COLORS } from "./colors.ts";

export const stripOf = (id: SkinId): { light: string; dark: string } => (id === "classic" ? { light: light.navBar, dark: dark.navBar } : { light: COLORS[id].light.navBar, dark: COLORS[id].dark.navBar });
/** 寫在 <html> 上的顏色：html.d＝深色（apps/app/stage/run/head.ts 決定）。 */
export const stripCss = (id: SkinId): string => ((s, me) => `${me}{--strip:${s.light}}${me}.d{--strip:${s.dark}}`)(stripOf(id), id === "classic" ? "html" : `html[data-skin=${id}]`);
/** 沒有開頭小程式的網頁（內建瀏覽器引導頁、登入頁）：深色、淺色各寫一個，瀏覽器拿第一個合的，所以深色要放前面。 */
export const stripMeta = (id: SkinId): string => ((s) => `<meta name="theme-color" media="(prefers-color-scheme:dark)" content="${s.dark}"><meta name="theme-color" content="${s.light}">`)(stripOf(id));
/** 開頭小程式、升級中那一頁共用：把現在的 --strip 寫進網頁的標籤。 */
export const STRIP_SET = `var M=document.querySelector("meta[name=theme-color]"),V=getComputedStyle(document.documentElement).getPropertyValue("--strip").trim();if(M&&V)M.content=V`;
