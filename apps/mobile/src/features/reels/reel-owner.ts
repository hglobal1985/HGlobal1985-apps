import { useLayoutEffect, useState, useSyncExternalStore } from "react";

/**
 * 短影音同一時間只有一份在動（杜杜龍 2026-12-23，規則見 docs/rules/reels-home.md「只有一份」）。
 * 前往短影音一律用 openTab（lib/open-tab.ts），平常本來就只有一份；分享連結轉址之類的少數情況還是可能出現第二份，
 * 這裡保證只有「最後一次停在畫面上的那一份」會開播放器、抓推薦、記停留，其他的一律只剩黑底，不會在看不到的地方搶播放器。
 */
let owner = 0;
let seq = 0;
const subs = new Set<() => void>();
const watch = (f: () => void) => (subs.add(f), () => void subs.delete(f));

export function useReelOwner(focused: boolean): boolean {
  const [id] = useState(() => ++seq);
  useLayoutEffect(() => {
    if (!focused || owner === id) return;
    owner = id;
    subs.forEach((f) => f());
  }, [focused, id]);
  return useSyncExternalStore(watch, () => owner === id, () => true) || (owner === 0 && focused);
}
