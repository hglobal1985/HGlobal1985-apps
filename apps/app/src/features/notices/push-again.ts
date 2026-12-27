/**
 * 「啟用通知」每一台再問一次（杜杜龍 2026-12-27）：這一版上線以後，還沒打開通知的，下次打開 App 問一次，連以前自己關掉的也問這一次。
 * 按「先不要」就不再跳出來，聊天首頁那張小卡片三十天內也不出現。以後要再請大家開一次，把 AGAIN 的名字換掉就好。
 */
import { createStore, kv } from "@kit/store";
import type { AskKind } from "./push-when.ts";

export const AGAIN = "hg:push:again:2026-12";
export const LOST = "first-open-push:lost";
const HIDE = "hg:push:hide";
export const markAsked = (kind: AskKind = "again"): void => {
  // 這一次就算問過了，兩種不會接著跳。
  kv.set(AGAIN, String(Date.now()));
  if (kind === "lost") kv.set(LOST, String(Date.now()));
};
const DAYS = 30 * 86_400_000;
/** 三十天內不要再提。 */
export const snoozed = createStore(Date.now() - Number(kv.get(HIDE) ?? 0) < DAYS);
export function snooze(): void {
  kv.set(HIDE, String(Date.now()));
  snoozed.set(true);
}
