/**
 * 一個主色，算出整套顏色（杜杜龍 2026-12-27：按鈕、膠囊、字體、標題、框線都要跟著佈景主題的主色一起換）。
 * 每一款佈景只要填主色（淺色、深色各一），按鈕、連結、標題、框線、淡底、進度條、選中的框、主選單…全部從這裡來；
 * App（look）、舞台和先畫的網頁（vars.ts）、會員中心的登入頁、信件都拿同一份，不會有一半換了、一半沒換。
 *
 * 保證看得清楚：不管主色多淺多深，一般的字對比至少 4.5、圖示和框線至少 3（tests/palette.test.ts 試了很多種顏色）。
 * 想精修的那一款，在 light、dark 裡寫幾個顏色蓋過去就好，其他照算。
 * 不跟著換的：成功、警告、危險、金黃色（進度、選到的分頁）、LINE 綠、三家登入按鈕、分區的固定顏色——看到顏色就知道意思的，換了會誤會。
 */
import { type Colors, dark as BASE_DARK, light as BASE_LIGHT } from "../kit/src/theme/tokens.ts";

/* ───── 純計算 ───── */
const parts = (hex: string): number[] => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
/** 兩個顏色調在一起：t＝0 是 a、1 是 b。 */
export const blend = (a: string, b: string, t: number): string => {
  const [x, y] = [parts(a), parts(b)];
  return `#${x.map((v, i) => Math.round(v + (y[i]! - v) * t).toString(16).padStart(2, "0")).join("")}`.toUpperCase();
};
const lum = (hex: string): number => parts(hex).map((v) => v / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)).reduce((s, v, i) => s + v * [0.2126, 0.7152, 0.0722][i]!, 0);
/** 對比：1（一樣）～21（黑和白）。 */
export const contrast = (a: string, b: string): number => {
  const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m) as [number, number];
  return (x + 0.05) / (y + 0.05);
};
type Hsl = [h: number, s: number, l: number];
const toHsl = (hex: string): Hsl => {
  const [r, g, b] = parts(hex).map((v) => v / 255) as [number, number, number];
  const [hi, lo] = [Math.max(r, g, b), Math.min(r, g, b)];
  const [d, l] = [hi - lo, (hi + lo) / 2];
  const h = !d ? 0 : hi === r ? (g - b) / d : hi === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [(h * 60 + 360) % 360, d ? d / (1 - Math.abs(2 * l - 1)) : 0, l];
};
const fromHsl = ([h, s, l]: Hsl): string =>
  `#${[0, 8, 4].map((n) => { const k = (n + h / 30) % 12; return Math.round(255 * (l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1)))).toString(16).padStart(2, "0"); }).join("")}`.toUpperCase();
/** 一點一點調暗（或調亮），直到在這幾個底色上都看得清楚；本來就夠的不動。同一個色相，不會愈調愈灰。 */
const until = (hex: string, way: 1 | -1, on: readonly string[], min: number): string => {
  const ok = (x: string): boolean => on.every((b) => contrast(x, b) >= min);
  if (ok(hex)) return hex;
  const [h, s, l] = toHsl(hex);
  for (let i = 1; i < 100; i++) {
    const at = l + way * i * 0.01;
    if (at <= 0 || at >= 1) break;
    const x = fromHsl([h, s * (way < 0 ? 0.86 : 1), at]);
    if (ok(x)) return x;
  }
  return way < 0 ? BLACK : WHITE;
};
const BLACK = "#000000", WHITE = "#FFFFFF";
const deep = (hex: string, on: readonly string[], min = 4.5): string => until(hex, -1, on, min);
const pale = (hex: string, on: readonly string[], min = 4.5): string => until(hex, 1, on, min);
/** 主色是不是紅的：是的話，「刪除」這種按鈕不可以也是一塊紅（look.alarm，看 kit 的 ui/button.tsx）。 */
export const reddish = (main: string): boolean => {
  const [[a, s], [b]] = [toHsl(main), toHsl(BASE_LIGHT.dangerFill)];
  return s > 0.15 && Math.min(Math.abs(a - b), 360 - Math.abs(a - b)) < 28;
};

/* ───── 算出一整組 ───── */
type Pair = { light: string; dark: string };
/** 管理中心的底（kit 的 adminLight、adminDark）：主色的字也會放在上面，一起算進來。 */
const DESK = { light: "#F2F4F0", dark: "#101312" };

