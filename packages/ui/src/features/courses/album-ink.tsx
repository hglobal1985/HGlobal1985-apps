import { createContext, useContext, type ReactNode } from "react";
import { useTheme } from "@/theme/theme";

/**
 * 相簿畫面的配色（杜杜龍 2026-12-09：相簿頁預設不要黑色系，改成與全站一致的配色，手機／電腦切到暗色系時才跟著變暗）。
 * - 包在 `AlbumThemed` 裡（相簿頁 `app/album.tsx`）＝跟著全站主題（`useTheme()` 的淺色／深色色票）。
 * - 沒包（全螢幕看圖裡的「檢視全部」等）＝維持原本的全黑配色，數值和改版前一模一樣。
 * 單張看圖（放大照片的畫面）一律維持黑底，照片看得最清楚，不受這裡影響。
 * 相簿資料夾、搜尋列、類別標題、子資料夾、上傳鈕、面板…凡是「深色款」的顏色一律從這裡拿，不要再寫死色碼。
 */
export type AlbumInk = {
  /** 是否跟著全站主題（false＝全黑相簿）。 */ themed: boolean;
  bg: string;
  /** 資料夾卡片底色。 */ card: string;
  /** 卡片裡的照片格底色（四宮格的底）。 */ tile: string;
  /** 還沒有照片的空格。 */ tile2: string;
  text: string;
  muted: string;
  /** 圓形工具鈕上的圖示顏色。 */ icon: string;
  /** 圓形工具鈕、標籤膠囊的底色。 */ soft: string;
  /** 輸入框底色與框線。 */ field: string;
  fieldBorder: string;
  /** 虛線框（新增資料夾）。 */ dashed: string;
  danger: string;
  /** 相簿管理面板（album-admin 的 Sheet）：面板底、面板裡的區塊、膠囊、次要字、淡字、金色重點。 */
  sheet: string;
  panel: string;
  chip: string;
  muted2: string;
  faint: string;
  gold: string;
  /** 食譜：淡綠字（分類、作者中心）、淡綠底、淡紅底、內文標題、內文。 */
  mint: string;
  mintSoft: string;
  dangerSoft: string;
  heading: string;
  text2: string;
  /** 資料夾名稱、類別標題的字重（杜杜龍 2026-12-09：相簿頁取消粗體；全黑相簿維持原樣）。 */
  nameWeight: "400" | "800";
  headWeight: "500" | "900";
};

const DARK: AlbumInk = { themed: false, bg: "#000", card: "#262629", tile: "#1a1a1c", tile2: "#2e2e31", text: "#fff", muted: "#9a9aa0", icon: "#fff", soft: "rgba(255,255,255,0.18)", field: "#0f0f10", fieldBorder: "#3a3a3f", dashed: "#4a4a50", danger: "#ff8a80", sheet: "#1c1c1f", panel: "#232326", chip: "#2a2a2e", muted2: "#cfcfd4", faint: "#7c7c82", gold: "#ffd54f", mint: "#9fe3b8", mintSoft: "#1f3d2d", dangerSoft: "#3a1c1c", heading: "#F5C842", text2: "#e8e8ea", nameWeight: "800", headWeight: "900" };

const Ctx = createContext(false);

/** 包住相簿頁：裡面的相簿畫面改用全站配色。 */
export function AlbumThemed({ children }: { children?: ReactNode }) {
  return <Ctx.Provider value>{children}</Ctx.Provider>;
}

export function useAlbumInk(): AlbumInk {
  const themed = useContext(Ctx);
  const { c } = useTheme();
  if (!themed) return DARK;
  return { themed: true, bg: c.background, card: c.surface, tile: c.surfaceMuted, tile2: c.border, text: c.text, muted: c.textMuted, icon: c.accentText, soft: c.accentSoft, field: c.surface, fieldBorder: c.border, dashed: c.border, danger: c.danger, sheet: c.background, panel: c.surface, chip: c.surfaceMuted, muted2: c.textMuted, faint: c.textMuted, gold: c.warning, mint: c.accentText, mintSoft: c.accentSoft, dangerSoft: c.dangerSoft, heading: c.accentText, text2: c.text, nameWeight: "400", headWeight: "500" };
}
