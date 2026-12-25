/** 人物：在看得到的課裡上過台、寰宇的人（非寰宇的只有超級管理員看得到）。 */
import type { Ctx } from "../../kernel/ctx.ts";
import { rows, st } from "../../kernel/db.ts";
import { ranksOf } from "../../kernel/org.ts";
import type { FindPerson } from "../../shared.ts";
import { type Person, pubUrl } from "../catalog/index.ts";

/** 沒對到會員的人，獎銜和職稱用最近一次上台時寫的。 */
function lastSaid(p: Person): { rank: string; title: string } {
  const day = (l: Person["lessons"][number]) => l.on ?? l.course.starts ?? "";
  const list = [...p.lessons].sort((a, b) => day(b).localeCompare(day(a))).flatMap((l) => l.people.filter((x) => x.person === p));
  return { rank: list.find((x) => x.rank && x.rank !== "none")?.rank ?? "", title: list.find((x) => x.title)?.title ?? "" };
}
/** GET /find/people */
export async function findPeople(c: Ctx): Promise<{ items: FindPerson[] }> {
  const me = c.viewer;
  const [cat, g, reach, ranks, mine] = await Promise.all([
    c.catalog(), c.gate(), c.reach(), ranksOf(c),
    me ? rows<{ t: string }>(c.db, "SELECT target_id AS t FROM follows WHERE member_id = ? AND kind = 'channel'", me.id) : [],
  ]);
  const list = [...cat.people.values()].flatMap((p) => {
    const n = new Set(p.lessons.filter((l) => l.course.status === "published" && g.lesson(l).see).map((l) => l.id)).size;
    return n ? [{ p, n }] : [];
  });
  const cards = await c.roster.cards(list.map((x) => x.p.member));
  const level = new Map(ranks.map((r) => [r.code, r.level]));
  const follow = new Set(mine.map((r) => r.t));
  const out = new Map<string, FindPerson & { level: number }>();
  for (const { p, n } of list) {
    const card = p.member ? cards.get(p.member) : undefined;
    const ours = !!card?.system?.includes("寰宇");
    if (!ours && !reach.all) continue;
    // 同一位會員有兩種寫法（本名、暱稱）時只列一次。
    const key = card?.id ?? p.id;
    const had = out.get(key);
    if (had) {
      had.lessons += n;
      continue;
    }
    const said = lastSaid(p);
    const photo = p.photos[0];
    out.set(key, {
      id: p.id, // 會員沒填本名時會寫成「（未填本名）」：用教材上寫的名字。
      name: card && !card.name.startsWith("（") ? card.name : p.name, path: card?.code ? `/${card.code}` : `/person/${p.id}`,
      pic: card?.avatar ? { src: card.avatar } : photo ? { src: pubUrl(photo.key, photo.ver) } : null,
      rank: card?.rankName ?? (said.rank ? g.rankName(said.rank) : ""), badge: card?.badge ?? null,
      center: card?.center?.name ?? "", titles: card?.titles.length ? card.titles : said.title.split(/[、,，]/).map((t) => t.trim()).filter(Boolean),
      lessons: n, followed: !!card && follow.has(card.id), near: !!card?.center && card.center.id === me?.center?.id, outside: !ours,
      level: card?.rankLevel ?? level.get(said.rank) ?? 0,
    });
  }
  const items = [...out.values()].sort((a, b) => Number(a.outside) - Number(b.outside) || b.level - a.level || b.lessons - a.lessons || a.name.localeCompare(b.name, "zh-Hant"));
  return { items: items.map(({ level: _level, ...x }) => x) };
}