type Some = Partial<Colors>;
/** 淺色。tone＝底色、框線、字帶一點點的那個顏色；own＝自己寫的（底色先放進去，字才會照真的底色算）。 */
function day(main: string, tone: string | undefined, own: Some = {}): Colors {
  const accent = own.accent ?? deep(main, [WHITE]);
  const hint = deep(tone ?? accent, [WHITE]);
  const { background, surface, surfaceMuted, border } = { background: blend(WHITE, hint, 0.05), surface: WHITE, surfaceMuted: blend(WHITE, hint, 0.09), border: blend(WHITE, hint, 0.18), ...own };
  const accentSoft = own.accentSoft ?? blend(surface, accent, 0.1);
  const cover = own.cover ?? blend(surface, accent, 0.18);
  const paper = [surface, background, surfaceMuted];
  const on = [...paper, accentSoft, DESK.light];
  return {
    ...BASE_LIGHT,
    background, surface, surfaceMuted, border, track: border, accent, accentSoft, cover,
    text: blend("#191B1D", hint, 0.16),
    textMuted: deep(blend("#5F656A", hint, 0.16), on),
    accentText: deep(accent, on),
    heading: deep(blend(accent, WHITE, 0.14), on),
    coverInk: deep(accent, [cover]),
    navBar: deep(accent, [WHITE], 4.8),
    ink: blend("#191B1D", hint, 0.14),
    warning: deep(BASE_LIGHT.warning, paper),
    danger: deep(BASE_LIGHT.danger, on),
    success: deep(BASE_LIGHT.success, paper),
    ...own,
  };
}
/** 深色。按鈕上的白字和按鈕在深底上都要看得清楚：先調亮到看得出一顆按鈕，再調暗到白字清楚。 */
function night(main: string, tone: string | undefined, own: Some = {}): Colors {
  const hint = tone ?? main;
  const { background, surface, surfaceMuted, border } = { background: blend("#101214", hint, 0.05), surface: blend("#1A1D1F", hint, 0.06), surfaceMuted: blend("#23272A", hint, 0.07), border: blend("#32373B", hint, 0.12), ...own };
  const accent = own.accent ?? deep(pale(main, [surface, surfaceMuted], 3.15), [WHITE]);
  const accentSoft = own.accentSoft ?? blend(surface, accent, 0.2);
  const cover = own.cover ?? blend(surface, accent, 0.28);
  const paper = [background, surface, surfaceMuted];
  const on = [...paper, accentSoft, DESK.dark];
  const accentText = pale(main, on);
  return {
    ...BASE_DARK,
    background, surface, surfaceMuted, border, track: border, bar: surface, tabBar: blend(background, surface, 0.6), accent, accentSoft, accentText, heading: accentText, cover,
    text: blend("#EFF0F1", hint, 0.03),
    textMuted: pale(blend("#A7ACB0", hint, 0.08), on),
    coverInk: pale(main, [cover]),
    navBar: deep(blend(accent, BLACK, 0.2), [WHITE], 6.5),
    ink: blend("#EFF0F1", hint, 0.03),
    onInk: blend("#191B1D", hint, 0.14),
    warning: pale(BASE_DARK.warning, paper),
    danger: pale(BASE_DARK.danger, on),
    success: pale(BASE_DARK.success, paper),
    ...own,
  };
}

/** Email、LINE 卡片用的：那兩個地方只能寫死顏色。 */
export type PlainLook = {
  /** 按鈕、標題底色、連結。白字要看得清楚。 */
  main: string;
  /** 主要的字、線、信的底色。 */
  ink: string;
  line: string;
  back: string;
  /** 信最上面那張橫圖。 */
  top?: string;
};
type Scene = {
  /** 整頁換底的地方（登入頁、升級中、訪客推薦頁、短影音的四格、首頁小樹卡）：上到下，上面壓白字，要夠深。 */
  sky: readonly [string, string, string];
  /** 上面那幾頁最下面的山坡：遠、近。 */
  hills: readonly [string, string];
  /** 太陽、月亮、小亮點。 */
  spark: string;
  plain: PlainLook;
  /** 圖檔（桌面圖示、分享預覽圖、LINE 選單底圖、信的橫圖）都放進 apps/app/public/skins/<代號>/ 了。沒有就先用平常的圖。 */
  files?: true;
};
/** 一款佈景要填的：只有主色一定要給，其他不寫就照主色算。 */
export type SkinSeed = Partial<Scene> & {
  main: Pair;
  /** 底色、框線、字帶一點點的顏色；不寫就跟著主色。主色是紅的，可以配藍色的雪地。 */
  tone?: string;
  /** 個別想精修的：蓋過算出來的。 */
  light?: Partial<Colors>;
  dark?: Partial<Colors>;
};
/** 算好的一整套。 */
export type SkinColors = Scene & {
  main: Pair;
  light: Colors;
  dark: Colors;
  /** line＝主色是紅的：危險的按鈕改成白底紅框加警告圖示，才不會和主要按鈕分不出來。 */
  alarm: "fill" | "line";
};

export function dye({ main, tone, light, dark, ...own }: SkinSeed): SkinColors {
  const [l, d] = [day(main.light, tone, light), night(main.dark, tone, dark)];
  return {
    main: { light: l.accent, dark: d.accent },
    light: l,
    dark: d,
    alarm: reddish(main.light) ? "line" : "fill",
    sky: [blend(l.accent, BLACK, 0.62), blend(l.accent, BLACK, 0.3), blend(l.accent, WHITE, 0.3)],
    hills: [blend(l.accent, BLACK, 0.16), blend(l.accent, BLACK, 0.42)],
    spark: BASE_LIGHT.gold,
    plain: { main: l.accent, ink: deep(blend(l.accent, BLACK, 0.3), [WHITE], 7), line: l.border, back: l.background },
    ...own,
  };
}
