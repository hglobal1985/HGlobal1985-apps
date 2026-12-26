/** 找課頁記得的事：剛剛打的字（離開一陣子內回來還在）、哪幾列是展開的。 */
import { createStore, kv } from "@kit/store";
import type { HeadKey } from "@shared/gate.ts";

/** minutes＝離開多久以內還留著（後台「搜尋」設的，/find 帶回來）。 */
export const typed = { q: "", at: 0, minutes: 15 };
export const keepTyped = (q: string): void => void Object.assign(typed, { q, at: Date.now() });
/** 還在記憶時間內才拿得到；過了就清掉。 */
export function lastTyped(): string {
  if (typed.q && Date.now() - typed.at > typed.minutes * 60_000) typed.q = "";
  return typed.q;
}
/** 每次打開 App 的排列順序固定，不同次不一樣：同樣符合的教材輪流有機會排前面。 */
export const SEED = Math.floor(Math.random() * 1e9) + 1;

const KEY = "find:open";
const read = (): HeadKey[] => {
  const v = kv.get(KEY);
  return v ? (v.split(",") as HeadKey[]) : ["courses"];
};
export const openHeads = createStore<HeadKey[] | null>(null);
export const headsNow = (): HeadKey[] => openHeads.get() ?? read();
export function toggleHead(key: HeadKey, on: boolean): void {
  const next = on ? [...new Set([...headsNow(), key])] : headsNow().filter((k) => k !== key);
  openHeads.set(next);
  kv.set(KEY, next.join(","));
}
