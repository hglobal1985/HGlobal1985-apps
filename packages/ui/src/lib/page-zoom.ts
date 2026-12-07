/**
 * 電腦瀏覽器整頁放大倍數（杜杜龍 2026-12-07）。整頁用 CSS zoom 放大時，瀏覽器回報的「量到的座標」（getBoundingClientRect、
 * measureInWindow、pageX、clientX）是放大後的實際像素，但版面計算用的是放大前的 CSS 像素；需要拿座標換算位置的地方，
 * 一律除以 pageZoom()。沒放大＝1。由 App 啟動時的 narrow-zoom 設定。
 */
let z = 1;
export const setPageZoom = (v: number) => {
  z = v > 0 ? v : 1;
};
export const pageZoom = () => z;
