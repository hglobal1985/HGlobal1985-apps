/** 人物：在看得到的課裡上過台、寰宇的人（非寰宇的只有超級管理員看得到）。 */
import type { Ctx } from "../../kernel/ctx.ts";
import { rows } from "../../kernel/db.ts";
import { ranksOf } from "../../kernel/org.ts";
import { type AskTalk, type Card, type FindPerson, inOurSystem, isListed, type StarSays } from "../../shared.ts";
import { facesFor, facesOf } from "../../kernel/faces.ts";
import { pinned, pinsOf } from "../ask/pins.ts";
import { howOf, rankBar, saidAloud } from "../ask/target.ts";
import type { CourseGate, Lesson, Person } from "../catalog/index.ts";
import { pathOf, rosterId, saysOf } from "../people/who.ts";
import { readySet } from "../speech/store.ts";

/** 這個人看得到他的哪幾堂：人物頁、找課的寰宇明星、打開以後的清單都用這一份，數字才會一樣。 */
export const starLessons = (g: CourseGate, who: readonly Person[]): Lesson[] => [...new Map(who.flatMap((p) => p.lessons).filter((l) => isListed(l.course) && g.lesson(l).see).map((l) => [l.id, l])).values()];

/** 一位上過台的人。all＝同一個人的每一種寫法（本名、英文名），p＝拿來當編號的那一個；ours＝寰宇的人。 */
export type Star = { p: Person; all: Person[]; card: Card | undefined; says: ReturnType<typeof saysOf>; path: string; pic: string | null; n: number; ours: boolean };
/**
 * 看得到他的分享的人：沒有大頭照的一律在最後面（杜杜龍 2026-12-27），再來獎銜高的在前、教材多的在前。不是寰宇的人只有超級管理員才列。
 * 獎銜不到「問 AI」那個門檻的不列，和問 AI 同一個判斷（杜杜龍 2026-12-28）。
 */
export async function starsOf(c: Ctx): Promise<Star[]> {
  const [cat, g, reach, ranks, faces, low] = await Promise.all([c.catalog(), c.gate(), c.reach(), ranksOf(c), facesOf(c), rankBar(c)]);
  const list = [...cat.people.values()].filter((p) => starLessons(g, [p]).length);
  const cards = await c.roster.cards(list.map(rosterId));
  const by = new Map<string, { card: Card | undefined; all: Person[] }>();
  for (const p of list) {
    const card = cards.get(rosterId(p));
    if (!inOurSystem(card) && !reach.all) continue;
    const key = card?.id ?? p.id;
    by.set(key, { card, all: [...(by.get(key)?.all ?? []), p] });
  }
  const out = [...by.values()].filter(({ card, all }) => !low(card, all)).map(({ card, all }): Star => {
    const p = all[0]!;
    return { p, all, card, says: saysOf(card, p, ranks), path: pathOf(card, p), pic: facesFor(faces, card ?? null, p.id)[0] ?? null, n: starLessons(g, all).length, ours: inOurSystem(card) };
  });
  return out.sort((a, b) => Number(b.ours) - Number(a.ours) || Number(!!b.pic) - Number(!!a.pic) || b.says.rankLevel - a.says.rankLevel || b.n - a.n || a.says.name.localeCompare(b.says.name, "zh-Hant"));
}

/** 找課的格子和打開以後都用這一份：獎章、傳統職業、是不是創辦人。 */
export const starSays = ({ card, says }: Pick<Star, "card" | "says">): StarSays => ({ badge: says.badge, rank: says.rankName ?? "", jobs: says.titles, ...(card?.founder ? { first: true as const } : {}) });

/** GET /find/people */
export async function findPeople(c: Ctx): Promise<{ items: FindPerson[] }> {
  const me = c.viewer;
  const [stars, g, ready, how, mine] = await Promise.all([
    starsOf(c), c.gate(), readySet(c), howOf(c),
    me ? rows<{ t: string }>(c.db, "SELECT target_id AS t FROM follows WHERE member_id = ? AND kind = 'channel'", me.id) : [],
  ]);
  const follow = new Set(mine.map((r) => r.t));
  const [cat, pins] = await Promise.all([c.catalog(), me ? pinsOf(c, me.id) : new Map<string, string>()]);
  return {
    items: pinned(cat, stars.map(({ p, all, card, says, path, pic, n, ours }) => ({
      id: p.id, name: says.name, path, pic: pic ? { src: pic } : null, rank: says.rankName ?? "", badge: says.badge, center: card?.center?.name ?? "", titles: says.titles,
      lessons: n, followed: !!card && follow.has(card.id), near: !!card?.center && card.center.id === me?.center?.id, outside: !ours, ask: all.some((x) => !x.askOff && saidAloud(g, ready, [x], how).open.length > 0), ...(card?.founder ? { first: true as const } : {}),
    })), pins),
  };
}

/** 聊天「AI」那一類（杜杜龍 2026-12-28「把所有 AI 的人物都集中放在裡面」）：我問過的在前，再來是其他每一位現在就可以問的，順序和寰宇明星一樣。 */
export async function askAll(c: Ctx, mine: readonly AskTalk[]): Promise<AskTalk[]> {
  const [stars, g, ready, how] = await Promise.all([starsOf(c), c.gate(), readySet(c), howOf(c)]);
  const had = new Set(mine.map((x) => x.id));
  const more = stars.filter(({ all }) => !all.some((x) => had.has(x.id) || x.askOff) && saidAloud(g, ready, all, how).open.length > 0);
  return [...mine, ...more.map(({ p, card, says, pic }): AskTalk => ({ id: p.id, face: { id: card?.id ?? p.id, name: says.name, avatar: card?.avatar ?? pic }, ...(says.rankName ? { rank: says.rankName } : {}), text: "", at: "", ...(card?.founder ? { first: true as const } : {}) }))];
}
