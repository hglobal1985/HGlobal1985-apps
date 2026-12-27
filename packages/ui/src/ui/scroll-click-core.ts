/**
 * 「剛捲動完的點擊要不要忽略」的判斷（純函式，測試在 apps/homework-app/tests/scroll-click.test.ts；裝在畫面上的是 scroll-click-guard.ts）。
 */
export const GUARD_MS = 350;

/**
 * 這個捲動事件是不是「輸入框裡的文字自己在捲」：文字比框長時，打字會往右捲、失去焦點會捲回開頭，瀏覽器都會發出 scroll。
 * 頁面其實沒有動，不可以當成「剛捲動完」，否則打完字按「匯入／儲存」第一下會被吃掉（杜杜龍 2026-12-22）。
 */
export function isFieldScroll(target: unknown): boolean {
  const tag = (target as { tagName?: unknown } | null)?.tagName;
  return tag === "INPUT" || tag === "TEXTAREA";
}

/** 記住頁面最後一次捲動的時間；`blocks(now)`＝這一下點擊離捲動太近，要忽略。 */
export function createScrollGuard() {
  let last = Number.NEGATIVE_INFINITY;
  return {
    scrolled(target: unknown, now: number) {
      if (!isFieldScroll(target)) last = now;
    },
    blocks: (now: number) => now - last < GUARD_MS,
  };
}
