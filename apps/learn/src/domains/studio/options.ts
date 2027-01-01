/** 編輯畫面的選單：系列、品牌、分類、中心、獎銜、上台的人。一次拿齊，打字時在畫面上直接篩。 */
import { type CardPick, type HostUnit, inOurSystem, type Unit, type PersonPick, type StudioOptions, downloadLabel, downloadRule, fitJobs, titlesOf, norm } from "../../shared.ts";
import type { Ctx } from "../../kernel/ctx.ts";
import { faceOf, facesOf } from "../../kernel/faces.ts";
import { fail } from "../../kernel/http.ts";
import { coverOf } from "../catalog/cards.ts";
import type { Catalog } from "../catalog/types.ts";
import { belongOf } from "../catalog/where.ts";
import { allTags } from "../depot/tags.ts";
import { rosterId } from "../people/who.ts";
import { deskOf } from "./rules.ts";

/** 出現越多次的排越前面。 */
const common = (list: readonly string[], max: number): string[] => {
  const n = new Map<string, number>();
  for (const x of list) if (x) n.set(x, (n.get(x) ?? 0) + 1);
  return [...n].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "zh-Hant")).slice(0, max).map(([x]) => x);
};
/** 主辦單位可以選的，照系統分組；系統自己也可以選（整個系統）。 */
function hostUnits(units: readonly Unit[]): HostUnit[] {
  const live = units.filter((u) => u.active && u.kind !== "group");
  const systems = live.filter((u) => u.kind === "system");
  const ours = systems.find((s) => inOurSystem({ system: s.name }));
  const of = (u: Unit): string => systems.find((s) => s.id === u.parent)?.name ?? ours?.name ?? "";
  const groups = [...new Set([...(ours ? [ours] : []), ...systems])];
  const rest = live.filter((u) => u.kind !== "system");
  return [...groups.flatMap((s) => [{ id: s.id, name: s.name, group: s.name, whole: true as const }, ...rest.filter((u) => of(u) === s.name).map((u) => ({ id: u.id, name: u.name, group: s.name }))]), ...rest.filter((u) => !of(u)).map((u) => ({ id: u.id, name: u.name }))];
}
export async function options(c: Ctx): Promise<StudioOptions> {
  const [{ cat, reach, units, ranks }, tags, { who }] = await Promise.all([deskOf(c), allTags(c), c.settings("downloads")]);
  if (!reach.any && !cat.speakers.has(c.me.id)) return fail(403, "forbidden", "你沒有編輯課程的權限");
  return {
    series: [...cat.series.values()].map((s) => ({ id: s.id, name: s.name, title: s.title, slug: s.slug ?? "", head: s.courses.find((x) => x.status !== "archived")?.head ?? "courses", lists: s.courses.length > 0 && s.courses.every((x) => x.kind === "list"), count: s.courses.length, last: s.courses.reduce((a, x) => (x.createdAt > a ? x.createdAt : a), "").slice(0, 10) || null, pic: coverOf(s.art), rules: s.rules })),
    brands: [...cat.brands.values()].map((b) => ({ id: b.id, name: b.name, cats: b.cats })),
    cats: common([...cat.list.flatMap((x) => x.cats), ...[...cat.blocks.values()].flatMap((b) => b.cats), ...tags.list.flatMap((t) => (t.kind === "cat" ? t.name : []))], 200),
    locations: common(cat.list.map((x) => x.place), 100),
    units: hostUnits(units),
    ranks: ranks.map((r) => ({ code: r.code, name: r.name, level: r.level })),
    download: downloadLabel(downloadRule("", who, ranks)),
    people: await speakersOf(c, cat),
  };
}

/** 上台分享過的人：獎銜、傳統職業帶最近的（會員照名冊，不是會員照上次填的）。 */
async function speakersOf(c: Ctx, cat: Catalog): Promise<PersonPick[]> {
  const list = [...cat.people.values()].filter((p) => p.lessons.length || p.member);
  const [faces, cards] = await Promise.all([facesOf(c), c.roster.cards(list.map(rosterId)).catch(() => new Map())]);
  return list
    .map((p): PersonPick => {
      const card = cards.get(rosterId(p));
      // 是會員的：獎銜、傳統職業都帶會員中心現在的（杜杜龍 2026-12-30）；沒有填的才用上次上台填的。
      // 還沒註冊的人沒有會員資料，登記的是「上台的人」那一份：一樣要認得，拿掉時才會先問（杜杜龍 2026-12-31）。
      const jobs = p.member ? (card?.titles ?? []) : titlesOf(p.title);
      return { id: p.id, name: p.name, role: "speaker", who: p.member, jobs, rank: card?.rank ?? p.rank, title: fitJobs(jobs) || p.title, face: false, pic: faceOf(faces, card, p.id), center: card?.center?.name ?? "", count: p.lessons.length, linked: !!p.member };
    })
    .sort((a, b) => b.count - a.count);
}
/** 名冊上還沒分享過的會員（打兩個字以上才找）。 */
export async function findPeople(c: Ctx): Promise<{ items: PersonPick[] }> {
  if (!(await c.reach()).any) return fail(403, "forbidden", "你沒有編輯課程的權限");
  const text = (c.q("q") ?? "").trim();
  if ([...norm(text)].length < 2) return { items: [] };
  const [cat, list] = await Promise.all([c.catalog(), c.roster.people({ text, limit: 20 })]);
  return { items: list.filter((x) => !cat.speakers.has(x.id) && !cat.people.has(x.id)).map((x): PersonPick => ({ id: "", name: x.name, member: x.id, role: "speaker", who: x.id, jobs: x.titles, rank: x.rank ?? "", title: fitJobs(x.titles), face: false, pic: x.avatar, center: x.center?.name ?? "", count: 0, linked: true })) };
}
/** 挑別張卡：把區塊連過來（for=link），或把教材搬過去。 */
export async function cardPicks(c: Ctx): Promise<{ items: CardPick[] }> {
  const [{ cat, reach }, g] = await Promise.all([deskOf(c), c.gate()]);
  const link = c.q("for") === "link";
  // 從中心頁按「重播」的＋：只列這個中心主辦的。
  const unit = c.q("unit");
  // 連結只能連上架的；別人的卡要自己看得到才列（只給別的中心看的、私密連結的，不把名稱說出去）。
  const list = cat.list.filter((x) => x.status !== "archived" && (!unit || x.hosts.some((h) => h.unit === unit)) && (link ? reach.any && x.status === "published" && (reach.materials(x) || g.course(x).see) : reach.materials(x)));
  return { items: list.map((x): CardPick => ({ id: x.id, title: x.title, path: x.path, series: belongOf(x), starts: x.starts, blocks: x.blocks.map((b) => ({ id: b.id, title: b.title, count: b.lessons.length, linked: !!b.link })) })) };
}
