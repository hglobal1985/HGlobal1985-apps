/**
 * 主題：畫面要的顏色、字級、尺寸全部從 useTheme() 拿。
 *   const { c, fs, sz } = useTheme();   // c.accent、fs(17)＝放大後的字級、sz(24)＝放大後的圖示或高度
 * 放大倍數（平板、簡單畫面、跟著手機字體）都已經算在裡面，畫面不用自己乘。
 */
import { createContext, useContext, useMemo, type ComponentType, type ReactNode } from "react";
import { useColorScheme } from "react-native";
import { usePrefs } from "../store/prefs.ts";
import { systemFont, useTablet } from "./device";
import { fitOf, isBig, scaled, type Fit } from "./fit.ts";
import { adminDark, adminLight, type ChatPaint, dark, light, radius, tints, type Colors, type Shadow, type Tint } from "./tokens.ts";

/** 佈景的小裝飾：只加圖，不佔位置、按不到，內容和按鈕照原本的地方放。用的時候一律包在 ui/trim.tsx 的 `<Trim>` 裡，畫壞了就不畫。 */
export type Trims = {
  /** 提示畫面（還沒有東西、請先登入、升級中）的圓圈上面加的；size＝圓圈多大。 */
  spot: ComponentType<{ size: number }>;
  /** 沒有封面的文字封面：在底色上面、課名下面。 */
  cover: ComponentType;
  /** 成就、排行榜、邀請頁最上面的背景。 */
  crown: ComponentType;
  /** 聊天室的顏色和背景。 */
  chat: { light: ChatPaint; dark: ChatPaint; back: ComponentType };
};
/** 一種長相：顏色以外的「形狀」。佈景（skin）和管理中心各給一份。 */
export type Look = {
  key: string;
  light?: Partial<Colors>;
  dark?: Partial<Colors>;
  /** 卡片：圓角、要不要一像素的框、陰影。 */
  card: { radius: number; line: boolean; shadow: Shadow };
  /** 按鈕：圓角、高度。 */
  button: { radius: number; height: number };
  /** 輸入框：圓角、框線（box）或灰底（fill）。 */
  field: { radius: number; kind: "box" | "fill" };
  /** 上拉面板的圓角。 */
  sheet: number;
  /** 平常沒有；過節的佈景才有。 */
  trim?: Trims;
};
export const SITE_LOOK: Look = {
  key: "site",
  card: { radius: radius.lg, line: true, shadow: "none" },
  button: { radius: radius.md, height: 48 },
  field: { radius: radius.md, kind: "box" },
  sheet: 24,
};
export const ADMIN_LOOK: Look = {
  key: "admin",
  light: adminLight,
  dark: adminDark,
  card: { radius: 22, line: false, shadow: "card" },
  button: { radius: 17, height: 52 },
  field: { radius: 16, kind: "fill" },
  sheet: 28,
};

export type Theme = {
  dark: boolean;
  c: Colors;
  look: Look;
  /** 有沒有開「簡單畫面」。 */
  simple: boolean;
  /** 字放得很大（比這種裝置平常的大四成以上）：一列可以多幾行，不要出現「…」。 */
  big: boolean;
  /** 會員開了「文字加粗」。 */
  heavy: boolean;
  fit: Fit;
  /** 字級（放大後）。 */
  fs: (n: number) => number;
  /** 圖示、按鈕、列的高度（放大後）。 */
  sz: (n: number) => number;
  /** 間距（放大後）。 */
  sp: (n: number) => number;
  /** 分區顏色：green、red、blue、purple、orange、teal、gray。 */
  tint: (name: Tint) => string;
};

function make(isDark: boolean, look: Look, simple: boolean, big: boolean, heavy: boolean, fit: Fit): Theme {
  return {
    dark: isDark,
    c: isDark ? { ...dark, ...look.dark } : { ...light, ...look.light },
    look,
    simple,
    big,
    heavy,
    fit,
    fs: (n) => scaled(n, fit.text),
    sz: (n) => scaled(n, fit.ui),
    sp: (n) => scaled(n, fit.space),
    tint: (name) => tints[name][isDark ? 1 : 0],
  };
}
const Ctx = createContext<Theme>(make(false, SITE_LOOK, false, false, false, { text: 1, ui: 1, space: 1 }));

/** 最外層放一個；裡面某一區要換長相時再包一層 `<ThemeProvider look={ADMIN_LOOK}>`。 */
export function ThemeProvider({ look = SITE_LOOK, mode, children }: { look?: Look; /** 固定淺色或深色（影片頁固定深色）；不給就照會員的設定。 */ mode?: "light" | "dark"; children: ReactNode }) {
  const prefs = usePrefs();
  const phone = useColorScheme();
  const tablet = useTablet();
  const want = mode ?? prefs.mode;
  const isDark = want === "auto" ? phone === "dark" : want === "dark";
  const value = useMemo(() => {
    const fit = fitOf({ tablet, simple: prefs.simple, size: prefs.size, follow: prefs.follow, system: prefs.follow ? systemFont() : 1 });
    return make(isDark, look, prefs.simple, isBig(fit, tablet), prefs.bold, fit);
  }, [isDark, look, tablet, prefs.simple, prefs.size, prefs.follow, prefs.bold]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
export const useTheme = (): Theme => useContext(Ctx);
