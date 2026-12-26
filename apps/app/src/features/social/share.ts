/** 分享：跳出手機的分享選單（電腦是複製）。文字照後台「分享文字」的格式，網址是短網址。 */
import type { CourseCard, LessonRow } from "@shared/content.ts";
import { DEFAULT_SHARE, lessonLine, lessonText, reelText, shareSeries, shareText, type ShareMedia, type ShareTexts } from "@shared/share.ts";
import { type Reel, reelPath } from "@shared/stage.ts";
import { api } from "@kit/data";
import { frontStore } from "@kit/session";
import { fullUrl, shareLink } from "@kit/ui";

const texts = (): ShareTexts => frontStore.get().share ?? DEFAULT_SHARE;
/** 分享選單會自己把網址接在後面，所以文字最後那一行網址先拿掉。 */
async function send(kind: "play" | "course" | "clip", id: string, title: string, path: string, text: string): Promise<void> {
  const url = fullUrl(path);
  const ok = await shareLink({ title, url, text: text.replace(url, "").trimEnd() });
  if (ok) void api("POST", "/shared", { kind, id }).catch(() => undefined);
}

export const shareCourse = (x: CourseCard): Promise<void> => send("course", x.id, x.title, x.path, shareText(texts(), fullUrl(x.path), [shareSeries(x.series?.name), x.title]));

/** 教材的網址：課程網址?3；沒有分享編號的用教材編號。 */
export const lessonPath = (l: Pick<LessonRow, "id" | "no">, course: { path: string }): string => `${course.path}?${l.no ?? `lesson=${encodeURIComponent(l.id)}`}`;
const mediaOf = (l: LessonRow): ShareMedia | null => (l.media ? { kind: l.media === "audio" ? "audio" : "video", seconds: l.seconds } : l.files[0] ? { kind: l.files[0].kind === "link" ? "link" : "file" } : null);
type Of = { title: string; path: string };
/** 分享這一筆的整段文字（最後一行是網址）；傳給聊天的好友也用它。 */
export const lessonWords = (l: LessonRow, course: Of): string => lessonText(texts(), fullUrl(lessonPath(l, course)), lessonLine(course.title, l.title, l.people.filter((p) => p.role === "speaker")), mediaOf(l));
export const shareLesson = (l: LessonRow, course: Of): Promise<void> => send("play", l.play, l.title, lessonPath(l, course), lessonWords(l, course));
/** 短影音：別人打開會看到同一段。sec＝現在看到第幾秒。 */
export function shareReel(r: Reel, name: string, sec: number): Promise<void> {
  // 分享卡上的圖是正在看的那一格：現在就請伺服器去抓，LINE 來拿的時候已經好了。
  if (r.lessonId) void api("POST", "/reels/frame", { id: r.lessonId, at: r.at, sec }).catch(() => undefined);
  const path = reelPath(r);
  return send(r.target.kind, r.target.id, name, path, reelText(texts(), fullUrl(path), { seconds: r.end - r.start, name }));
}
