/**
 * 「長按多選」的勾選計算【全站共用】（杜杜龍 2026-12-20：長按後的多選編輯工具列做成全網 App 共用的模組元件）。
 * 只有純計算、不引用任何畫面套件，才能直接用 node 跑測試（`apps/mobile/tests/locker-select.test.ts`、`select-set.test.ts`）。
 * 畫面＝`ui/select-toolbar.tsx` 的 `SelectToolbar`；選取狀態＝`lib/select-mode.ts` 的 `useSelectMode`。
 */

/** 勾選或取消一個。 */
export function toggleId(sel: ReadonlySet<string>, id: string): Set<string> {
  const next = new Set(sel);
  if (!next.delete(id)) next.add(id);
  return next;
}

/** 目前列出來的是不是全部都勾了（一個都沒有列＝不算）。 */
export const allPicked = (sel: ReadonlySet<string>, ids: readonly string[]): boolean => ids.length > 0 && ids.every((id) => sel.has(id));

/** 「全選」鈕：還沒全勾＝把列出來的全部勾起來（原本勾的留著）；已經全勾＝把列出來的全部取消。 */
export function pickAll(sel: ReadonlySet<string>, ids: readonly string[]): Set<string> {
  const next = new Set(sel);
  if (allPicked(sel, ids)) for (const id of ids) next.delete(id);
  else for (const id of ids) next.add(id);
  return next;
}

/** 清單重新讀取後：已經不存在（被刪掉、搬走看不到）的從勾選裡拿掉。沒有變動就回傳原本那一份。 */
export function keepKnown(sel: ReadonlySet<string>, known: (id: string) => boolean): ReadonlySet<string> {
  const next = new Set([...sel].filter(known));
  return next.size === sel.size ? sel : next;
}

/** 工具列下方要用小字直接寫出來的「為什麼不能按」（`showOff` 的按鈕才列；同一句只寫一次）。一個都沒勾時不列。 */
export function shownOffNotes(count: number, acts: readonly { off?: string; showOff?: boolean }[]): string[] {
  if (!count) return [];
  return [...new Set(acts.flatMap((a) => (a.showOff && a.off ? [a.off] : [])))];
}
