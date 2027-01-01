/** 清單上的動作：拿掉、複製、搬移、排序。都先在畫面上生效，下面五秒內可以按「復原」；按「發布」網站才會變。 */
import { flashText, undoBar } from "@kit/ui";
import { FULL_BLOCK } from "@shared/full.ts";
import { apply, diff, FULL, groupsOf, type StudioDoc } from "@shared/studio.ts";
import type { Desk } from "./desk.ts";
import { blockIds, copyLesson, dropBlock, dropLessons, moveTo, sortBlocks, shownIn, sortByDate, step } from "./order.ts";

/** 做一件事，並給一個「復原」：就算後來又改了別的，也只會把這一件倒回去。 */
export function act(desk: Desk, label: string, make: (d: StudioDoc) => StudioDoc): void {
  const before = desk.doc;
  desk.set(make);
  const after = desk.doc;
  if (after !== before) undoBar(label, () => desk.set((d) => apply(d, diff(after, before))));
}
const nameOf = (d: StudioDoc, id: string): string => `「${d.lessons[id]?.title.trim() || "沒有標題的教材"}」`;
export const blockName = (d: StudioDoc, id: string): string => (id === FULL ? FULL_BLOCK : id ? d.blocks[id]?.title.trim() || "沒有名稱的區塊" : "沒有分區塊的教材");

export function removeLessons(desk: Desk, ids: readonly string[]): void {
  if (!ids.length) return;
  const open = desk.open.get();
  if (open?.on === "lesson" && ids.includes(open.id)) desk.open.set(null);
  act(desk, ids.length > 1 ? `拿掉了 ${ids.length} 筆` : `拿掉了${nameOf(desk.doc, ids[0]!)}`, (d) => dropLessons(d, ids));
}
/** 影片放到「附件」、或放回列表（杜杜龍 2027-01-01）；沒有影片的本來就在附件，不用動。回有幾支。 */
export function toFiles(desk: Desk, ids: readonly string[], asFile: boolean): void {
  const list = ids.filter((id) => desk.doc.lessons[id]?.media && desk.doc.lessons[id].asFile !== asFile);
  if (!list.length) return flashText(asFile ? "選的都已經在「附件」了" : "選的都已經在列表了", "plain");
  const many = list.length > 1 ? `${list.length} 支影片` : nameOf(desk.doc, list[0]!);
  act(desk, asFile ? `${many}只放在「附件」` : `${many}放回列表`, (d) => ({ ...d, lessons: { ...d.lessons, ...Object.fromEntries(list.map((id) => [id, { ...d.lessons[id]!, asFile }])) } }));
}
export function duplicate(desk: Desk, id: string): void {
  const made = copyLesson(desk.doc, id);
  if (made) act(desk, `複製了${nameOf(desk.doc, id)}`, () => made.doc);
}
export function moveLessons(desk: Desk, ids: readonly string[], block: string): void {
  act(desk, `${ids.length > 1 ? `${ids.length} 筆` : nameOf(desk.doc, ids[0]!)}移到「${blockName(desk.doc, block)}」`, (d) => ({ ...d, order: moveTo(d, ids, block) }));
}
export function stepLesson(desk: Desk, id: string, by: -1 | 1): void {
  const order = step(desk.doc, id, by, shownIn(desk.doc, desk.look.get()));
  if (order) desk.sort(order);
  else flashText(by < 0 ? "已經在最上面了" : "已經在最下面了", "plain");
}
export function stepBlock(desk: Desk, id: string, by: -1 | 1): void {
  const ids = blockIds(desk.doc.order);
  const at = ids.indexOf(id);
  if (at < 0 || !ids[at + by]) return flashText(by < 0 ? "已經在最上面了" : "已經在最下面了", "plain");
  [ids[at], ids[at + by]] = [ids[at + by]!, ids[at]!];
  desk.sort(sortBlocks(desk.doc, ids));
}
/** 刪區塊；to＝裡面的教材先移去哪裡，null＝一起刪。 */
export function removeBlock(desk: Desk, id: string, to: string | null): void {
  const n = groupsOf(desk.doc.order).find((g) => g.block === id)?.lessons.length ?? 0;
  desk.open.set(null);
  act(desk, `拿掉了區塊「${blockName(desk.doc, id)}」${n && to === null ? `和裡面的 ${n} 筆` : ""}`, (d) => dropBlock(d, id, to));
}
export const orderByDate = (desk: Desk, how: "new" | "old"): void => act(desk, how === "new" ? "照日期排好了，新的在上面" : "照日期排好了，舊的在上面", (d) => ({ ...d, order: sortByDate(d, how) }));
