/**
 * 從下面升起來的詢問。先想一下需不需要問：App 的最高原則是「按了就生效、五秒內可以復原」，用 undoBar()。
 *   const pick = await choiceSheet({ title: "分享給誰", options: [{ key: "all", label: "所有人" }, …] });  // 沒選是 null
 *   if (await confirmDanger("永久刪除這門課", "刪了救不回來。", "刪除")) …   // 要打 ok 才能按
 * 這個檔只有「排隊」，真正的畫面在 dialog-host.tsx，第一次問才下載。
 */
import { createStore } from "../store/store.ts";
import type { IconName } from "./icon-types.ts";

export type Choice = { key: string; label: string; sub?: string; icon?: IconName; tone?: "primary" | "danger" | "plain"; /** 灰色不能選的原因。 */ why?: string; selected?: boolean };
export type Ask = {
  id: number;
  title: string;
  message?: string;
  options: Choice[];
  cancel: string;
  /** 要打「ok」才能按。 */
  typeOk?: boolean;
  /** 兩顆按鈕並排（確定／取消）；沒給就一列一個選項。 */
  pair?: boolean;
  done: (key: string | null) => void;
};
export const asks = createStore<Ask[]>([]);
let seq = 0;

function ask(q: Omit<Ask, "id" | "done">): Promise<string | null> {
  return new Promise((ok) => {
    const id = ++seq;
    const done = (key: string | null) => {
      asks.set((list) => list.filter((a) => a.id !== id));
      ok(key);
    };
    asks.set((list) => [...list, { ...q, id, done }]);
  });
}
export const choiceSheet = ({ title, message, options, cancel = "取消" }: { title: string; message?: string; options: Choice[]; cancel?: string }): Promise<string | null> => ask({ title, message, options, cancel });

export async function confirmSheet({ title, message, confirmLabel = "確定", cancelLabel = "取消", danger, typeOk }: { title: string; message?: string; confirmLabel?: string; cancelLabel?: string; danger?: boolean; typeOk?: boolean }): Promise<boolean> {
  return (await ask({ title, message, cancel: cancelLabel, pair: true, typeOk, options: [{ key: "yes", label: confirmLabel, tone: danger || typeOk ? "danger" : "primary" }] })) === "yes";
}
export const confirmAsk = (title: string, message?: string, confirmLabel?: string): Promise<boolean> => confirmSheet({ title, message, confirmLabel });
/** 刪了救不回來的才用：要打「ok」才能按確定。 */
export const confirmDanger = (title: string, message: string, confirmLabel = "刪除"): Promise<boolean> => confirmSheet({ title, message, confirmLabel, typeOk: true });
