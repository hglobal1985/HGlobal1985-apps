/** 編輯畫面的選單：系列、品牌、分類、中心、獎銜、上台的人。一次拿齊，打字時在畫面上直接篩。 */
import { type CardPick, type PersonPick, type StudioOptions, norm } from "../../shared.ts";
import type { Ctx } from "../../kernel/ctx.ts";
import { rows } from "../../kernel/db.ts";
import { fail } from "../../kernel/http.ts";
import { coverOf, pubUrl } from "../catalog/cards.ts";
import type { Catalog } from "../catalog/types.ts";
import { deskOf } from "./rules.ts";

/** 出現越多次的排越前面。 */
const common = (list: readonly string[], max: number): string[] => {
  const n = new Map<string, number>();
  for (const x of list) if (x) n.set(x, (n.get(x) ?? 0) + 1);
  return [...n].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "zh-Hant")).slice(0, max).map(([x]) => x);
};
export async function options(c: Ctx): Promise<StudioOptions> {
  const { cat, reach, units, ranks } = await deskOf(c);
  if (!reach.any && !cat.speakers.has(c.me.id)) return fail(403, "forbidden", "你沒有編輯課程的權限");
  return {
    series: [...cat.series.values()].map((s) => ({ id: s.id, name: s.name, title: s.title, head: s.courses.find((x) => x.status !== "archived")?.head ?? "courses", lists: s.courses.length > 0 && s.courses.every((x) => x.kind === "list"), count: s.courses.length, pic: coverOf(s.art) })),
    brands: [...cat.brands.values()].map((b) => ({ id: b.id, name: b.name, cats: b.cats })),
    cats: common([...cat.list.flatMap((x) => x.cats), ...[...cat.blocks.values()].flatMap((b) => b.cats)], 200),
    locations: common(cat.list.map((x) => x.location), 100),
    units: units.filter((u) => u.active).map((u) => ({ id: u.id, name: u.name })),
    ranks: ranks.map((r) => ({ code: r.code, name: r.name })),
    people: await speakersOf(c, cat),
  };
}

/** 上台分享過的人：獎銜、職稱帶最近的（會員照名冊，不是會員照上次填的）。 */
async function speakersOf(c: Ctx, cat: Catalog): Promise<PersonPick[]> {
  const list = [...cat.people.values()].filter((p) => p.lessons.length || p.member);
  const [saved, cards] = await Promise.all([
    rows<{ id: string; rank: string; title: string }>(c.db, "SELECT id, rank, title FROM people"),
    c.roster.cards(list.flatMap((p) => (p.member ? [p.member] : []))).catch(() => new Map()),
  ]);
  const had = new Map(saved.map((r) => [r.id, r]));
  return list
    .map((p): PersonPick => {
      const card = p.member ? cards.get(p.member) : undefined;
      const photo = p.photos[0];
      return { id: p.id, name: p.name, role: "speaker", rank: card?.rank ?? had.get(p.id)?.rank ?? "", title: had.get(p.id)?.title ?? "", face: false, pic: card?.avatar ?? (photo ? pubUrl(photo.key, photo.ver) : null), center: card?.center?.name ?? "", count: p.lessons.length, linked: !!p.member };
    })
    .sort((a, b) => b.count - a.count);
}
/** 名冊上還沒分享過的會員（打兩個字以上才找）。 */
export async function findPeople(c: Ctx): Promise<{ items: PersonPick[] }> {
  if (!(await c.reach()).any) return fail(403, "forbidden", "你沒有編輯課程的權限");
  const text = (c.q("q") ?? "").trim();
  if ([...norm(text)].length < 2) return { items: [] };
  const [cat, list] = await Promise.all([c.catalog(), c.roster.people({ text, limit: 20 })]);
  return { items: list.filter((x) => !cat.speakers.has(x.id)).map((x): PersonPick => ({ id: "", name: x.name, member: x.id, role: "speaker", rank: x.rank ?? "", title: x.titles[0] ?? "", face: false, pic: x.avatar, center: x.center?.name ?? "", count: 0, linked: true })) };
}
/** 挑別張卡：把區塊連過來（for=link），或把教材搬過去。 */
export async function cardPicks(c: Ctx): Promise<{ items: CardPick[] }> {
  const { cat, reach } = await deskOf(c);
  const link = c.q("for") === "link";
  const list = cat.list.filter((x) => x.status !== "archived" && (link ? reach.any && x.status === "published" : reach.materials(x)));
  return { items: list.map((x): CardPick => ({ id: x.id, title: x.title, path: x.path, series: x.series?.title ?? "", starts: x.starts, blocks: x.blocks.map((b) => ({ id: b.id, title: b.title, count: b.lessons.length, linked: !!b.link })) })) };
}
