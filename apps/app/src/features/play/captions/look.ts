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
export function setCcStyle(next: CcStyle): void {
  const v = ccClean(next);
  ccStyle.set(v);
  kv.set(KEY, JSON.stringify(v));
}
