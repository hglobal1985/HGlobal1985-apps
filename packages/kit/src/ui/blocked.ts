/**
 * 做不成的時候怎麼說，全站同一個做法：
 *   catch (e) { flashFail(e); }
 * 會員自己可以解決的（資料沒填、沒有權限、內容過期…），跳出「1、2、3 怎麼做」和帶他過去的按鈕（shared/blocked.ts）；其他的說一句原因就好。
 */
import { type Blocked, wayOut } from "../../../shared/src/blocked.ts";
import { errorText, RequestError } from "../data/errors.ts";
import { createStore } from "../store/store.ts";
import { flashText } from "./flash.ts";

export type Stuck = Blocked & { title: string };
export const blockedNow = createStore<Stuck | null>(null);
/** 這個錯誤有沒有解決方法；沒有就是 null。 */
export function stuckOf(e: unknown): Stuck | null {
  const way = e instanceof RequestError ? wayOut(e.code) : null;
  return way && { ...way, title: way.title ?? (e as RequestError).message };
}
export function flashFail(e: unknown): void {
  const stuck = stuckOf(e);
  if (stuck) blockedNow.set(stuck);
  else flashText(errorText(e), "bad");
}
