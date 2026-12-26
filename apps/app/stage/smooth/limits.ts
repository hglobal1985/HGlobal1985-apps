/** 及格標準（2026-12-27 封存的那一版考三次的成績，再留一點電腦忙的空間）。三輪共 162 次滑動。 */
export const LIMITS = {
  第一支最久: 2600,
  超過半秒: 18,
  "超過1.2秒": 4,
  最久: 3400,
  變靜音: 0,
  從開頭播: 16,
  出錯: 0,
};
export type Score = Record<keyof typeof LIMITS, number> & { 滑幾次?: number };
/** 比標準差的那幾項，寫成一句一句的話；都及格就是空的。 */
export const below = (score: Score): string[] => (Object.keys(LIMITS) as (keyof typeof LIMITS)[]).flatMap((k) => (score[k] <= LIMITS[k] ? [] : [`${k}：${score[k]}，標準是 ${LIMITS[k]} 以內`]));
