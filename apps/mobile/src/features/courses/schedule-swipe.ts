/**
 * 課表縮圖「點一下放大／左右滑換月份」的判斷（杜杜龍 2026-12-18 回報：手機上只要點到課表圖就跳到上一個月、沒有放大）。
 *
 * 原因：手機瀏覽器（網頁版）的觸控事件，手指位置放在 `changedTouches`／`touches` 裡，事件本身沒有 `pageX`／`pageY`；
 * 原本直接讀 `pageX` 會讀到空值，算出來的滑動距離不是數字，「是不是滑動」的檢查全部失效，結果每點一下都被當成「往左滑」而換到更早的月份。
 * 這裡把「讀手指位置」和「算不算左右滑」做成不相依畫面的純計算（有測試 tests/schedule-swipe.test.ts），App 版與網頁版都用同一份。
 */
export type TouchPoint = { x: number; y: number };

type RawTouch = { pageX?: unknown; pageY?: unknown };
type RawTouchEvent = RawTouch & { changedTouches?: ArrayLike<RawTouch> | null; touches?: ArrayLike<RawTouch> | null };

const point = (t?: RawTouch | null): TouchPoint | null => (t && typeof t.pageX === "number" && typeof t.pageY === "number" && Number.isFinite(t.pageX) && Number.isFinite(t.pageY) ? { x: t.pageX, y: t.pageY } : null);

/** 讀出手指位置：App 版事件本身就有；網頁版從 changedTouches（手指離開時只有這裡有）或 touches 讀。讀不到回傳 null。 */
export function touchPoint(nativeEvent: unknown): TouchPoint | null {
  const e = (nativeEvent ?? {}) as RawTouchEvent;
  return point(e) ?? point(e.changedTouches?.[0]) ?? point(e.touches?.[0]);
}

/** 橫向至少滑這麼多點才算換月份（上下捲動頁面、手指輕輕點一下都不算）。 */
export const SWIPE_MIN = 40;

/**
 * 這一下算不算左右滑：往右滑回傳 "right"、往左滑回傳 "left"、其他（點一下、上下捲動、讀不到位置）回傳 null。
 * 橫向要超過 SWIPE_MIN，而且明顯比直向多（1.5 倍）才算。**讀不到位置一律當成「不是滑動」**，才不會點一下就換月份。
 */
export function swipeSide(start: TouchPoint | null, end: TouchPoint | null): "left" | "right" | null {
  if (!start || !end) return null;
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  if (!(Math.abs(dx) >= SWIPE_MIN) || !(Math.abs(dx) >= Math.abs(dy) * 1.5)) return null;
  return dx > 0 ? "right" : "left";
}
