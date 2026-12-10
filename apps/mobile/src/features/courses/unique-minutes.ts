import type { Lesson } from "@/api/client";

/**
 * 一組教材的總時間（分鐘）：同一支影片（同一個網址，`mediaKey` 相同）的教材只算一次（杜杜龍 2026-12-10「相同網址的教材，只能被計算一次」）。
 * 同一支影片切成好幾段時，把各段的時間區間合併（重疊的部分不重複算），例如「完整版」已經包含其他片段，就只算完整版的長度。
 * 沒有影片網址的教材照原本的分鐘數加總。區間：開始秒數～結束秒數；沒有結束＝開始＋教材分鐘數。
 */
export function uniqueMinutes(items: Pick<Lesson, "minutes" | "mediaKey" | "start" | "end">[]): number {
  let plain = 0;
  const ranges = new Map<number, [number, number][]>();
  for (const x of items) {
    if (x.mediaKey == null) {
      plain += x.minutes || 0;
      continue;
    }
    const s = x.start ?? 0;
    const e = x.end != null && x.end > s ? x.end : s + (x.minutes || 0) * 60;
    if (e > s) ranges.set(x.mediaKey, [...(ranges.get(x.mediaKey) ?? []), [s, e]]);
  }
  let sec = 0;
  for (const list of ranges.values()) {
    list.sort((a, b) => a[0] - b[0]);
    let [cs, ce] = list[0]!;
    for (const [s, e] of list.slice(1)) {
      if (s <= ce) ce = Math.max(ce, e);
      else {
        sec += ce - cs;
        [cs, ce] = [s, e];
      }
    }
    sec += ce - cs;
  }
  return plain + Math.ceil(sec / 60);
}
