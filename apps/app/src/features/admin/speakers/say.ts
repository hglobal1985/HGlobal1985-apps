/** 後台「上台的人」：分類、找人、合併時先列誰、每一列寫什麼。 */
import type { SpeakerRow } from "@shared/people.ts";
import { norm } from "@shared/text.ts";

export type Look = "all" | "free" | "linked" | "bare" | "idle";
const FITS: Record<Look, (x: SpeakerRow) => boolean> = {
  all: () => true,
  free: (x) => !x.member,
  linked: (x) => !!x.member,
  bare: (x) => !x.pic,
  idle: (x) => !x.lessons,
};
export const LOOKS: { key: Look; label: string }[] = [
  { key: "all", label: "全部" },
  { key: "free", label: "還沒認會員" },
  { key: "linked", label: "認過了" },
  { key: "bare", label: "沒有照片" },
  { key: "idle", label: "沒有教材" },
];
export const looksOf = (items: readonly SpeakerRow[]) => LOOKS.map((l) => ({ ...l, count: items.filter(FITS[l.key]).length }));

/** 名字、其他寫法、會員的名字和代碼都找得到。 */
export const pick = (items: readonly SpeakerRow[], look: Look, q: string): SpeakerRow[] => {
  const word = norm(q);
  return items.filter((x) => FITS[look](x) && (!word || [x.name, ...x.others, x.member?.name, x.member?.code].some((t) => t && norm(t).includes(word))));
};
export const linkText = (x: SpeakerRow): string =>
  x.member ? ["會員", x.member.name === x.name ? "" : x.member.name, x.member.rankName, x.member.center].filter(Boolean).join("・") : x.book ? "人名簿上有，還沒加入" : "還沒認是哪一位會員";
export const countText = (x: SpeakerRow): string =>
  [x.lessons ? `分享 ${x.lessons} 次` : "沒有教材", x.last ? `最近 ${x.last.replaceAll("-", "/")}` : "", x.photos ? `照片 ${x.photos} 張` : ""].filter(Boolean).join("・");

/** 名字裡連在一起的兩個字。 */
const pairs = (x: SpeakerRow): Set<string> => new Set([x.name, ...x.others].flatMap((t) => [...norm(t)].slice(1).map((ch, i) => [...norm(t)][i]! + ch)));
/** 可能是同一個人的：名字有兩個字連在一起一樣，越像的越前面。 */
export function alike(x: SpeakerRow, all: readonly SpeakerRow[]): SpeakerRow[] {
  const mine = pairs(x);
  const same = (y: SpeakerRow) => [...pairs(y)].filter((p) => mine.has(p)).length;
  return all
    .filter((y) => y.id !== x.id && same(y) > 0)
    .sort((a, b) => same(b) - same(a) || b.lessons - a.lessons);
}
/** 兩位各認成不同的會員：不能合併。 */
export const whyNot = (a: SpeakerRow, b: SpeakerRow): string | undefined => (a.member && b.member && a.member.id !== b.member.id ? "兩位認成了不同的會員，請先解除其中一位" : undefined);
/** 其他寫法：頓號、逗號、換行分開。 */
export const splitNames = (t: string): string[] => [...new Set(t.split(/[、，,\n]+/).map((x) => x.trim()).filter(Boolean))];
