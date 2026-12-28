/** 收進來的東西（單筆教材、一整份清單）倒進卡裡，和「發布之後要交代伺服器以後自動檢查」的事。 */
import type { DirPick } from "@shared/import-dirs.ts";
import { type FoundItem, type FoundList, blankSync, firstTypes, type SyncRule, takeIn, wanted } from "@shared/imports.ts";
import type { LessonDoc, MediaInfo, StudioDoc } from "@shared/studio.ts";
import { addLessons } from "../order.ts";

/** 一整份清單要怎麼加：哪些不要、名稱怎麼取、之後幾天檢查一次（0＝不自動）。 */
export type ListPlan = { found: FoundList; rule: SyncRule; off: ReadonlySet<string>; every: number; weekday: number | null; /** Google 雲端的原始檔案要不要存一份進來；沒選＝照這張卡原本的設定。 */ own?: boolean };
/** 發布成功後才做：以後自動檢查這一份。lessons＝這次加進去的，全部又被拿掉就不用設了。 */
export type After = { url: string; label: string; block: string; rule: SyncRule; every: number; weekday: number | null; skip: string[]; lessons: string[] };
export type Load = { lessons: LessonDoc[]; media: MediaInfo[]; lists: ListPlan[] };

export const planOf = (found: FoundList): ListPlan => ({ found, rule: { ...blankSync(), types: firstTypes(found.items), place: found.kind === "page" ? "top" : "date" }, off: new Set(found.items.filter((x) => x.gone).map((x) => x.ref)), every: 7, weekday: null });
/** 哪些資料夾、哪些檔案不要；改了以後放回去。資料夾記在規則裡（以後自動檢查也照它），單獨的檔案記在 off。 */
export const pickOf = (p: Pick<ListPlan, "rule" | "off">): DirPick => ({ skip: p.rule.skipDirs ?? [], off: p.off });
export const withPick = <T extends Pick<ListPlan, "rule" | "off">>(p: T, { skip, off }: DirPick): T => ({ ...p, off, rule: { ...p.rule, skipDirs: skip.length ? [...skip] : undefined } });
/** 重新讀過：選好的設定照舊（多出來的檔案類型也不會自己勾），新出現的「之前刪掉過」照樣不勾。 */
export const reread = (p: ListPlan, found: FoundList): ListPlan => ({ ...p, found, rule: p.rule.types.length ? p.rule : { ...p.rule, types: firstTypes(found.items) }, off: new Set([...p.off, ...planOf(found).off]) });
/** 這一份裡面真的會加進去的（卡裡已經有的不算）。 */
export function toAdd(p: Pick<ListPlan, "found" | "rule" | "off">, here: ReadonlyMap<string, string> | null): FoundItem[] {
  return wanted(p.found.items, p.rule).filter((x) => !p.off.has(x.ref) && !(here ? here.has(x.ref) : x.have));
}
export function pour(doc: StudioDoc, load: Load, block: string, where: "top" | "end" = "top"): { doc: StudioDoc; after: After[]; added: string[] } {
  let next = load.lessons.length ? addLessons(doc, load.lessons, block, where) : doc;
  const added = load.lessons.map((l) => l.id);
  const after: After[] = [];
  for (const p of load.lists) {
    const got = takeIn(next, wanted(p.found.items, p.rule).filter((x) => !p.off.has(x.ref)), p.rule, block);
    next = got.doc;
    added.push(...got.added.map((l) => l.id));
    // 這次就被檔案類型、資料夾、「只加有這些字的」擋掉的不用記：規則會繼續擋。
    if (p.every) after.push({ url: p.found.url, label: p.found.name.slice(0, 60), block, rule: p.rule, every: p.every, weekday: p.weekday, skip: [...p.off], lessons: got.added.map((l) => l.id) });
  }
  const own = load.lists.findLast((p) => p.own !== undefined)?.own;
  if (own !== undefined && own !== next.course.ownFiles) next = { ...next, course: { ...next.course, ownFiles: own } };
  return { doc: next, after, added };
}
