/** 一對夫妻：清單和一個人的頁拿到的樣子不一樣，在這裡變成同一種。 */
import type { Couple, ProfileView } from "@shared/id-api.ts";

export type Half = { id: string; name: string; short: string | null; /** 對外的會員編號。 */ code?: string | null };
export type Pair = { people: [Half, Half]; first: string; mode: "shared" | "separate"; /** 自己取的稱呼。 */ label: string | null; since: string | null };

export function pairOfProfile(p: ProfileView): Pair | null {
  const m = p.couple;
  if (!m) return null;
  // 對方的短名這裡看不到：另外不動它就好
  return { people: [{ id: p.id, name: p.name, short: m.short, code: m.codes?.me }, { id: m.id, name: m.name, short: null, code: m.codes?.mate }], first: m.first ?? p.id, mode: m.mode, label: m.label, since: m.since };
}
export function pairOfCouple(c: Couple): Pair | null {
  const [a, b] = c.people;
  if (!a || !b) return null;
  return { people: [{ id: a.id, name: a.name, short: a.short, code: a.code }, { id: b.id, name: b.name, short: b.short, code: b.code }], first: c.first ?? a.id, mode: c.mode, label: c.custom, since: c.at };
}
/** 名單上會寫成什麼樣子。 */
export function together(p: Pick<Pair, "people" | "first" | "label">): string {
  if (p.label?.trim()) return p.label.trim();
  const [a, b] = p.people;
  return (p.first === b.id ? [b, a] : [a, b]).map((x) => x.short?.trim() || x.name).join("&");
}
