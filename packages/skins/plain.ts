/**
 * 每一款佈景用在「不能放程式的地方」的樣子：Email、LINE 卡片的顏色，和一定要用圖檔的那幾張（桌面圖示、分享預覽圖、LINE 選單底圖）。
 * 圖檔放在 apps/app/public/skins/<哪一款>/，用 packages/skins/<哪一款>/art.mjs 產生。
 */
import type { SkinId } from "../shared/src/festival.ts";
import { COLORS, type PlainLook } from "./colors.ts";

export type { PlainLook } from "./colors.ts";
export const PLAIN = {
  classic: { main: "#0C603C", ink: "#123B2A", line: "#CFE0D6", back: "#F8F6EF" },
  ...Object.fromEntries(Object.entries(COLORS).map(([id, x]) => [id, x.plain])),
} as Record<SkinId, PlainLook>;
/** 圖檔和現在的版本：LINE、手機會記住舊圖很久，換了圖就把數字加 1。 */
const FILES = { "icon-192.png": 2, "icon-512.png": 2, "icon-maskable-512.png": 2, "apple-touch-icon.png": 2, "favicon-32.png": 2, "share-card.jpg": 1, "line-menu.png": 1, "line-menu-bound.png": 1 } as const;
export type SkinFile = keyof typeof FILES;
export const SKIN_FILES = Object.keys(FILES) as SkinFile[];
export const skinFile = (skin: SkinId, name: SkinFile): string => (skin === "classic" || !COLORS[skin].files ? `/${name}?v=${FILES[name]}` : `/skins/${skin}/${name}?v=1`);
