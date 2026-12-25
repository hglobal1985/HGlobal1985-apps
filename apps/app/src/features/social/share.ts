/** 分享：跳出手機的分享選單（電腦是複製）。文字照後台「分享文字」的格式，網址是短網址。 */
import type { CourseCard, LessonRow } from "@shared/content.ts";
import { DEFAULT_SHARE, lessonLine, lessonText, shareSeries, shareText, type ShareMedia, type ShareTexts } from "@shared/share.ts";
import { api } from "@kit/data";
import { frontStore } from "@kit/session";
import { shareLink } from "@kit/ui";

const texts = (): ShareTexts => frontStore.get().share ?? DEFAULT_SHARE;
const full = (path: string): string => (typeof location === "undefined" ? path : new URL(path, location.origin).href);
/** 分享選單會自己把網址接在後面，所以文字最後那一行網址先拿掉。 */
async function send(kind: "play" | "course" | "clip", id: string, title: string, path: string, text: string): Promise<void> {
  const url = full(path);
  const ok = await shareLink({ title, url, text: text.replace(url, "").trimEnd() });
  if (ok) void api("POST", "/shared", { kind, id }).catch(() => undefined);
}

export const shareCourse = (x: CourseCard): Promise<void> => send("course", x.id, x.title, x.path, shareText(texts(), full(x.path), [shareSeries(x.series?.name), x.title]));

/** 教材的網址：課程網址?3；沒有分享編號的用教材編號。 */
export const lessonPath = (l: Pick<LessonRow, "id" | "no">, course: { path: string }): string => `${course.path}?${l.no ?? `lesson=${encodeURIComponent(l.id)}`}`;
const mediaOf = (l: LessonRow): ShareMedia | null => (l.media ? { kind: l.media === "audio" ? "audio" : "video", seconds: l.seconds } : l.files[0] ? { kind: l.files[0].kind === "link" ? "link" : "file" } : null);
export function shareLesson(l: LessonRow, course: { title: string; path: string }): Promise<void> {
  const path = lessonPath(l, course);
  return send("play", l.play, l.title, path, lessonText(texts(), full(path), lessonLine(course.title, l.title, l.people.filter((p) => p.role === "speaker")), mediaOf(l)));
}
