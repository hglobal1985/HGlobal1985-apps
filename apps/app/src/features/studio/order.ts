/**
 * 教材和區塊的順序：拖到哪裡、上移下移、搬到別的區塊、新增、複製、刪除。全部是純函式（測試看 tests/studio-order.test.ts）。
 * 順序只有一份 doc.order：「#區塊」後面跟著它的教材；最前面的沒有區塊；「#full」後面是整堂課的完整版影片（固定在最後，不能拖）。
 */
import { type BlockDoc, blankBlock, FULL, groupsOf, type LessonDoc, type LessonSys, orderOf, type StudioDoc, studioId } from "@shared/studio.ts";
import { lessonTitle, numberFulls } from "@shared/full.ts";
import { inFiles, onlyFiles } from "@shared/watch/steps.ts";

type Marks = Pick<StudioDoc, "order" | "lessons">;
type Shown = ReturnType<typeof groupsOf>;
/** 這一筆前台放在最後面的完整版那一塊：標示了「完整版」，或本來就放在那一塊裡。 */
export const isFull = (d: Marks, id: string): boolean => !!d.lessons[id]?.fullMark || blockOf(d.order, id) === FULL;
/**
 * 畫面上的分組，和前台一模一樣（杜杜龍 2026-12-31：所見即所得）：標示「完整版」的不管放在哪一區、是影片還是檔案，都集中在最後一塊。
 * 它在 doc.order 裡還留在原本那一區（標題「區塊名稱 完整版」要用），只是不列在那裡。
 */
export function shownGroups(d: Marks): Shown {
  const groups = groupsOf(d.order);
  const rest = groups.filter((g) => g.block !== FULL).map((g) => ({ ...g, lessons: g.lessons.filter((id) => !d.lessons[id]?.fullMark) }));
  const full = d.order.filter((id) => !id.startsWith("#") && isFull(d, id));
  return full.length || groups.length > rest.length ? [...rest, { block: FULL, lessons: full }] : rest;
}
/** 編輯畫面的分頁，和課程頁同一組（杜杜龍 2027-01-01）：只放在附件的教材，列表和縮圖不出現。 */
export const LOOKS = { list: "列表", grid: "縮圖", files: "附件" } as const;
export type Look = keyof typeof LOOKS;
/** 這一個分頁列不列這一筆；判斷和課程頁是同一支。 */
export const shownIn = (d: Marks, look: Look) => (id: string): boolean => !!d.lessons[id] && (look === "files" ? inFiles(d.lessons[id]) : !onlyFiles(d.lessons[id]));
/** 一個分頁的分組：每一個區塊都留著（空的也可以放東西進去），all＝那一區原本有幾筆。 */
export const lookGroups = (d: Marks, look: Look): (Shown[number] & { all: number })[] => shownGroups(d).map((g) => ({ ...g, lessons: g.lessons.filter(shownIn(d, look)), all: g.lessons.length })).filter((g) => g.block !== FULL || g.lessons.length || !g.all);
/** 畫面上的分組換回 doc.order：標示完整版的接在自己那一區的最後面。 */
function toOrder(doc: StudioDoc, shown: Shown): string[] {
  const own = new Map(groupsOf(doc.order).map((g) => [g.block, g.lessons.filter((id) => g.block === FULL || doc.lessons[id]?.fullMark)]));
  return orderOf(shown.flatMap((g) => (g.block === FULL ? (own.has(FULL) ? [{ block: FULL, lessons: own.get(FULL)! }] : []) : [{ block: g.block, lessons: [...g.lessons, ...(own.get(g.block) ?? [])] }])));
}

export type Slot = { kind: "lesson" | "block" | "add"; id: string };
/** 畫面上由上到下的每一列（可以放在它前面的位置）。 */
export function slotsOf(doc: StudioDoc): Slot[] {
  const out: Slot[] = [];
  const groups = shownGroups(doc);
  for (const g of groups) {
    if (g.block) out.push({ kind: "block", id: g.block });
    out.push(...g.lessons.map((id): Slot => ({ kind: "lesson", id })));
    if (hasAdd(doc.blocks, g.block, g.lessons.length, groups.length)) out.push({ kind: "add", id: g.block });
  }
  return out;
}
/** 這一區最下面要不要「＋」：連到別張卡的、完整版影片不用；沒有區塊名稱的那一區，只有整張卡都沒有區塊、或裡面有東西時才要。 */
export const hasAdd = (blocks: StudioDoc["blocks"], block: string, lessons: number, groups: number): boolean => (block === "" ? groups === 1 || lessons > 0 : block !== FULL && !blocks[block]?.link);
/** 這一區可不可以放教材。 */
export const canHold = (doc: StudioDoc, block: string): boolean => block === "" || (block !== FULL && !!doc.blocks[block] && !doc.blocks[block].link);
export const blockOf = (order: readonly string[], id: string): string => groupsOf(order).find((g) => g.lessons.includes(id))?.block ?? "";

