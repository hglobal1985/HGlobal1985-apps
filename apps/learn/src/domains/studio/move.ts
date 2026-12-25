/** 把教材搬到（或複製到）別張卡：兩張卡一起存，要嘛都成功、要嘛都沒改；讚、留言、看到哪裡跟著教材走。 */
import { FULL, type LessonDoc, type StudioDoc, groupsOf, orderOf, studioId } from "../../shared.ts";
import type { Ctx } from "../../kernel/ctx.ts";
import { fail } from "../../kernel/http.ts";
import type { UndoInfo } from "../../kernel/undo.ts";
import { type Change, publish } from "./publish.ts";
import { canOf } from "./rules.ts";
import { openCourse } from "./view.ts";

export type Move = { ids: string[]; from: string; to: { course: string; block: string }; copy: boolean };
/** 放在那個區塊的最後面（block 空白＝最前面沒有區塊的那一段）。 */
function add(doc: StudioDoc, list: readonly LessonDoc[], block: string): StudioDoc {
  const groups = groupsOf(doc.order);
  const at = groups.find((g) => g.block === block) ?? fail(404, "not_found", "找不到要放的區塊，可能剛被刪掉，請重新選");
  if (doc.blocks[block]?.link) return fail(400, "linked", "這個區塊的內容來自別張卡，請改放別的區塊");
  at.lessons.push(...list.map((l) => l.id));
  return { ...doc, lessons: { ...doc.lessons, ...Object.fromEntries(list.map((l) => [l.id, l])) }, order: orderOf(groups) };
}
const without = (doc: StudioDoc, ids: ReadonlySet<string>): StudioDoc => ({ ...doc, lessons: Object.fromEntries(Object.entries(doc.lessons).filter(([k]) => !ids.has(k))), order: doc.order.filter((x) => !ids.has(x)) });

export async function moveLessons(c: Ctx, x: Move): Promise<{ moved: number; undo: UndoInfo | null }> {
  if (x.from === x.to.course) return fail(400, "bad_input", "同一張卡裡直接拖曳就好");
  const block = x.to.block === FULL ? "" : x.to.block;
  const { d, cur } = await openCourse(c, x.from);
  if (!canOf(d, x.from).materials) return fail(403, "forbidden", "你不能搬這張卡的教材");
  const want = new Set(x.ids);
  const groups = groupsOf(cur.doc.order);
  if (groups.some((g) => g.block === FULL && g.lessons.some((id) => want.has(id)))) return fail(400, "full", "完整版影片只屬於這張卡，不能搬到別張");
  const list = groups.flatMap((g) => g.lessons).filter((id) => want.has(id)).map((id) => cur.doc.lessons[id]!);
  if (!list.length) return fail(404, "not_found", "找不到要搬的教材，可能剛被刪掉");
  // 主講的標記是「這一張卡」的，搬過去就不算；複製出來的是新的一筆，讚和留言因為是同一支影片，照樣共用。
  const put = list.map((l): LessonDoc => {
    if (!x.copy) return { ...l, isLead: false };
    const { sys: _, ...rest } = l;
    return { ...rest, id: studioId("l"), isLead: false, files: l.files.map((f) => ({ ...f, id: studioId("f") })) };
  });
  const from = cur.doc.course.title;
  const changes: Change[] = [{ id: x.to.course, as: "server", quiet: true, note: x.copy ? `從「${from}」複製` : `搬自「${from}」`, make: (to) => ({ doc: add(to!.doc, put, block) }) }];
  // 先從原本的卡拿掉，再放進新的卡（同一筆教材不能同時在兩張）。
  if (!x.copy) changes.unshift({ id: x.from, as: "server", quiet: true, note: "搬到別張卡", make: (now) => ({ doc: without(now!.doc, want) }) });
  const { undo } = await publish(c, changes, x.copy ? `已複製 ${put.length} 筆` : `已搬移 ${put.length} 筆`);
  return { moved: put.length, undo };
}
