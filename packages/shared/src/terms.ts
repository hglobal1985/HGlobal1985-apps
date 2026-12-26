/** 後台「分類、系列、場地」：全站一起改名、合在一起、刪掉；看哪些課在用。 */
import type { Pic } from "./content.ts";

export type TermKind = "cat" | "place";
export const TERM_LABEL: Record<TermKind, string> = { cat: "分類", place: "場地" };
/** 名字最多幾個字（和編輯課程時一樣）。 */
export const TERM_MAX: Record<TermKind, number> = { cat: 20, place: 100 };
export type TermRow = {
  name: string;
  /** 幾門課在用。 */
  n: number;
  /** 還有哪裡用到它：哪個品牌會自動帶這個分類、三種身分的哪一色。 */
  also: string[];
};
export type TermSeries = { id: string; name: string; /** 前台顯示的名稱（有另外取的才不一樣）。 */ title: string; n: number; fixed: boolean };
export type TermsPage = Record<TermKind, TermRow[]> & { series: TermSeries[] };
export type TermCourse = { id: string; title: string; sub: string; path: string; pic: Pic | null };

/** 一串名字裡把 from 換成 to（to 是 null＝拿掉）；換完重複的只留一個。沒有 from 就回 null（不用改）。 */
export function swapName(list: readonly string[], from: string, to: string | null): string[] | null {
  if (!list.includes(from)) return null;
  return [...new Set(list.flatMap((x) => (x === from ? (to ? [to] : []) : [x])))];
}
export const cleanTerm = (kind: TermKind, v: unknown): string => (typeof v === "string" ? v.normalize("NFKC").replace(/\s+/g, " ").trim().slice(0, TERM_MAX[kind]) : "");
