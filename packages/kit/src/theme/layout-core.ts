/** 版面分級（純計算，測試看 tests/layout.test.ts）。元件和畫面一律用 useLayout()，不寫死欄數。 */

export const MEDIUM_MIN = 600;
export const EXPANDED_MIN = 900;
/** 電腦版左右都有欄位時需要的最小寬度。 */
export const ASIDE_MIN = 1240;

export type Size = "compact" | "medium" | "expanded";
export type Layout = {
  width: number;
  height: number;
  /** compact＝手機；medium＝平板直式；expanded＝平板橫式、電腦。 */
  size: Size;
  /** 平板或電腦。 */
  large: boolean;
  landscape: boolean;
  /** 不是觸控的電腦（用滑鼠）。 */
  desk: boolean;
  /** 內容左右留白。 */
  gutter: number;
  /** 文章、表單類頁面最寬。 */
  readMax: number;
  /** 圖片、卡片類頁面最寬。 */
  wideMax: number;
  /** 上拉面板最寬；手機是滿版（undefined）。 */
  sheetMax: number | undefined;
  /** 課程資訊卡一列幾張。 */
  cardCols: number;
  /** 左右分兩邊（課程頁：左影片、右章節）。 */
  split: boolean;
  /** 分頁列放左邊（電腦、平板橫式）。 */
  side: boolean;
  /** 右邊還放得下一欄。 */
  aside: boolean;
};

export function layoutOf(width: number, height: number, landscape: boolean = width > height, desk = false): Layout {
  const size: Size = width < MEDIUM_MIN ? "compact" : width < EXPANDED_MIN ? "medium" : "expanded";
  const large = size !== "compact";
  // 手機橫放也會超過 600 寬，但很矮；側欄只給真的夠高的畫面。
  const side = size === "expanded" && height >= 520;
  return {
    width,
    height,
    size,
    large,
    landscape,
    desk,
    gutter: size === "compact" ? 16 : size === "medium" ? 24 : 32,
    readMax: size === "compact" ? 720 : size === "medium" ? 760 : 880,
    wideMax: size === "compact" ? 720 : size === "medium" ? 960 : 1280,
    sheetMax: large ? 680 : undefined,
    cardCols: size === "compact" ? 1 : size === "medium" ? 2 : width >= 1180 ? 3 : 2,
    split: size === "expanded" && landscape,
    side,
    aside: side && width >= ASIDE_MIN,
  };
}

/** 16:9 小卡一列幾張（傳容器寬度，不是螢幕寬度）。 */
export const tileColumns = (boxW: number): number => (boxW >= 1180 ? 5 : boxW >= 860 ? 4 : boxW >= 520 ? 3 : 2);
/** 直式小卡（海報、食譜、人物照）一列幾張。 */
export const portraitColumns = (boxW: number): number => (boxW >= 1180 ? 6 : boxW >= 860 ? 5 : boxW >= 520 ? 4 : 3);
/** 每格至少 min 寬時放得下幾欄。 */
export const columnsFor = (boxW: number, min: number, gap: number, max = 12): number => Math.max(1, Math.min(max, Math.floor((boxW + gap) / (min + gap))));/** 分成一排一排，每一排都填滿：一排最多 cols 張，多的放前面，差距最多一張（7 張、一排 5 張＝4＋3）。 */
export function fillRows<T>(items: readonly T[], cols: number): T[][] {
  const rows = Math.ceil(items.length / Math.max(1, cols));
  const from = (i: number) => i * Math.floor(items.length / rows) + Math.min(i, items.length % rows);
  return Array.from({ length: rows }, (_, i) => items.slice(from(i), from(i + 1)));
}
