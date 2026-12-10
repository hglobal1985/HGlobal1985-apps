/**
 * 「學習中」依最近一次開啟排序（杜杜龍 2026-12-10：「學習中的教材排序要依照我最近一次開啟他的時間排序」）。
 * 伺服器會記下會員每次打開課程頁的時間（`course_opens`，算進 `lastLearnedAt`）；
 * 這裡另外在手機上記住「這次打開 App 期間」打開過的課，回到「我」頁時順序立刻更新，不必等重新讀取課程清單。
 * 打開課程頁的那一下由封面點閱模組（`useCoverStats`，課程）呼叫 `markCourseOpened`。
 * 「哪些課算學習中」也只在這裡判斷（`inLearning`／`stillLearning`）：「我」頁學習中、首頁繼續學習、至尊模式繼續上課共用，不可各寫一份。
 */
const opened = new Map<string, string>();

export function markCourseOpened(courseId: string) {
  opened.set(courseId, new Date().toISOString());
}

/** 某門課最近一次「打開、播放、看完、開始學習」的時間：伺服器的時間與這次打開的時間取較新的。 */
export function recentAt(c: { id: string; lastLearnedAt: string | null }): string {
  const server = c.lastLearnedAt ?? "";
  const local = opened.get(c.id) ?? "";
  return server > local ? server : local;
}

/** 排序用：最近開啟的排最前面。 */
export function byRecentOpen(a: { id: string; lastLearnedAt: string | null }, b: { id: string; lastLearnedAt: string | null }) {
  return recentAt(b).localeCompare(recentAt(a));
}

type LearnCourse = { isList: boolean; enrollment: string | null; started: boolean; hiddenFromLearning: boolean; completedLessons: number; lessonCount: number };

/**
 * 這門課在不在「學習中」：一般課程＝已開通或播放超過 1%；純教材（`isList`）＝播放過（杜杜龍 2026-12-10，取代 2026-11-16「純教材不列入學習中」）。
 * 被使用者隱藏的不列。
 */
export function inLearning(c: LearnCourse): boolean {
  return (c.isList ? c.started : c.enrollment === "opened" || c.started) && !c.hiddenFromLearning;
}

/** 還沒學完（列在「學習中」而不是「已完成」）：純教材沒有進度與完成，一律算還在學。 */
export function stillLearning(c: LearnCourse): boolean {
  return c.isList || c.completedLessons < c.lessonCount;
}
