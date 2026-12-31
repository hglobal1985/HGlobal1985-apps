/**
 * 上台的人的名片和夫妻。夫妻只有會員中心一份（後台「人 › 夫妻」），這裡只是去問，不另外記。
 * 還沒註冊的人也查得到：上台的人和人名簿平常用同一個編號（rosterId）；後來才加進人名簿、編號不一樣的，用一模一樣而且只有一位的名字對。
 */
import type { Base } from "../../kernel/base.ts";
import type { NameMatch } from "../../../../../packages/shared/src/id-api.ts";
import { type Card, twDay, uniq } from "../../shared.ts";
import type { Catalog, Person } from "../catalog/index.ts";
import { rosterId } from "./who.ts";

/** 和別人一起上台、還沒認成會員的人 → 人名簿裡的編號。一天重新對一次，課程改過也會重對。 */
const bookIds = (b: Base, cat: Catalog): Promise<Record<string, string>> =>
  b.snapshot(`book-ids:${twDay(b.ms)}`, ["catalog"], async () => {
    const free = uniq([...cat.lessons.values()].flatMap((l) => (l.people.length > 1 ? l.people.map((x) => x.person) : []))).filter((p) => !p.member);
    const known = await b.roster.cards(free.map((p) => p.id));
    const lost = free.filter((p) => !known.has(p.id));
    if (!lost.length) return {};
    const { list } = await b.id.call<{ list: NameMatch[] }>("names/match", { names: uniq(lost.map((p) => p.name)).slice(0, 500) });
    const by = new Map(list.flatMap((x) => (x.id ? [[x.name, x.id] as const] : [])));
    return Object.fromEntries(lost.flatMap((p) => (by.has(p.name) ? [[p.id, by.get(p.name)!]] : [])));
  });

export type Mates = { /** 人物編號 → 名片（會員中心沒回答是空的）。 */ cards: ReadonlyMap<string, Card>; /** 人物編號 → 也在這批人裡的另一半。 */ spouse: ReadonlyMap<string, string> };
export async function matesOf(b: Base, cat: Catalog, people: readonly Person[]): Promise<Mates> {
  const none: Mates = { cards: new Map(), spouse: new Map() };
  if (!people.length) return none;
  const book = people.length > 1 ? await bookIds(b, cat).catch((e: unknown) => (console.error("對不到人名簿：", (e as Error).message), {} as Record<string, string>)) : {};
  const idOf = (p: Person): string => book[p.id] ?? rosterId(p);
  const got = await b.roster.cards(people.map(idOf)).catch(() => null);
  if (!got) return none;
  const person = new Map(people.map((p) => [idOf(p), p.id]));
  const card = (p: Person): Card | undefined => got.get(idOf(p));
  return {
    cards: new Map(people.flatMap((p) => (card(p) ? [[p.id, card(p)!] as const] : []))),
    spouse: new Map(people.flatMap((p) => {
      const mate = person.get(card(p)?.spouse ?? "");
      return mate && mate !== p.id ? [[p.id, mate] as const] : [];
    })),
  };
}
