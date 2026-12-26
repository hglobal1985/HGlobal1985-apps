/** 「可能是夫妻」的建議（後台「人 › 夫妻」）：只看表揚大會那個系列的上台名單。綁定走會員中心的 couples/bind。 */
import type { NameMatch } from "../../../../../packages/shared/src/id-api.ts";
import { adjacentPairs, type CouplePair, pairKey, type PairPage, type PairSide } from "../../../../../packages/shared/src/pairs.ts";
import type { Base } from "../../kernel/base.ts";
import type { Ctx } from "../../kernel/ctx.ts";
import { parse, rows, run } from "../../kernel/db.ts";
import { fail } from "../../kernel/http.ts";
import { get, post, type Routes } from "../../kernel/router.ts";
import { norm, uniq } from "../../shared.ts";

/** 表揚大會是哪一個系列：短網址 /Award 指到的那一個，沒有就找原本的名字。 */
const SLUG = "award";
const NAME = "安麗表揚大會";

type Skip = { key: string; names_json: string; at: string };
export async function pairsOf(b: Base): Promise<PairPage> {
  const [cat, skips] = await Promise.all([b.catalog(), rows<Skip>(b.db, "SELECT key, names_json, at FROM couple_skips ORDER BY at DESC")]);
  const slug = cat.slugs.get(SLUG);
  const series = (slug?.kind === "series" ? cat.series.get(slug.id) : undefined) ?? [...cat.series.values()].find((s) => s.name === NAME);
  const lessons = series ? series.courses.flatMap((c) => c.lessons.filter((l) => l.people.length > 1).map((l) => ({ c, l }))) : [];
  const people = new Map(lessons.flatMap(({ l }) => l.people.map((p) => [p.person.name, p.person] as const)));
  if (!people.size) return { series: series?.title ?? NAME, list: [], skipped: skips.map(shown) };
  // 誰是誰：已經連到會員的看名片有沒有配偶，其他的拿名字去問會員中心
  const linked = [...people.values()].flatMap((p) => (p.member ? [p.member] : []));
  const [cards, { list: found }] = await Promise.all([b.roster.cards(linked), b.id.call<{ list: NameMatch[] }>("names/match", { names: uniq([...people.values()].filter((p) => !p.member).map((p) => p.name)) })]);
  const side = new Map<string, PairSide & { coupled: boolean }>();
  for (const p of people.values()) {
    const m = found.find((x) => x.name === p.name);
    const card = p.member ? cards.get(p.member) : undefined;
    side.set(norm(p.name), p.member ? { name: p.name, id: p.member, registered: true, coupled: !!card?.spouse } : { name: p.name, id: m?.id ?? null, registered: !!m?.registered, coupled: !!m?.coupled });
  }
  const no = new Set(skips.map((s) => s.key));
  const got = new Map<string, CouplePair>();
  for (const { c, l } of lessons)
    for (const [x, y] of adjacentPairs(l.people.map((p) => p.person.name), (n) => no.has(pairKey(n)) || !!side.get(norm(n))?.coupled, (x1, y1) => no.has(pairKey(x1, y1)))) {
      const key = pairKey(x, y);
      const had = got.get(key);
      if (had) had.n++;
      else got.set(key, { key, a: only(side.get(norm(x))!), b: only(side.get(norm(y))!), n: 1, course: { id: c.id, title: c.title, lesson: l.title } });
    }
  return { series: series!.title, list: [...got.values()], skipped: skips.map(shown) };
}
const only = ({ name, id, registered }: PairSide): PairSide => ({ name, id, registered });
const shown = (s: Skip) => ({ key: s.key, names: parse<string[]>(s.names_json, []), at: s.at });

/** 給兩個名字＝不是夫妻；只給一個＝單身。 */
async function skip(c: Ctx): Promise<PairPage> {
  const { names } = await c.body<{ names?: unknown }>();
  const list = Array.isArray(names) ? names.filter((x): x is string => typeof x === "string" && !!norm(x)).map((x) => x.trim().slice(0, 40)) : [];
  if (!list.length || list.length > 2 || (list.length === 2 && norm(list[0]!) === norm(list[1]!))) fail(400, "bad_names", "要有名字才能記下來");
  await run(c.db, "INSERT INTO couple_skips (key, names_json, at, by_id) VALUES (?, ?, ?, ?) ON CONFLICT(key) DO NOTHING", pairKey(...list), JSON.stringify(list), c.now, c.me.id);
  return pairsOf(c);
}
async function back(c: Ctx): Promise<PairPage> {
  const { key } = await c.body<{ key?: unknown }>();
  await run(c.db, "DELETE FROM couple_skips WHERE key = ?", typeof key === "string" ? key : "");
  return pairsOf(c);
}
export const pairRoutes: Routes = [get("/members/pairs", "super", pairsOf), post("/members/pairs/skip", "super", skip), post("/members/pairs/back", "super", back)];
