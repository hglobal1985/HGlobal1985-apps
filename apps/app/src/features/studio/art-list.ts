/**
 * 一組封面和海報怎麼增、減、排（純計算，測試看 tests/art-list.test.ts）：第一張＝直式封面，後面的是一起輪播的海報。
 * 換了第一張，原本從它框出來的位置就不算數了。
 */
import { LIMITS, type RectDoc } from "@shared/studio.ts";

export type Art = { edm: string | null; cover: string | null; posters: string[]; rect: RectDoc | null; viewY: number };
export const postersIn = (a: Pick<Art, "edm" | "posters">): string[] => (a.edm ? [a.edm, ...a.posters] : []);
/** 照這個順序放：第一張換了就重新框。 */
export function setPosters(a: Art, list: readonly string[]): Art {
  const [first = null, ...rest] = list;
  return { ...a, edm: first, posters: rest, ...(first === a.edm ? {} : { rect: null, viewY: 0 }) };
}
/** 接在最後面；已經有的、超過上限的不放。 */
export const addPoster = (a: Art, key: string): Art => {
  const all = postersIn(a);
  return all.includes(key) || all.length >= LIMITS.posters ? a : setPosters(a, [...all, key]);
};
/** 設成直式封面：排到最前面；drop＝原本那一張不留（區塊只有一張）。 */
export const leadPoster = (a: Art, key: string, drop = false): Art => setPosters(a, [key, ...(drop ? [] : postersIn(a).filter((k) => k !== key))]);
export const dropPosters = (a: Art, gone: ReadonlySet<string>): Art => setPosters(a, postersIn(a).filter((k) => !gone.has(k)));
/** 選的那幾張一起往前、往後一格；已經到頭的不動。 */
export function shiftPosters(a: Art, picked: ReadonlySet<string>, by: -1 | 1): Art {
  const all = postersIn(a);
  const order = all.map((_, i) => i);
  for (const i of by < 0 ? order : order.reverse()) {
    const to = i + by;
    if (picked.has(all[i]!) && all[to] !== undefined && !picked.has(all[to]!)) [all[i], all[to]] = [all[to]!, all[i]!];
  }
  return setPosters(a, all);
}
