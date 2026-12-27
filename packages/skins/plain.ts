/**
 * 每一款佈景用在「不能放程式的地方」的樣子：Email、LINE 卡片的顏色，和一定要用圖檔的那幾張（桌面圖示、分享預覽圖、LINE 選單底圖）。
 * 圖檔放在 apps/app/public/skins/<哪一款>/，用 tools/art/<哪一款>.mjs 產生；新的一款少了哪一張，apps/learn/tests/skins.test.ts 會說。
 */
import type { SkinId } from "../shared/src/festival.ts";

export type PlainLook = {
  /** 按鈕、標題底色、連結。 */
  main: string;
  /** 主要的字、線、信的底色。 */
  ink: string;
  line: string;
  back: string;
  /** 信最上面那張橫圖。 */
  top?: string;
};
export const PLAIN: Record<SkinId, PlainLook> = {
  classic: { main: "#0C603C", ink: "#123B2A", line: "#CFE0D6", back: "#F8F6EF" },
  xmas: { main: "#A31D28", ink: "#17324A", line: "#D3E0EA", back: "#EAF2F8", top: "mail-top.jpg" },
};
/** 圖檔和現在的版本：LINE、手機會記住舊圖很久，換了圖就把數字加 1。 */
const FILES = { "icon-192.png": 2, "icon-512.png": 2, "icon-maskable-512.png": 2, "apple-touch-icon.png": 2, "favicon-32.png": 2, "share-card.jpg": 1, "line-menu.png": 1, "line-menu-bound.png": 1 } as const;
export type SkinFile = keyof typeof FILES;
export const SKIN_FILES = Object.keys(FILES) as SkinFile[];
export const skinFile = (skin: SkinId, name: SkinFile): string => (skin === "classic" ? `/${name}?v=${FILES[name]}` : `/skins/${skin}/${name}?v=1`);
