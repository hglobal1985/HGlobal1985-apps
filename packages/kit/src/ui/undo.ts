/**
 * 按了就生效，五秒內可以按「復原」。
 * 伺服器會幫忙還原的（回應裡有 undo）：
 *   const { undo } = await api<{ undo: UndoInfo }>("DELETE", `/lists/${id}`);
 *   undoBar(undo, () => refresh("/lists"));               // 復原以後重抓畫面
 * 自己知道怎麼還原：
 *   undoBar("已移出清單", () => api("POST", `/lists/${id}/items`, { play }));
 * 沒有辦法還原的，改成五秒後才真的送出：
 *   undoBar("已刪除留言", { undo: 把畫面放回去, commit: () => api("DELETE", …) });
 */
import { api } from "../data/client.ts";
import { errorText } from "../data/errors.ts";
import { feel } from "../feel/feel.ts";
import { createStore } from "../store/store.ts";
import { flashText } from "./flash.ts";

/** 伺服器給的復原券（apps/learn 的 kernel/undo.ts）。 */
export type UndoInfo = { id: string; label: string };
export type Undo = { id: number; text: string; seconds: number; undo: () => unknown; commit?: () => unknown };
export const undoNow = createStore<Undo | null>(null);
let seq = 0;
let timer: ReturnType<typeof setTimeout> | undefined;

/** 失敗要讓人知道，不可以安靜地沒做到。 */
async function run(job: (() => unknown) | undefined): Promise<void> {
  try {
    await job?.();
  } catch (e) {
    flashText(errorText(e), "bad");
  }
}
/** 時間到、又做了別的事、離開網頁：這一件就算定了。 */
export function settleUndo(): void {
  clearTimeout(timer);
  const now = undoNow.get();
  undoNow.set(null);
  void run(now?.commit);
}
export function undoBar(info: UndoInfo, after?: () => unknown, seconds?: number): void;
export function undoBar(text: string, how: (() => unknown) | { undo: () => unknown; commit?: () => unknown }, seconds?: number): void;
export function undoBar(what: string | UndoInfo, how?: (() => unknown) | { undo: () => unknown; commit?: () => unknown }, seconds = 5): void {
  settleUndo();
  const plan = typeof how === "object" ? how : { undo: how ?? (() => undefined), commit: undefined };
  const undo = typeof what === "string" ? plan.undo : () => api("POST", `/undo/${what.id}`).then(plan.undo);
  undoNow.set({ id: ++seq, text: typeof what === "string" ? what : what.label, seconds, undo, commit: plan.commit });
  timer = setTimeout(settleUndo, seconds * 1000);
}
export function takeBack(): void {
  clearTimeout(timer);
  const now = undoNow.get();
  undoNow.set(null);
  if (!now) return;
  feel("close");
  void run(now.undo);
}
