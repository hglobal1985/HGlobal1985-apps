/** 照片怎麼排：一律最新的在前；同一個地方（一本相簿、最外面）自己拖過順序的，照拖的排（杜杜龍 2026-12-31）。 */
export type Sorting<T> = {
  /** 哪一天（YYYY-MM-DD）。 */
  day: (x: T) => string;
  /** 什麼時候上傳的。 */
  at: (x: T) => string;
  /** 放在哪裡：同一個地方的才一起排。 */
  place: (x: T) => string;
  /** 自己排過的順序；沒排過是 null。 */
  hand: (x: T) => number | null;
};
/** 自己排過的只在他那一本的位置裡換，別本照樣最新的在前；排好以後又傳的放在那一本最前面。 */
export function newestFirst<T>(list: readonly T[], by: Sorting<T>): T[] {
  const all = [...list].sort((a, b) => by.day(b).localeCompare(by.day(a)) || by.at(b).localeCompare(by.at(a)));
  const hand = new Set(all.filter((x) => by.hand(x) !== null).map(by.place));
  const queue = new Map([...hand].map((p) => {
    const mine = all.filter((x) => by.place(x) === p);
    return [p, [...mine.filter((x) => by.hand(x) === null), ...mine.filter((x) => by.hand(x) !== null).sort((a, b) => by.hand(a)! - by.hand(b)!)]] as [string, T[]];
  }));
  return all.map((x) => queue.get(by.place(x))?.shift() ?? x);
}
