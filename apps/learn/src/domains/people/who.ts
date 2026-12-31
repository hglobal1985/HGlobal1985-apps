/** 上台的人和名冊怎麼對：認過的用會員編號；還沒加入的，上台的人和人名簿用同一個編號。 */
import { type Card, type RankStep, titlesOf } from "../../shared.ts";
import { type Catalog, type Person, slugKey } from "../catalog/index.ts";

/** 去名冊問這一位要用哪個編號。名冊沒有這個人就查不到，照教材上寫的顯示。 */
export const rosterId = (p: Person): string => p.member ?? p.id;
/** 人物編號、網址代碼（speaker001），或已經合併掉的舊編號 → 現在的那一位。 */
export function personOf(cat: Catalog, id: string): Person | undefined {
  const s = cat.people.has(id) ? undefined : cat.slugs.get(slugKey(id));
  return cat.people.get(s?.kind === "person" ? s.id : id);
}
/** 同一個人在教材上的每一種寫法（認成同一位的都算）；給人物編號或會員編號都可以。沒有上過台是空的。 */
export function allOf(cat: Catalog, id: string): Person[] {
  const p = personOf(cat, id);
  const key = p ? rosterId(p) : id;
  return [...new Set([p, cat.people.get(key), ...(cat.speakers.get(key) ?? [])])].filter((x) => x !== undefined);
}
const dayOf = (l: Person["lessons"][number]): string => l.on ?? l.course.starts ?? "";
/** 最近一次上台時寫的獎銜、傳統職業。 */
function lastSaid(p: Person): { rank: string; titles: string[] } {
  const list = [...p.lessons].sort((a, b) => dayOf(b).localeCompare(dayOf(a))).flatMap((l) => l.people.filter((x) => x.person === p));
  return {
    rank: list.find((x) => x.rank && x.rank !== "none")?.rank ?? "",
    titles: (list.find((x) => x.title)?.title ?? "").split(/[、,，]/).map((t) => t.trim()).filter(Boolean),
  };
}
/** 個人頁的網址：會員代碼 > speaker001 > 人物編號。 */
export const pathOf = (card: Pick<Card, "id" | "code"> | null | undefined, p: Person | null | undefined): string => (card?.code ? `/${card.code}` : p?.code ? `/${p.code}` : `/person/${p?.id ?? card?.id}`);
/** 會員還沒填本名（名冊給的是登入帳號的名稱）：上過台的用教材上寫的名字。 */
export const nameFor = (card: Pick<Card, "name" | "noName"> | null | undefined, p: Person | null | undefined): string => (card && !(p && card.noName) ? card.name : (p?.name ?? ""));

/** 給大家看的名片：只有名字，不說那是不是本名。 */
export const openCard = ({ noName: _, ...card }: Card): Card => card;
/** 這個人怎麼寫：會員照名冊；還沒加入的，名冊沒有寫的獎銜、傳統職業補上他最近一次上台時寫的，再沒有就用「上台的人」登記的（只拿掉那一場的職業，別的地方照舊）。 */
export function saysOf(card: Card | null | undefined, p: Person | null, ranks: readonly RankStep[]): Pick<Card, "name" | "rank" | "rankName" | "rankLevel" | "badge" | "titles"> {
  const said = p && !card?.registered ? lastSaid(p) : null;
  const at = said && !card?.rank ? ranks.find((r) => r.code === said.rank) : undefined;
  return {
    name: nameFor(card, p), titles: said && !card?.titles.length ? (said.titles.length ? said.titles : titlesOf(p!.title)) : (card?.titles ?? []),
    ...(at ? { rank: at.code, rankName: at.name, rankLevel: at.level, badge: at.badge } : { rank: card?.rank ?? null, rankName: card?.rankName ?? null, rankLevel: card?.rankLevel ?? 0, badge: card?.badge ?? null }),
  };
}
