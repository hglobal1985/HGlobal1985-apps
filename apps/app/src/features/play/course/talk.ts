/** 課程頁的留言：現在這一筆教材在影片的第幾秒、按留言的時間點跳過去、數字跟著變。 */
import type { CourseCard } from "@shared/content.ts";
import type { CommentRow } from "@shared/watch/comments.ts";
import type { PageLesson } from "@shared/watch/course.ts";
import { errorText } from "@kit/data";
import { loginSay } from "@kit/session";
import { flashText } from "@kit/ui";
import type { TalkAt } from "@/features/social/talk/use-talk.ts";
import { clock, player, playing } from "../player/store.ts";
import { paint } from "./head.tsx";

/** 這一筆正在播（或暫停在半路）時，現在是第幾秒。 */
export function secondNow(lesson: string): { raw: number; shown: number } | null {
  const { track, on, moved } = playing.get();
  if (!on || !moved || track?.key !== `lesson:${lesson}`) return null;
  const raw = clock.get().time;
  return { raw, shown: raw - track.start };
}
export const seekTo = (course: string | undefined) => (r: CommentRow): void => {
  if (!r.on || !r.sec) return;
  void player.openLesson(r.on.lesson, { on: course, sec: r.sec.raw, say: "跳到留言的時間點" }).catch((e: unknown) => flashText(errorText(e), "bad"));
};
/** 送出以後，課程頁上的留言數直接改成伺服器數好的。 */
export const paintCount = (course: string) => (n: number, at: TalkAt): void =>
  paint(course, (p) => (at.kind === "course" ? { ...p, comments: n } : { ...p, lessons: p.lessons.map((l) => (l.play === at.id ? { ...l, comments: n } : l)) }));
/** 還不能看的課，留言也看不到：寫怎樣才看得到。 */
export function talkShut({ gate }: CourseCard): string | undefined {
  if (gate.open) return undefined;
  if (gate.why === "login") return loginSay("登入後就看得到大家的留言，也可以留言");
  return gate.why === "enroll" || gate.why === "pending" ? "報名開通後就看得到大家的留言，也可以留言" : gate.text;
}
export const spotFor = (course: { id: string }, l: PageLesson | null): TalkAt & { title?: string } => (l && l.gate.open ? { kind: "play", id: l.play, lesson: l.id, title: l.title } : { kind: "course", id: course.id });
