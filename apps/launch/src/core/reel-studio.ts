/** 短影音推薦後台的資料（杜杜龍 2026-12-22，規則見 docs/rules/reels-recommend.md）：影片清單、標籤、試滑、單支影片的標籤。 */
import { cleanRec, groupOf, planOf, tagKind, tagsLabel, type RecDoc, type RecLogRow, type RecStudio, type RecTagInfo, type RecTry, type RecVideoDetail, type RecVideoRow, type RecVideoTag, type RecWho } from "../contract/reel-rec.ts";
import { fail, type Ctx } from "./base.ts";
import { pubUrl } from "./course-admin.ts";
import { keywordMap, loadRec, tagsOf } from "./reel-rec.ts";
import { kwLines, kwProgress } from "./reel-keywords.ts";
import { asSpace, candidates, diversify, featsOf, loadReelsSettings, naturalVideos, recMix, ytPoster, zoneMeta, zoneWeights, type Candidates, type LessonRow } from "./reels.ts";
import { rankFeed, seeded } from "./space.ts";

export const posterOf = (l: LessonRow): string | null => (l.poster_key ? pubUrl(l.poster_key, l.art_version) : l.cover_key ? pubUrl(l.cover_key, l.art_version) : l.frame_key ? pubUrl(l.frame_key, 0) : l.media_type === "youtube" ? ytPoster(l.media_ref) : null);

type World = { cand: Candidates; kw: Map<string, string[]>; videos: RecVideoRow[]; tags: RecTagInfo[]; s: Awaited<ReturnType<typeof loadReelsSettings>> };
/** 目前短影音會用到的影片（含標籤、平常每 100 支出現幾次）與全部標籤。 */
export async function loadWorld(ctx: Ctx): Promise<World> {
  const [cand, kw, s, brands] = await Promise.all([
    candidates(ctx),
    keywordMap(ctx.db),
    loadReelsSettings(ctx.db),
    ctx.db.prepare("SELECT id, name FROM brand_logos").all<{ id: string; name: string }>().then((r) => new Map(r.results.map((b) => [b.id, b.name]))),
  ]);
  const by = new Map(cand.lessons.map((l) => [l.id, l]));
  const videos = naturalVideos(cand, s, kw).map((v): RecVideoRow => {
    const l = by.get(v.id)!;
    return { ...v, w: Math.round(v.w * 1000) / 1000, t: l.title, c: cand.courses.get(l.course_id)!.title, p: posterOf(l) };
  });
  const count = new Map<string, number>();
  for (const v of videos) for (const t of v.tags) count.set(t, (count.get(t) ?? 0) + 1);
  const tags = [...count].map(([key, n]) => ({ key, label: tagsLabel(key, brands), count: n })).filter((t) => t.label).sort((a, b) => b.count - a.count || a.label.localeCompare(b.label, "zh-Hant"));
  return { cand, kw, videos, tags, s };
}

export async function loadStudio(ctx: Ctx): Promise<RecStudio> {
  const [w, doc, log, people, kw] = await Promise.all([loadWorld(ctx), loadRec(ctx.db), recLog(ctx), peopleOf(ctx), kwProgress(ctx.db)]);
  return { doc, videos: w.videos, tags: w.tags, log, people, kw };
}
export const recLog = (ctx: Ctx): Promise<RecLogRow[]> => ctx.db.prepare("SELECT id, at, by_name AS by, text FROM reel_rec_log ORDER BY id DESC LIMIT 60").all<RecLogRow>().then((r) => r.results);
async function peopleOf(ctx: Ctx): Promise<Record<RecWho, number>> {
  const r = await ctx.db.prepare("SELECT SUM(identity = 'non_amway') AS non, SUM(identity = 'consumer') AS con, SUM(identity = 'business') AS biz FROM member_hglobal").first<Record<RecWho, number | null>>();
  return { non: r?.non ?? 0, con: r?.con ?? 0, biz: r?.biz ?? 0 };
}

