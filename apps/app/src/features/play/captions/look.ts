/** 我的字幕樣式：記在這支手機（和舊網站同一個記號，換新版不用重調）。登入的人另外跟著帳號走，看 sync.ts。 */
import { createStore, kv } from "@kit/store";
import { CC_DEFAULT, ccClean, type CcStyle } from "./style.ts";

const KEY = "hglobal:learn:cc-style";
function read(): CcStyle {
  try {
    const raw = kv.get(KEY);
    return raw ? ccClean(JSON.parse(raw)) : CC_DEFAULT;
  } catch {
    return CC_DEFAULT;
  }
}
export const ccStyle = createStore<CcStyle>(read());
/** 他自己動手改了幾次（從帳號拿回來的不算）。 */
export const ccTouched = createStore(0);
export function setCcStyle(next: CcStyle, from: "me" | "account" = "me"): void {
  const v = ccClean(next);
  ccStyle.set(v);
  kv.set(KEY, JSON.stringify(v));
  if (from === "me") ccTouched.set((n) => n + 1);
}
