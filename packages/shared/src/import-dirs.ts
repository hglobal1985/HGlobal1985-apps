/**
 * 雲端資料夾裡面的資料夾：不論有幾層，全部列出來讓人勾（杜杜龍 2026-12-27）。
 * 整個資料夾不要＝記在規則的 skipDirs（連同裡面的每一層），以後自動檢查也不加；單獨不要的檔案記在 off。
 */
import type { FoundItem } from "./imports.ts";

/** 最外層的檔案，當成一個「資料夾」一起勾。 */
export const TOP_DIR = ".";
/** state：empty＝讀到了，但是空的；shut＝共用沒有開放，讀不到。 */
export type FoundDir = { id: string; name: string; /** 在哪一個資料夾裡；空白＝在最外層。 */ up: string; state: "ok" | "empty" | "shut" };
type In = Pick<FoundItem, "ref" | "at">;
/** 現在哪些不要：資料夾、單獨的檔案。 */
export type DirPick = { skip: readonly string[]; off: ReadonlySet<string> };

/** 這個檔案在不要的資料夾裡。 */
export const inSkipped = (x: Pick<FoundItem, "at">, skip: readonly string[] | undefined): boolean => !!skip?.length && !!x.at?.some((d) => skip.includes(d));
export const isPicked = (x: In, p: DirPick): boolean => !p.off.has(x.ref) && !inSkipped(x, p.skip);
/** 從外到內經過哪幾個資料夾，最後一個是自己。 */
export function dirPath(dirs: readonly FoundDir[], id: string): string[] {
  const by = new Map(dirs.map((d) => [d.id, d.up]));
  const out: string[] = [];
  for (let at: string | undefined = id; at && !out.includes(at); at = by.get(at)) out.unshift(at);
  return out;
}
/** 照樹的順序，每一個在第幾層（0＝最外面）。 */
export const dirDepth = (dirs: readonly FoundDir[], id: string): number => dirPath(dirs, id).length - 1;

/**
 * 要打開裡面的某一個，但外面那一層是「整個不要」：外面改成要，旁邊的其他檔案、其他資料夾照樣不要。
 * path＝要打開的那條路；路的最後一個自己不處理。
 */
function open(items: readonly In[], dirs: readonly FoundDir[], p: DirPick, path: readonly string[], whole: boolean): { skip: Set<string>; off: Set<string> } {
  const [skip, off] = [new Set(p.skip), new Set(p.off)];
  const from = path.findIndex((d) => skip.has(d));
  if (from < 0) return { skip, off };
  const last = whole ? path.length - 1 : path.length;
  for (let i = from; i < last; i++) {
    for (const d of dirs) if (d.up === path[i] && d.id !== path[i + 1]) skip.add(d.id);
    for (const x of items) if (x.at?.at(-1) === path[i]) off.add(x.ref);
  }
  for (const d of path.slice(from)) skip.delete(d);
  return { skip, off };
}
const done = (x: { skip: Set<string>; off: Set<string> }): DirPick => ({ skip: [...x.skip], off: x.off });
/** 勾、不勾一個檔案。 */
export function flipFile(items: readonly In[], dirs: readonly FoundDir[], p: DirPick, x: In): DirPick {
  if (isPicked(x, p)) return { skip: p.skip, off: new Set([...p.off, x.ref]) };
  const next = open(items, dirs, p, x.at ?? [], false);
  next.off.delete(x.ref);
  return done(next);
}
/** 整個資料夾（連同裡面的每一層）要、不要。 */
export function flipDir(items: readonly In[], dirs: readonly FoundDir[], p: DirPick, id: string, on: boolean): DirPick {
  const next = on ? open(items, dirs, p, dirPath(dirs, id), true) : { skip: new Set(p.skip), off: new Set(p.off) };
  for (const d of dirs) if (dirPath(dirs, d.id).includes(id)) next.skip.delete(d.id);
  for (const x of items) if (x.at?.includes(id)) next.off.delete(x.ref);
  if (!on) next.skip.add(id);
  return done(next);
}
export type DirRow<T> = FoundDir & { depth: number; /** 直接放在這裡的檔案。 */ own: T[]; /** 連同裡面每一層，可以加的有幾個、現在勾了幾個。 */ n: number; on: number };
/** 畫面上一個資料夾一列。shown＝照檔案類型、標題篩過的；had＝這張卡已經有的（不算在「可以加」裡）。 */
export function dirRows<T extends In>(dirs: readonly FoundDir[], shown: readonly T[], p: DirPick, had: (x: T) => boolean): DirRow<T>[] {
  const by = new Map(dirs.map((d): [string, DirRow<T>] => [d.id, { ...d, depth: dirDepth(dirs, d.id), own: [], n: 0, on: 0 }]));
  for (const x of shown) {
    by.get(x.at?.at(-1) ?? TOP_DIR)?.own.push(x);
    if (had(x)) continue;
    const on = isPicked(x, p) ? 1 : 0;
    for (const id of x.at ?? []) {
      const d = by.get(id);
      if (d) (d.n++, (d.on += on));
    }
  }
  return [...by.values()];
}