/** 試滑看看：照送來的設定（可以是還沒存的草稿），用真的推薦程式排出 100 支，並說明每一支為什麼出現。 */
export async function tryFeed(ctx: Ctx, raw: unknown, who: RecWho, seed: number): Promise<RecTry> {
  const doc = cleanRec(raw);
  const w = await loadWorld(ctx);
  const plan = planOf(doc, who, w.videos);
  const mix = await recMix(ctx, w.s, w.cand, doc, who, w.kw, Object.fromEntries(plan.rows.map((r) => [r.group.id, r.n])));
  const lessons = mix?.lessons ?? w.cand.lessons;
  const now = Date.now();
  const likes = new Map((await ctx.db.prepare("SELECT lesson_id AS id, COUNT(*) AS n FROM lesson_likes GROUP BY lesson_id").all<{ id: string; n: number }>()).results.map((x) => [x.id, x.n]));
  const ranked = rankFeed(asSpace(w.s), [...featsOf(lessons, w.cand.courses, likes).values()], new Map(), { now, rand: seeded(seed), seen: new Set() });
  const order = mix
    ? diversify(ranked, mix.meta, new Set(), { ...w.s, zoneRotate: 1, exact: true }, seeded(seed ^ 0x5bd1e995), 100, mix.zoneW)
    : diversify(ranked, zoneMeta(lessons, w.cand.courses, w.cand.paths, w.cand.tune), new Set(), w.s, seeded(seed ^ 0x5bd1e995), 100, zoneWeights(w.cand.tune));
  const row = new Map(w.videos.map((v) => [v.id, v]));
  const rows = new Map(plan.rows.map((r) => [r.group.id, r]));
  return {
    items: order.map((id) => {
      const v = row.get(id)!;
      const r = rows.get(groupOf(doc, v.tags).id)!;
      const why = !r.set ? `${r.group.name}・平常的量` : r.n > r.base ? `${r.group.name}・你調多了` : r.n < r.base ? `${r.group.name}・你調少了` : `${r.group.name}・你固定 ${r.n} 支`;
      return { id, t: v.t, c: v.c, p: v.p, group: r.group.id, why };
    }),
  };
}

/** 單支影片：標籤從哪裡來、AI 從哪一句看到的、三種身分各算哪一色。 */
export async function videoDetail(ctx: Ctx, id: string): Promise<RecVideoDetail> {
  const row = await ctx.db
    .prepare("SELECT l.id, l.course_id, l.title, l.media_type, l.media_ref, l.cover_key, l.poster_key, l.frame_key, COALESCE(l.art_version, 0) AS art_version, l.brand_id, l.brand_ids, l.categories, c.title AS ct, c.brand_id AS cb, c.brand_ids AS cbs, c.category AS cc, c.series AS cs FROM lessons l JOIN courses c ON c.id = l.course_id WHERE l.id = ?")
    .bind(id)
    .first<LessonRow & { ct: string; cb: string | null; cbs: string | null; cc: string | null; cs: string | null }>();
  const l = row ?? fail(404, "not_found", "找不到這支影片");
  const [k, brands] = await Promise.all([kwLines(ctx.db, id), ctx.db.prepare("SELECT id, name FROM brand_logos").all<{ id: string; name: string }>().then((r) => new Map(r.results.map((b) => [b.id, b.name])))]);
  const own = tagsOf(l, { brandId: l.cb, brandIds: (l.cbs ?? "").split(/[,、]/).map((x) => x.trim()).filter(Boolean), category: l.cc ?? "", series: l.cs });
  const tags: RecVideoTag[] = [...own.map((t): RecVideoTag => ({ key: t, label: tagsLabel(t, brands), src: tagKind(t) as "brand" | "cat" | "series" })), ...k.mine.map((m): RecVideoTag => ({ key: `kw:${m.w}`, label: m.w, src: m.src }))].filter((t) => t.label);
  return { id, t: l.title, c: l.ct, courseId: l.course_id, p: posterOf(l), tags, basis: k.basis, locked: k.locked, lines: k.lines };
}

/** 併進同義詞後，設定裡用到舊詞的那一色也一起換成新詞。 */
export function renameKwInDoc(doc: RecDoc, from: string, to: string): RecDoc | null {
  const a = `kw:${from}`, b = `kw:${to}`;
  if (!doc.groups.some((g) => g.tags.includes(a))) return null;
  return { ...doc, groups: doc.groups.map((g) => ({ ...g, tags: [...new Set(g.tags.map((t) => (t === a ? b : t)))] })) };
}
