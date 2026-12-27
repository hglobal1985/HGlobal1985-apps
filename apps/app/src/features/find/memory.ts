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

/**
 * 每一次回到找課都是全部收起的（杜杜龍 2026-12-27）。只有人還在這一頁時才記著：重新整理、縮小再打開，不會自己收起來。
 */
const KEY = "find:open";
const read = (): HeadKey[] => {
  const v = kv.get(KEY);
  return v ? (v.split(",") as HeadKey[]) : [];
};
export const openHeads = createStore<HeadKey[] | null>(null);
export const headsNow = (): HeadKey[] => openHeads.get() ?? read();
export function toggleHead(key: HeadKey, on: boolean): void {
  const next = on ? [...new Set([...headsNow(), key])] : headsNow().filter((k) => k !== key);
  openHeads.set(next);
  kv.set(KEY, next.join(","));
}
/** 這次打開網站是不是直接開在找課（重新整理、接回上次那一頁）；不是的話，走到找課都算「從別的地方回來」。 */
const landed = (): boolean => /^[^?#]*\/find([?#]|$)/.test(globalThis.performance?.getEntriesByType?.("navigation")[0]?.name ?? "");
const trip: { left: boolean; late?: ReturnType<typeof setTimeout> } = { left: !landed() };
/** 全部收起。 */
export function shutHeads(): void {
  clearTimeout(trip.late);
  kv.set(KEY, "");
  if (openHeads.get()?.length !== 0) openHeads.set([]);
}
/** 離開找課：先忘掉；等新的那一頁蓋滿了再收，才不會看到底下的畫面跳一下。 */
export function leaveFind(): void {
  trip.left = true;
  kv.set(KEY, "");
  clearTimeout(trip.late);
  trip.late = setTimeout(shutHeads, 700);
}
/** 回到找課。true＝是從別的地方回來的（已經收好了，要捲回最上面）。 */
export function comeFind(): boolean {
  if (!trip.left) return false;
  trip.left = false;
  shutHeads();
  return true;
}
