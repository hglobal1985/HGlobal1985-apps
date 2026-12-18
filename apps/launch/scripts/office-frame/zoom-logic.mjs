// 寰宇行動大學：文件檢視器「放大縮小」的計算規則（純計算，不碰畫面，所以可以單獨測試：tests/office-zoom.test.ts）。
// 杜杜龍 2026-12-18：①縮到最小不要那麼小——以手機直放「一排看到 3 頁」為最小；②兩指開合太靈敏（輕輕一動就跳 2～3 級）。
// 杜杜龍 2026-12-18（同一天稍晚）：③平板螢幕大，用平板就是想一次看到更多頁，不要跟手機一樣只有 3 頁——平板直放最多一排 5 頁、橫放 6 頁。

/** 縮圖最小寬度（像素）：手機直放（360～440 寬）一排剛好 3 頁；再小「圖片這麼小也沒意義」。 */
export const THUMB_MIN = 130;
/** 平板一排最多幾頁：直放 5 頁、橫放 6 頁（每頁比手機的縮圖大一點，字還認得出來；要調只改這兩個數字）。 */
export const TABLET_COLS = { port: 5, land: 6 };
/**
 * 這個畫面算不算平板、直放還是橫放：""＝不是平板（手機、電腦），"port"＝平板直放，"land"＝平板橫放。
 * 平板＝觸控而且螢幕短邊 ≥600（跟全站 theme/ui-scale.ts 同一個判斷，手機橫放不算）；直放橫放看目前畫面的寬高。
 * d＝{ touch: 是否觸控, sw／sh: 螢幕寬高, vw／vh: 目前畫面寬高 }
 */
export const tabletMode = (d) => (d && d.touch && Math.min(d.sw || 0, d.sh || 0) >= 600 ? (d.vw > d.vh ? "land" : "port") : "");
/**
 * 一排最多幾頁：手機直放 3 頁；螢幕越寬放得越多（同樣大小的縮圖），最多 10 頁。
 * 平板（tab＝"port"／"land"）另外有上限：直放 5 頁、橫放 6 頁；平板畫面很窄時（分割畫面）照寬度算，縮圖不會比手機的還小。
 */
export const maxCols = (vw, tab) => {
  const byWidth = Math.min(10, Math.max(3, Math.round((vw || 0) / THUMB_MIN)));
  return tab ? Math.min(byWidth, TABLET_COLS[tab] || byWidth) : byWidth;
};
/** 簡報能縮到的最小倍數（拉桿最左邊）：對應「一排最多幾頁」，取 5% 的整數倍。手機直放＝30%、平板直放＝20%、平板橫放＝15%。 */
export const minZoom = (vw, tab) => (Math.floor(100 / maxCols(vw, tab) / 5) * 5) / 100;
/** 簡報縮到 100% 以下＝小縮圖牆：一排放幾頁（50%＝2 頁、30%＝3 頁…），不超過這個螢幕的上限。 */
export const colsFor = (zoom, vw, tab) => (zoom >= 0.95 ? 1 : Math.min(maxCols(vw, tab), Math.max(2, Math.round(1 / zoom))));

/** 縮圖牆換一級：兩指距離要拉開／捏合到 1.3 倍才換（跟儲存櫃格子的手感一致）。 */
export const STEP = 1.3;
/** 同一次手勢已經換過一級，再換下一級要 1.5 倍（大動作才會連跳，輕輕一動最多換一級）。 */
export const STEP_NEXT = 1.5;
/** 100% 以上連續縮放：手指距離變化不到 8% 不動（放上兩指時的小抖動不會讓畫面跳）。 */
export const DEAD = 0.08;
export const ZMAX = 4;

/**
 * 兩指開合時每動一下算一次。
 * p＝{ z: 起算時的倍數, live: 連續縮放是否已啟動, stepped: 這次手勢是否已換過級 }
 * r＝目前兩指距離 ÷ 起算時的距離；o＝{ vw: 畫面寬, tab: 平板直放／橫放（tabletMode 的結果，不是平板就不給）, wall: 是不是簡報（有縮圖牆）, zmin: 最小倍數 }
 * 回傳 null＝畫面不動；否則 { z: 新倍數, rebase: 要不要從目前指距重新起算, live, stepped }。
 */
export function pinchStep(p, r, o) {
  if (!(r > 0) || !Number.isFinite(r)) return null;
  const need = p.stepped ? STEP_NEXT : STEP;
  if (o.wall) {
    const n = colsFor(p.z, o.vw, o.tab);
    if (n >= 2) {
      // 縮圖牆：一級一級換，換完從目前指距重新起算
      if (r >= need) return { z: n - 1 <= 1 ? 1 : 1 / (n - 1), rebase: true, live: false, stepped: true };
      if (r <= 1 / need && n < maxCols(o.vw, o.tab)) return { z: 1 / (n + 1), rebase: true, live: false, stepped: true };
      return null;
    }
    if (!p.live) {
      // 停在 100%：要再捏一整級才進縮圖牆
      if (p.z <= 1 && r <= 1 / need) return { z: 1 / 2, rebase: true, live: false, stepped: true };
      // 剛從縮圖牆回到 100% 的同一次手勢：要再拉開一整級才開始放大
      if (r >= (p.stepped ? STEP_NEXT : 1 + DEAD) || (p.z > 1 && r <= 1 - DEAD)) return { z: p.z, rebase: true, live: true, stepped: p.stepped };
      return null;
    }
    const z = p.z * r;
    if (z < 1) return { z: 1, rebase: true, live: false, stepped: p.stepped };
    return { z: Math.min(ZMAX, z), rebase: false, live: true, stepped: p.stepped };
  }
  // Word：沒有縮圖牆，整段連續縮放
  if (!p.live) return Math.abs(r - 1) >= DEAD ? { z: p.z, rebase: true, live: true, stepped: false } : null;
  return { z: Math.min(ZMAX, Math.max(o.zmin, p.z * r)), rebase: false, live: true, stepped: false };
}
