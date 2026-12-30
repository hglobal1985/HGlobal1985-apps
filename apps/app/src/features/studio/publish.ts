/** 發布：檢查 → 送出 → 換成網站上最新的 → 五秒內可以復原。撞到別人的修改會停下來問要用誰的。 */
import { lessonDay } from "./lesson-day.ts";
import { api, errorText, refresh, RequestError } from "@kit/data";
import { feel } from "@kit/feel";
import { leavePage } from "@kit/layers";
import { flashText, undoBar } from "@kit/ui";
import type { Published } from "@shared/studio-api.ts";
import { blankDoc, checkDoc, type Clash, diff, merge, type Problem, readPath, type StudioCourse } from "@shared/studio.ts";
import type { Desk } from "./desk.ts";
import { startSyncs, stopSyncs } from "./imports/start.ts";

/** 內容換了，這些頁面的資料都要重抓。 */
export const stale = (id?: string): void => void refresh("/courses", "/find", "/series", "/brands", "/home", "/depot", "/studio/options", "/studio/urls", ...(id ? [`/studio/courses/${id}/versions`] : []));

/** 帶他到填錯的那一格。 */
export function goTo(desk: Desk, path: string): void {
  const p = readPath(path);
  if (!p || p.on === "order") return;
  desk.open.set(p.on === "course" ? { on: "course", tab: courseTab(p.field) } : p.on === "lesson" ? { on: "lesson", id: p.id, tab: lessonTab(p.field) } : { on: "block", id: p.id });
}
/** 課程的哪一格在哪一個分頁（跟 course-form 的分頁一致）。 */
export function courseTab(field: string): string {
  if (/^(starts|ends|location|noLocation|online)$/.test(field)) return "time";
  if (/^(scope|minRank|presidentOk|inviteOnly|download|downloadEnrolled)$/.test(field)) return "who";
  if (/^(price|priceTba|early|diamondFree|payNote|enrollOn|codeOn|inviteCode)$/.test(field)) return "enroll";
  if (/^(cover|rect|viewY|edm|chapterCovers|blockPhotos|showDates|tint|listType)$/.test(field)) return "look";
  return /^(hosts|guidance|url|seriesHidden|sheetStrip|status|inDepot|ownFiles)$/.test(field) ? "more" : "base";
}
/** 教材的哪一格在哪一個分頁（跟 lesson-form 的分頁一致）。 */
export function lessonTab(field: string): string {
  if (/^(files|media)$/.test(field)) return "files";
  if (field === "people") return "people";
  return /^(isLead|isTopic|isSummary|short|fullMark|openNew)$/.test(field) ? "more" : "base";
}
export function tellProblems(desk: Desk, list: Problem[]): void {
  const first = list[0];
  desk.problems.set(list);
  if (!first) return;
  feel("error");
  flashText(list.length > 1 ? `${first.text}（還有 ${list.length - 1} 個地方要改）` : first.text, "bad");
  goTo(desk, first.path);
}

/** 回 true＝發布好了；false＝還留在原地（少填、撞到別人、網路斷），原因已經告訴他。 */
export async function publish(desk: Desk, how: { quiet?: boolean; onMade?: (course: StudioCourse) => void } = {}): Promise<boolean> {
  if (desk.busy.get()) return false;
  // 影片都是同一天、課程沒有選日期：發布時就用那一天（杜杜龍 2026-12-27）。課程有日期不會再變成要報名。
  const day = lessonDay(desk.steps.get().doc);
  if (day.length === 10 && desk.course.get().can.course && !desk.steps.get().base.course.starts) desk.field("starts", day);
  const { base, doc } = desk.steps.get();
  // 新的一張卡：從空白開始算，系列、範本帶進來的也要一起送。
  const edits = diff(desk.fresh ? blankDoc() : base, doc);
  if (!Object.keys(edits).length) return true;
  const bad = checkDoc(doc);
  if (bad.length) return tellProblems(desk, bad), false;
  desk.busy.set(true);
  try {
    const r = await api<Published>("POST", desk.fresh ? "/studio/courses" : `/studio/courses/${desk.id}/publish`, { edits, keep: [], ...(desk.fresh ? { id: desk.tag } : {}) });
    desk.problems.set([]);
    desk.clashes.set(null);
    if (desk.fresh) desk.forget();
    const syncs = startSyncs(r.course.id, desk.after, doc);
    desk.after = [];
    desk.take(r.course, doc);
    stale(r.course.id);
    feel("done");
    if (r.undo) undoBar(r.undo, () => (stale(r.course.id), void stopSyncs(syncs), desk.fresh ? leavePage("/find") : desk.reload()));
    else if (!how.quiet) flashText("發布好了");
    if (desk.fresh) how.onMade?.(r.course);
    return true;
  } catch (e) {
    if (e instanceof RequestError && e.code === "clash") desk.clashes.set(e.more.clashes as Clash[]);
    else if (e instanceof RequestError && e.code === "check") tellProblems(desk, e.more.problems as Problem[]);
    else flashText(errorText(e), "bad");
    return false;
  } finally {
    desk.busy.set(false);
  }
}
/** 選好每一個地方要用誰的（mine＝用我的那幾項）：接在網站上最新的上面，再發布一次。 */
export async function settleClash(desk: Desk, mine: ReadonlySet<string>): Promise<boolean> {
  const edits = desk.edits();
  try {
    const now = await api<StudioCourse>("GET", `/studio/courses/${desk.id}`);
    desk.settle(now, merge(now.doc, edits, mine).doc);
    desk.clashes.set(null);
  } catch (e) {
    flashText(errorText(e), "bad");
    return false;
  }
  if (!Object.keys(desk.edits()).length) flashText("都用他的，沒有別的要發布了", "plain");
  return publish(desk);
}
