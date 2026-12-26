/** 人物：在看得到的課裡上過台、寰宇的人（非寰宇的只有超級管理員看得到）。 */
import type { Ctx } from "../../kernel/ctx.ts";
import { rows } from "../../kernel/db.ts";
import { ranksOf } from "../../kernel/org.ts";
import { type FindPerson, inOurSystem, isListed } from "../../shared.ts";
import { facesFor, facesOf } from "../../kernel/faces.ts";
import { saidAloud } from "../ask/target.ts";
import { pathOf, rosterId, saysOf } from "../people/who.ts";
import { readySet } from "../speech/store.ts";

/** GET /find/people */
export async function findPeople(c: Ctx): Promise<{ items: FindPerson[] }> {
  const me = c.viewer;
  const [cat, g, reach, ranks, faces, ready, mine] = await Promise.all([
    c.catalog(), c.gate(), c.reach(), ranksOf(c), facesOf(c), readySet(c),
    me ? rows<{ t: string }>(c.db, "SELECT target_id AS t FROM follows WHERE member_id = ? AND kind = 'channel'", me.id) : [],
  ]);
  const list = [...cat.people.values()].flatMap((p) => {
    const n = new Set(p.lessons.filter((l) => isListed(l.course) && g.lesson(l).see).map((l) => l.id)).size;
    return n ? [{ p, n }] : [];
  });
  const cards = await c.roster.cards(list.map((x) => rosterId(x.p)));
  const follow = new Set(mine.map((r) => r.t));
  const out = new Map<string, FindPerson & { level: number }>();
  for (const { p, n } of list) {
    const card = cards.get(rosterId(p));
    const ours = inOurSystem(card);
    if (!ours && !reach.all) continue;
    // 同一個人有兩種寫法（本名、英文名）時只列一次。
    const key = card?.id ?? p.id;
    const ask = !p.askOff && saidAloud(g, ready, [p]).open.length > 0;
    const had = out.get(key);
    if (had) {
      had.lessons += n;
      had.ask ||= ask;
      continue;
    }
    const says = saysOf(card, p, ranks);
    const [pic] = facesFor(faces, card ?? null, p.id);
    out.set(key, {
      id: p.id, name: says.name, path: pathOf(card, p), pic: pic ? { src: pic } : null, rank: says.rankName ?? "", badge: says.badge, center: card?.center?.name ?? "", titles: says.titles,
      lessons: n, followed: !!card && follow.has(card.id), near: !!card?.center && card.center.id === me?.center?.id, outside: !ours, ask, level: says.rankLevel,
    });
  }
  const items = [...out.values()].sort((a, b) => Number(a.outside) - Number(b.outside) || b.level - a.level || b.lessons - a.lessons || a.name.localeCompare(b.name, "zh-Hant"));
  return { items: items.map(({ level: _level, ...x }) => x) };
}
