/**
 * 伺服器先畫的網頁（短影音舞台、其他頁的外框、先畫的首頁和課程頁）用的顏色：寫在 <html> 上的一組變數，每一款佈景一組，名字一樣。
 * 樣式（apps/app/stage/view）只寫 var(--ac) 這種名字，不寫色碼：換佈景就是換這一組，不會漏掉哪一顆按鈕。
 * 值和 App 裡 useTheme() 的 c 是同一份（tokens.ts、colors.ts），App 接手時不會跳色。
 */
import { type Colors, dark, light } from "../kit/src/theme/tokens.ts";
import type { SkinId } from "../shared/src/festival.ts";
import { COLORS, type SkinColors } from "./colors.ts";
import { blend } from "./palette.ts";
import { PLAIN } from "./plain.ts";

/** 變數的名字 → useTheme() 的 c 裡叫什麼。 */
const NAMES = {
  "--g": "navBar", "--pl": "navPill", "--pt": "navPillText",
  "--bg": "background", "--sf": "surface", "--sm": "surfaceMuted", "--ln": "border", "--tk": "track",
  "--ink": "text", "--mu": "textMuted",
  /** 主色：填滿的、字和圖示、淡底、分區標題。 */
  "--bt": "accent", "--ac": "accentText", "--as": "accentSoft", "--hx": "heading",
  "--ok": "success", "--dn": "danger", "--rd": "dangerFill", "--go": "gold", "--gt": "goldText",
  /** 沒有圖的文字封面：底、字。 */
  "--ca": "cover", "--cb": "coverInk",
} as const satisfies Record<`--${string}`, keyof Colors>;
const list = (c: Colors): string => Object.entries(NAMES).map(([k, name]) => `${k}:${c[name]}`).join(";");
/** 選到的分頁右上角那個「回去」的箭頭：圖檔裡不能用變數，所以整張圖放進變數。 */
const backArrow = (ink: string): string => `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 512 512'%3E%3Cpath fill='%23${ink.slice(1)}' d='M448 440a16 16 0 01-12.61-6.15c-22.86-29.27-44.07-51.86-73.32-67C335 352.88 301 345.59 256 344.23V424a16 16 0 01-27 11.57l-176-168a16 16 0 010-23.14l176-168A16 16 0 01256 88v80.36c74.14 3.41 129.38 30.91 164.35 81.87C449.32 292.44 464 350.9 464 424a16 16 0 01-16 16z'/%3E%3C/svg%3E")`;

/** 深淺都一樣的：--m 主色（疊在影片、照片、白底小圓上面），--vi 影片上的亮主色，--bk 白底小圓裡的箭頭、--bp 金黃膠囊上的箭頭。淺色的灰色骨架（--kb）比灰底再深一點，太陽下才看得到。 */
const paint = (me: string, l: Colors, d: Colors, main: string): string =>
  `${me}{${list(l)};--kb:${blend(l.surfaceMuted, l.border, 0.36)};--m:${main};--vi:${d.accentText};--bk:${backArrow(main)};--bp:${backArrow(l.navPillText)}}${me}.d{${list(d)};--kb:${d.surfaceMuted}}`;
/** 一款佈景的那一組；沒有登記的一款（測試用的怪顏色）自己帶顏色進來。 */
export const skinVars = (id: string, x: Pick<SkinColors, "light" | "dark" | "plain">): string => paint(`html[data-skin=${id}]`, x.light, x.dark, x.plain.main);
export const varsCss = (id: SkinId): string => (id === "classic" ? paint("html", light, dark, PLAIN.classic.main) : skinVars(id, COLORS[id]));
