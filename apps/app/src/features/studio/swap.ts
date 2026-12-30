/** 換掉一筆教材的影片或檔案（純計算，測試看 tests/studio-swap.test.ts）。 */
import type { Probe } from "@shared/studio-api.ts";
import { type LessonDoc, LIMITS, minutesOf } from "@shared/studio.ts";

/**
 * 換掉這一筆的影片或檔案：標題、日期、分享人自己填過的都留著。
 * 影片換影片時，設定好的開始、結束和封面秒數也留著（杜杜龍 2026-12-30：表揚大會的影片失效換新連結，秒數不可以歸零）；
 * 只有新影片比較短、那一秒已經不存在的才拿掉。不知道新影片多長就先照舊，播了對不上再調。
 */
export function swapInto(l: LessonDoc, f: Probe): Partial<LessonDoc> {
  const long = f.media?.seconds ?? 0;
  const film = !!l.media && !!f.media;
  const there = (sec: number | null): number | null => (film && sec !== null && (!long || sec < long) ? sec : null);
  const [start, end] = [there(l.start), there(l.end)];
  const media = f.media?.id ?? null;
  return {
    media, start, end, thumbSec: there(l.thumbSec), minutes: start === null && end === null ? f.minutes : minutesOf({ media, start, end, minutes: f.minutes || l.minutes }, long), files: [...(f.file ? [f.file] : []), ...l.files.filter((x) => !x.main)],
    ...(l.title.trim() ? {} : { title: f.title.slice(0, LIMITS.title) }), ...(l.on ? {} : { on: f.on }), ...(l.people.length ? {} : { people: f.people }),
  };
}
/** 換好以後說一聲：秒數留著沒有、有沒有因為新影片太短被拿掉。沒設過秒數的不用說。 */
export function swapSay(l: LessonDoc, next: Partial<LessonDoc>): string | null {
  if (!next.media || (l.start === null && l.end === null)) return null;
  if (l.start === next.start && l.end === next.end) return "影片換好了，開始和結束的時間照舊";
  return "新影片比較短，原本的時間超出範圍，請再對一次開始和結束";
}
