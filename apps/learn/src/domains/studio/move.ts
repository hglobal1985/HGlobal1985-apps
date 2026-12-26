/** 把教材搬到（或複製到）別張卡：兩張卡一起存，要嘛都成功、要嘛都沒改；讚、留言、看到哪裡跟著教材走。 */
import { FULL, type LessonDoc, type StudioDoc, groupsOf, orderOf, studioId } from "../../shared.ts";
import type { Ctx } from "../../kernel/ctx.ts";
import { fail, notFound } from "../../kernel/http.ts";
import type { UndoInfo } from "../../kernel/undo.ts";
import { loadCourse } from "./load.ts";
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
export const without = (doc: StudioDoc, ids: ReadonlySet<string>): StudioDoc => ({ ...doc, lessons: Object.fromEntries(Object.entries(doc.lessons).filter(([k]) => !ids.has(k))), order: doc.order.filter((x) => !ids.has(x)) });

/**
 * 從一張或好幾張卡，一起搬（或複製）到同一張卡的某個區塊最後面；所有的卡一起存。
 * 連同目的地那一張，一次最多 PUBLISH_MAX 張卡。能不能動來源的卡由呼叫的人先確認。
 */
export async function gather(c: Ctx, from: readonly { course: string; title: string; ids: readonly string[] }[], to: { course: string; block: string }, copy: boolean): Promise<{ moved: number; undo: UndoInfo | null }> {
  if (!to.course) return fail(400, "bad_input", "請先選要放到哪一張卡");
  const block = to.block === FULL ? "" : to.block;
  // 每一張卡拿出來的教材：存的時候撞到別人會重新讀一次、再算一次，所以照卡片記。
  const took = new Map<string, LessonDoc[]>();
  const take = (doc: StudioDoc, x: (typeof from)[number]) => {
    const want = new Set(x.ids);
    const groups = groupsOf(doc.order);
    if (groups.some((g) => g.block === FULL && g.lessons.some((id) => want.has(id)))) return fail(400, "full", "完整版影片只屬於這張卡，不能搬到別張");
    took.set(x.course, groups.flatMap((g) => g.lessons).filter((id) => want.has(id)).map((id) => doc.lessons[id]!));
    return want;
  };
  // 主講的標記是「這一張卡」的，搬過去就不算；複製出來的是新的一筆，讚和留言因為是同一支影片，照樣共用。
  const placed = (l: LessonDoc): LessonDoc => {
    if (!copy) return { ...l, isLead: false };
    const { sys: _, ...rest } = l;
    return { ...rest, id: studioId("l"), isLead: false, files: l.files.map((f) => ({ ...f, id: studioId("f") })) };
  };
  const changes: Change[] = [];
  // 先從原本的卡拿掉，再放進新的卡（同一筆教材不能同時在兩張）。
  for (const x of from) {
    if (!copy) changes.push({ id: x.course, as: "server", quiet: true, note: "搬到別張卡", make: (now) => ({ doc: without(now!.doc, take(now!.doc, x)) }) });
    else take(((await loadCourse(c, x.course)) ?? notFound("這張卡")).doc, x);
  }
  const first = `「${from[0]?.title ?? ""}」${from.length > 1 ? `等 ${from.length} 張卡` : ""}`;
  changes.push({
    id: to.course, as: "server", quiet: true, note: copy ? `從${first}複製` : `搬自${first}`,
    make: (now) => {
      const list = [...took.values()].flat();
      return list.length ? { doc: add(now!.doc, list.map(placed), block) } : fail(404, "not_found", "找不到要搬的教材，可能剛被刪掉");
    },
  });
  const n = from.reduce((a, x) => a + x.ids.length, 0);
  const { undo } = await publish(c, changes, copy ? `已複製 ${n} 筆` : `已搬移 ${n} 筆`);
  return { moved: [...took.values()].flat().length, undo };
}
export async function moveLessons(c: Ctx, x: Move): Promise<{ moved: number; undo: UndoInfo | null }> {
  if (x.from === x.to.course) return fail(400, "bad_input", "同一張卡裡直接拖曳就好");
  const { d, cur } = await openCourse(c, x.from);
  if (!canOf(d, x.from).materials) return fail(403, "forbidden", "你不能搬這張卡的教材");
  return gather(c, [{ course: x.from, title: cur.doc.course.title, ids: x.ids }], x.to, x.copy);
}
