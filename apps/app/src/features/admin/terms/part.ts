/** 「分類、系列、場地」：網址、存檔。系列用編輯那一區的網址（只改前台顯示的名稱，舊網址照樣能用）。 */
import { api, errorText, refresh } from "@kit/data";
import { flashText, undoBar, type UndoInfo } from "@kit/ui";
import type { TermKind } from "@shared/terms.ts";

export const TERMS = "/admin/terms";
export type Tab = TermKind | "series";
export const TABS: { key: Tab; label: string }[] = [
  { key: "cat", label: "分類" },
  { key: "series", label: "系列" },
  { key: "place", label: "場地" },
];
/** 三種放在一起看的一列。key＝分類、場地的名字，或系列的編號。 */
export type Item = { tab: Tab; key: string; name: string; n: number; also: string; fixed: boolean };

/** to 是空的＝全站拿掉。成功回 true。 */
export async function saveName(x: Item, to: string): Promise<boolean> {
  try {
    const { undo } =
      x.tab !== "series"
        ? await api<{ undo: UndoInfo }>("POST", TERMS, { kind: x.tab, from: x.key, to })
        : to
          ? await api<{ undo: UndoInfo }>("PUT", `/studio/series/${x.key}`, { change: { shown: to } })
          : await api<{ undo: UndoInfo }>("DELETE", `/studio/series/${x.key}`);
    await refresh(TERMS);
    undoBar(undo, () => void refresh(TERMS));
    return true;
  } catch (e) {
    flashText(errorText(e), "bad");
    return false;
  }
}
