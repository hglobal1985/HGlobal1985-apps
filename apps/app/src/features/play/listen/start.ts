/** 從別的地方開始聽課：播放器右上角、課程頁的選單。 */
import type { PlayInfo } from "@shared/watch/course.ts";
import { go } from "@kit/layers";
import { hearCourse } from "./queue.ts";

/** 關掉螢幕也能繼續聽的：YouTube 的影片要我們存過聲音檔。 */
export const canHear = (i: PlayInfo): boolean => i.source.type !== "yt" || !!i.sound;
/** 清單每一筆寫一句：哪些可以關掉螢幕聽。 */
export const darkSay = (h: { dark: boolean }): string => (h.dark ? "關掉螢幕也能聽" : "要讓螢幕亮著");
/** 從這一筆開始只聽聲音，聽完這門課。 */
export function listenTo(course: string, lesson: string): void {
  void hearCourse(course, lesson);
  go("/listen");
}
