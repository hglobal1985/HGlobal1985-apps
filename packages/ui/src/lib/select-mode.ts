import { useCallback, useMemo, useState } from "react";
import { usePageBack } from "./page-back";
import { allPicked, keepKnown, pickAll, toggleId } from "./select-set";

/**
 * 「長按多選」的選取狀態【全站共用】（杜杜龍 2026-12-20）：長按進入選取、點格子勾選、✕ 離開、全選。
 * 搭配 `ui/select-toolbar.tsx` 的 `SelectToolbar` 使用；新增任何長按多選一律用這一組，不可另做。
 *
 * 用法：
 *   const pick = useSelectMode();
 *   格子 onLongPress={() => pick.start(id)}、onPress={() => (pick.sel ? pick.toggle(id) : 開啟(id))}
 *   {pick.sel ? <SelectToolbar count={…} allOn={pick.allOn(ids)} canAll={ids.length > 0} acts={…} onAll={() => pick.all(ids)} onCancel={pick.exit} /> : null}
 *
 * 返回鍵：上方工具列的返回鍵由這裡攔（`usePageBack`，先離開多選）；瀏覽器／手機的「上一頁」由 `SelectToolbar` 自己攔（`useBackToClose`）。
 * `backPriority`＝上方返回鍵的優先序（預設 4，比「退一層資料夾」優先）。
 */
export function useSelectMode(o: { backPriority?: number } = {}) {
  // null＝一般模式；Set＝多選中。
  const [sel, setSel] = useState<ReadonlySet<string> | null>(null);
  usePageBack(() => (sel ? (setSel(null), true) : false), o.backPriority ?? 4, !!sel);
  /** 長按：還沒進多選＝進入並勾這一個；已經在多選＝勾選／取消。 */
  const start = useCallback((id: string) => setSel((x) => (x ? toggleId(x, id) : new Set([id]))), []);
  /** 多選中點一下：勾選／取消。 */
  const toggle = useCallback((id: string) => setSel((x) => (x ? toggleId(x, id) : x)), []);
  /** 「全選」鈕：傳入目前列出來、可以選的編號。 */
  const all = useCallback((ids: readonly string[]) => setSel((x) => (x ? pickAll(x, ids) : x)), []);
  /** 離開多選。 */
  const exit = useCallback(() => setSel(null), []);
  /** 清單重新讀取後呼叫：已經不在的從勾選裡拿掉。 */
  const keep = useCallback((known: (id: string) => boolean) => setSel((x) => (x ? keepKnown(x, known) : x)), []);
  return useMemo(() => ({ sel, on: !!sel, has: (id: string) => !!sel?.has(id), allOn: (ids: readonly string[]) => !!sel && allPicked(sel, ids), start, toggle, all, exit, keep }), [sel, start, toggle, all, exit, keep]);
}
export type SelectMode = ReturnType<typeof useSelectMode>;
