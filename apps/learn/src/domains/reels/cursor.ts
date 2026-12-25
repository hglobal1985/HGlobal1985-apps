/**
 * 「接下來要播哪些」直接放在下一批的位置記號（cursor）裡：抓下一批時不用再讀一次這個人的喜好，
 * 順序也不會因為剛剛又看了幾支而跳動。每一則只佔三個字（它在候選清單裡排第幾）。
 */
import { REEL_TABS, type ReelTab } from "../../shared.ts";

export type Line = {
  tab: ReelTab;
  /** 第幾輪（一輪排一百多支）；第二輪起每一則的編號會加上 ~2，舞台才不會當成重複的。 */
  round: number;
  /** 前面一共給過幾支（算穿插用），其中幾支是照順序排出來的（訪客排下一輪時要跳過）。 */
  given: number;
  drawn: number;
  seed: number;
  /** 候選清單改過就不能再照這個順序拿。 */
  mark: string;
  rest: number[];
};
const ABC = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
const three = (n: number): string => ABC[(n >> 12) & 63]! + ABC[(n >> 6) & 63]! + ABC[n & 63]!;

export const writeLine = (x: Line): string => [x.tab, x.round, x.given, x.drawn, x.seed.toString(36), x.mark, x.rest.map(three).join("")].join(".");
export function readLine(s: string | null): Line | null {
  const m = /^(\w+)\.(\d{1,4})\.(\d{1,6})\.(\d{1,6})\.([0-9a-z]{1,7})\.([0-9a-z]{1,7})\.((?:[\w-]{3}){0,400})$/.exec(s ?? "");
  const tab = REEL_TABS.find((t) => t === m?.[1]);
  if (!m || !tab) return null;
  const rest = (m[7]!.match(/.{3}/g) ?? []).map((x) => [...x].reduce((n, ch) => n * 64 + ABC.indexOf(ch), 0));
  return { tab, round: Number(m[2]), given: Number(m[3]), drawn: Number(m[4]), seed: parseInt(m[5]!, 36), mark: m[6]!, rest };
}