/** 把一筆放到某一列的前面（before 空白＝最後）。放不下去（連到別張卡的區塊、完整版影片）回 null。 */
export function dropAt(doc: StudioDoc, id: string, before: Slot | null): string[] | null {
  if (isFull(doc, id)) return null;
  const groups = shownGroups(doc).map((g) => ({ ...g, lessons: g.lessons.filter((x) => x !== id) }));
  const last = groups.filter((g) => g.block !== FULL).length - 1;
  let [at, to] = [last, groups[last]?.lessons.length ?? 0];
  if (before?.kind === "lesson") {
    at = groups.findIndex((g) => g.lessons.includes(before.id));
    to = groups[at]?.lessons.indexOf(before.id) ?? 0;
  } else if (before) {
    at = groups.findIndex((g) => g.block === before.id);
    // 放在區塊名稱的前面＝上一區的最後面；最前面沒有東西的時候，就放進第一個區塊的最上面。
    const prev = before.kind === "block" ? at - 1 : at;
    if (prev > 0 || (prev === 0 && (groups[0]!.lessons.length || before.kind === "add"))) [at, to] = [prev, groups[prev]!.lessons.length];
    else to = 0;
  }
  // 拖到完整版影片那一區：放在它上面那一區的最後。
  if (groups[at]?.block === FULL) [at, to] = [at - 1, groups[at - 1]?.lessons.length ?? 0];
  const g = groups[at];
  if (!g || !canHold(doc, g.block)) return null;
  g.lessons.splice(to, 0, id);
  return toOrder(doc, groups);
}
/** 上移、下移一格，走到區塊的頭尾就換到隔壁的區塊；已經到頂到底回 null。seen＝這一個分頁看得到的才算一格。 */
export function step(doc: StudioDoc, id: string, by: -1 | 1, seen: (id: string) => boolean = () => true): string[] | null {
  const groups = shownGroups(doc).map((g) => ({ ...g, lessons: [...g.lessons] }));
  const at = groups.findIndex((g) => g.lessons.includes(id));
  const g = groups[at];
  if (!g || g.block === FULL) return null;
  const i = g.lessons.indexOf(id);
  let j = i + by;
  while (g.lessons[j] && !seen(g.lessons[j]!)) j += by;
  const inside = j >= 0 && j < g.lessons.length;
  g.lessons.splice(i, 1);
  if (inside) g.lessons.splice(j, 0, id);
  else {
    let k = at + by;
    while (groups[k] && !(canHold(doc, groups[k]!.block) && (groups[k]!.block || groups[k]!.lessons.length))) k += by;
    const next = groups[k];
    if (!next) return null;
    next.lessons.splice(by < 0 ? next.lessons.length : 0, 0, id);
  }
  return toOrder(doc, groups);
}
/** 好幾筆一起搬到某一區，保持原本的先後；預設接在最後面。 */
export function moveTo(doc: StudioDoc, ids: readonly string[], block: string, where: "top" | "end" = "end"): string[] {
  const pick = new Set(ids);
  const list = doc.order.filter((x) => pick.has(x));
  return orderOf(groupsOf(doc.order).map((g) => {
    const rest = g.lessons.filter((x) => !pick.has(x));
    return { ...g, lessons: g.block !== block ? rest : where === "top" ? [...list, ...rest] : [...rest, ...list] };
  }));
}
/** 新增教材：預設放在那一區的最上面（杜杜龍的規定），好幾筆一起加時照傳進來的順序。 */
export function addLessons(doc: StudioDoc, list: readonly LessonDoc[], block: string, where: "top" | "end" = "top"): StudioDoc {
  const ids = list.map((l) => l.id);
  const lessons = { ...doc.lessons, ...Object.fromEntries(list.map((l) => [l.id, l])) };
  const groups = groupsOf(doc.order);
  if (block === FULL && !groups.some((g) => g.block === FULL)) groups.push({ block: FULL, lessons: [] });
  return { ...doc, lessons, order: orderOf(groups.map((g) => (g.block !== block ? g : { ...g, lessons: where === "top" ? [...ids, ...g.lessons] : [...g.lessons, ...ids] }))) };
}
export function dropLessons(doc: StudioDoc, ids: readonly string[]): StudioDoc {
  const gone = new Set(ids);
  const order = doc.order.filter((x) => !gone.has(x));
  return { ...doc, lessons: Object.fromEntries(Object.entries(doc.lessons).filter(([id]) => !gone.has(id))), order: order.at(-1) === `#${FULL}` ? order.slice(0, -1) : order };
}
/** 複製一筆，插在原本的後面；播放編號、截圖由伺服器重新算。 */
export function copyLesson(doc: StudioDoc, id: string): { doc: StudioDoc; id: string } | null {
  const old = doc.lessons[id];
  if (!old || blockOf(doc.order, id) === FULL) return null;
  const { sys: _sys, ...rest } = old;
  const l: LessonDoc = { ...rest, id: studioId("l"), title: old.title && `${old.title}（複製）`, isLead: false, isTopic: false, files: old.files.map((f) => ({ ...f, id: studioId("f") })) };
  const order = [...doc.order];
  order.splice(order.indexOf(id) + 1, 0, l.id);
  return { doc: { ...doc, lessons: { ...doc.lessons, [l.id]: l }, order }, id: l.id };
}

