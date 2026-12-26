/**
 * 整頁不能用兩指放大（杜杜龍 2026-11-18 永久指示；字要大用「字體大小」調）。
 * 安卓看 viewport 和 kit.css 的 touch-action 就會照做；iPhone、iPad 兩個都不理，要攔它的兩指手勢事件。
 * 只攔瀏覽器自己的放大：照片、檔案的兩指放大是自己算的，照常。
 * 不攔 touchstart／touchmove：整頁攔的話，手機每次捲動都要先等程式回答，會變頓。
 */
export function noPageZoom(): void {
  const stop = (e: Event) => e.preventDefault();
  for (const k of ["gesturestart", "gesturechange", "gestureend"]) window.addEventListener(k, stop, { passive: false, capture: true });
  // 電腦的觸控板兩指放大＝按著 Ctrl 的滾輪。手機沒有滾輪，不用裝。
  if (matchMedia("(pointer: fine)").matches) window.addEventListener("wheel", (e) => e.ctrlKey && e.preventDefault(), { passive: false });
}
