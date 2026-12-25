/**
 * 按了就生效，五秒內可以按「復原」。
 *   undoBar("已移出清單", () => api("POST", `/lists/${id}/items/${x}/restore`));
 * 伺服器沒有「還原」的網址時，改成五秒後才真的送出：
 *   undoBar("已刪除留言", { undo: 把畫面放回去, commit: () => api("DELETE", …) });
 */
import { createStore } from "../store/store.ts";
import { feel } from "../feel/feel.ts";

export type Undo = { id: number; text: string; seconds: number; undo: () => unknown; commit?: () => unknown };
export const undoNow = createStore<Undo | null>(null);
let seq = 0;
let timer: ReturnType<typeof setTimeout> | undefined;

/** 時間到、又做了別的事、離開網頁：這一件就算定了。 */
export function settleUndo(): void {
  clearTimeout(timer);
  const now = undoNow.get();
  undoNow.set(null);
  void now?.commit?.();
}
export function undoBar(text: string, how: (() => unknown) | { undo: () => unknown; commit?: () => unknown }, seconds = 5): void {
  settleUndo();
  const { undo, commit } = typeof how === "function" ? { undo: how, commit: undefined } : how;
  undoNow.set({ id: ++seq, text, seconds, undo, commit });
  timer = setTimeout(settleUndo, seconds * 1000);
}
export function takeBack(): void {
  clearTimeout(timer);
  const now = undoNow.get();
  undoNow.set(null);
  if (!now) return;
  feel("close");
  void now.undo();
}