// ───────────── 區塊 ─────────────
export const blockIds = (order: readonly string[]): string[] => groupsOf(order).flatMap((g) => (g.block && g.block !== FULL ? [g.block] : []));
/** 新的區塊放在最後（完整版影片的上面）。 */
export function addBlock(doc: StudioDoc, more: Partial<BlockDoc> = {}): { doc: StudioDoc; id: string } {
  const b = blankBlock(studioId("b"), more);
  const at = doc.order.indexOf(`#${FULL}`);
  const order = at < 0 ? [...doc.order, `#${b.id}`] : [...doc.order.slice(0, at), `#${b.id}`, ...doc.order.slice(at)];
  return { doc: { ...doc, blocks: { ...doc.blocks, [b.id]: b }, order }, id: b.id };
}
/** 刪掉區塊；to＝裡面的教材先搬去哪一區（接在最後面），null＝連同教材一起刪。 */
export function dropBlock(doc: StudioDoc, id: string, to: string | null): StudioDoc {
  const inside = groupsOf(doc.order).find((g) => g.block === id)?.lessons ?? [];
  const d = to === null ? dropLessons(doc, inside) : { ...doc, order: moveTo(doc, inside, to) };
  const { [id]: _gone, ...blocks } = d.blocks;
  return { ...d, blocks, order: d.order.filter((x) => x !== `#${id}`) };
}
/** 照新的區塊順序重排，裡面的教材跟著走；沒有區塊的、完整版影片留在原地。 */
export function sortBlocks(doc: StudioDoc, ids: readonly string[]): string[] {
  const groups = groupsOf(doc.order);
  const by = new Map(groups.map((g) => [g.block, g]));
  const rest = blockIds(doc.order).filter((x) => !ids.includes(x));
  return orderOf([by.get("")!, ...[...ids, ...rest].flatMap((x) => (x && x !== FULL && by.get(x)) || []), ...(by.get(FULL) ? [by.get(FULL)!] : [])]);
}
/** 每一區的教材照日期排：new＝新的在上面；沒寫日期的用課程的日期，同一天的保持原本先後。 */
export function sortByDate(doc: StudioDoc, how: "new" | "old"): string[] {
  const day = (id: string) => doc.lessons[id]?.on ?? doc.course.starts ?? "";
  const sign = how === "new" ? -1 : 1;
  return orderOf(groupsOf(doc.order).map((g) => (g.block === FULL ? g : { ...g, lessons: g.lessons.map((id, i) => ({ id, i })).sort((a, b) => sign * day(a.id).localeCompare(day(b.id)) || a.i - b.i).map((x) => x.id) })));
}
/** 「第 4 堂」：整張卡從上往下數，不含完整版影片。 */
export const listed = (d: Marks): string[] => shownGroups(d).flatMap((g) => (g.block === FULL ? [] : g.lessons));
/** 最後那一塊完整版裡的每一筆。 */
export const fulls = (d: Marks): string[] => shownGroups(d).find((g) => g.block === FULL)?.lessons ?? [];
export type { LessonSys };
/** 前台會寫的標題：完整版自動寫成「區塊名稱 完整版」（一樣的後面加號碼），其他照填的。 */
export function shownTitle(d: Pick<StudioDoc, "order" | "blocks" | "lessons">, l: LessonDoc): string {
  if (!isFull(d, l.id)) return l.title;
  const list = fulls(d);
  return numberFulls(list.map((id) => lessonTitle(d.lessons[id]!, true, d.blocks[blockOf(d.order, id)]?.title)))[list.indexOf(l.id)] ?? l.title;
}
