/** 找課頁記得的事：剛剛打的字（離開一陣子內回來還在）、剛剛是從哪一區打開的。捲到哪、打開哪一格都在網址和瀏覽紀錄裡（packages/kit/src/layers/stay.web.ts），不用另外記。 */
import type { HeadKey } from "@shared/gate.ts";
import { opens, type OpenKind } from "@shared/walk/find.ts";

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

/** 在原地打開的那一格寫在網址上（?in=series:編號），重新整理、按返回、分享出去都是同一個樣子。 */
export type Opened = { kind: OpenKind; id: string };
export const openHref = (t: Opened): string => `/find?in=${encodeURIComponent(`${t.kind}:${t.id}`)}`;
export function openedOf(v: string | undefined): Opened | null {
  const at = v?.indexOf(":") ?? -1;
  if (!v || at < 1 || at === v.length - 1) return null;
  const kind = v.slice(0, at);
  return opens(kind) ? { kind, id: v.slice(at + 1) } : null;
}
/** 剛剛按的是哪一區的哪一格：同一個系列可能兩區都有，返回鈕也要知道是不是從這裡打開的。 */
export const from: { key: string; head: HeadKey | null } = { key: "", head: null };
export const cameFrom = (o: Opened): HeadKey | null => (from.key === `${o.kind}:${o.id}` ? from.head : null);
