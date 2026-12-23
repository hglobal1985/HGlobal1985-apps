/**
 * 首頁短影音：影片寬高比與播放頻率（杜杜龍 2026-12-22，規則見 docs/rules/reels-home.md）。
 * - mediaRatios：YouTube 先用 Data API 的 player 尺寸（直式的一般影片也認得），沒有金鑰或查不到再用 oEmbed、Mux 用資產的 aspect_ratio；查到就存進 media_aspects，下次直接用。
 * - 播放頻率：reel_weights 存「專區／系列／課程／區塊」各自的倍數（沒有＝1）；一支影片的機會＝四層相乘，0＝不出現。
 */
import { cleanReelTune, UNCATEGORIZED, type ReelTuneNode, type ReelTuneScope, type ReelTuneSet } from "../contract.ts";
import type { D1Database } from "../d1.ts";
import { muxGetJson } from "../mux.ts";
import type { Ctx } from "./base.ts";
import { mediaKind } from "../contract/ganjing.ts";
import { loadGj } from "./ganjing.ts";

type Fetcher = (url: string, init?: RequestInit) => Promise<Response>;
let aspectFetch: Fetcher = (u, i) => fetch(u, i);
/** 測試用：換掉查寬高比用的 fetch。 */
export function setAspectFetch(f: Fetcher): void {
  aspectFetch = f;
}
let muxAspect = async (ctx: Ctx, ref: string): Promise<number | null> => {
  const p = (await muxGetJson(ctx.env, `/video/v1/playback-ids/${encodeURIComponent(ref)}`)) as { data?: { object?: { type?: string; id?: string } } };
  const id = p?.data?.object?.type === "asset" ? p.data.object.id : null;
  if (!id) return null;
  const a = (await muxGetJson(ctx.env, `/video/v1/assets/${encodeURIComponent(id)}`)) as { data?: { aspect_ratio?: string } };
  const m = /^(\d+(?:\.\d+)?):(\d+(?:\.\d+)?)$/.exec(a?.data?.aspect_ratio ?? "");
  return m ? Number(m[1]) / Number(m[2]) : null;
};
/** 測試用：換掉查 Mux 寬高比的方法。 */
export function setMuxAspect(f: typeof muxAspect): void {
  muxAspect = f;
}

async function ytAspect(id: string): Promise<number | null> {
  const res = await aspectFetch(`https://www.youtube.com/oembed?url=${encodeURIComponent(`https://www.youtube.com/shorts/${id}`)}&format=json`, { signal: AbortSignal.timeout(2500) });
  if (!res.ok) return null;
  const j = (await res.json()) as { width?: number; height?: number };
  return j.width && j.height ? j.width / j.height : null;
}

/**
 * YouTube 真正的寬高比（杜杜龍 2026-12-22 回報：直式影片用一般影片上傳、不是 Shorts 時，oEmbed 一律回 16:9，畫面被錯切成方形）：
 * 用 YouTube Data API 的 player（給 maxWidth 時 embedWidth／embedHeight 照影片本身比例），一次最多 50 支、每次 1 點額度；
 * 沒有 YOUTUBE_API_KEY 或查不到的再退回 oEmbed。
 */
async function ytAspects(ids: string[], key: string | undefined): Promise<Map<string, number>> {
  const out = new Map<string, number>();
  if (key && ids.length) {
    const res = await aspectFetch(`https://www.googleapis.com/youtube/v3/videos?part=player&maxWidth=1000&id=${ids.slice(0, 50).map(encodeURIComponent).join(",")}&key=${encodeURIComponent(key)}`, { signal: AbortSignal.timeout(2500) }).catch(() => null);
    if (res?.ok) {
      const j = (await res.json().catch(() => null)) as { items?: { id: string; player?: { embedWidth?: number | string; embedHeight?: number | string } }[] } | null;
      for (const it of j?.items ?? []) {
        const w = Number(it.player?.embedWidth), h = Number(it.player?.embedHeight);
        if (w > 0 && h > 0) out.set(it.id, w / h);
      }
    }
  }
  await Promise.all(ids.filter((id) => !out.has(id)).map(async (id) => {
    const r = await ytAspect(id).catch(() => null);
    if (r) out.set(id, r);
  }));
  return out;
}

/** 這一頁影片的寬高比（寬÷高）：先查快取，沒有的當場查（最多等 2.5 秒，查不到就先 null、下次再試）。 */
export async function mediaRatios(ctx: Ctx, rows: { media_type: string; media_ref: string }[]): Promise<Map<string, number>> {
  const out = new Map<string, number>();
  const refs = [...new Set(rows.map((r) => r.media_ref).filter(Boolean))];
  if (!refs.length) return out;
  const marks = refs.map(() => "?").join(",");
  const got = await ctx.db
    .prepare(`SELECT ref, ratio, COALESCE(src, '') AS src FROM media_aspects WHERE ref IN (${marks})`)
    .bind(...refs)
    .all<{ ref: string; ratio: number; src: string }>()
    .then((r) => r.results)
    .catch(() => [] as { ref: string; ratio: number; src: string }[]);
  const typeOf = new Map(rows.map((r) => [r.media_ref, r.media_type]));
  const recheck = new Set<string>();
  for (const g of got) {
    out.set(g.ref, g.ratio);
    // 舊方法（oEmbed，src 空的）存的 YouTube 16:9 可能是直式的一般影片：重查一次（查過寫 src，不會一直重查）。
    if (typeOf.get(g.ref) === "youtube" && Math.abs(g.ratio - 16 / 9) < 0.02 && !g.src) recheck.add(g.ref);
  }
  const miss = rows.filter((r, i) => (!out.has(r.media_ref) || recheck.has(r.media_ref)) && rows.findIndex((x) => x.media_ref === r.media_ref) === i).slice(0, 12);
  if (!miss.length) return out;
  const srcOf = new Map<string, string>();
  const ytIds = miss.filter((r) => r.media_type === "youtube").map((r) => r.media_ref);
  const gjIds = miss.filter((r) => mediaKind(r.media_type, r.media_ref) === "ganjing").map((r) => r.media_ref);
  const lookup = async (): Promise<(readonly [string, number | null])[]> => {
    const [gj, yt, mux] = await Promise.all([
      gjIds.length ? loadGj(ctx.db, gjIds, Infinity).catch(() => null) : null,
      ytIds.length ? ytAspects(ytIds, ctx.env.YOUTUBE_API_KEY).catch(() => new Map<string, number>()) : Promise.resolve(new Map<string, number>()),
      Promise.all(miss.filter((r) => r.media_type !== "youtube" && !gjIds.includes(r.media_ref)).map(async (r) => [r.media_ref, await muxAspect(ctx, r.media_ref).catch(() => null)] as const)),
    ]);
    for (const id of yt.keys()) srcOf.set(id, ctx.env.YOUTUBE_API_KEY ? "api" : "oembed");
    return [...gjIds.map((id) => [id, ((v) => (v?.width && v.height ? v.width / v.height : null))(gj?.get(id))] as const), ...ytIds.map((id) => [id, yt.get(id) ?? null] as const), ...mux];
  };
  const found = await Promise.race([lookup(), new Promise<(readonly [string, number | null])[]>((ok) => setTimeout(() => ok([]), 2800))]);
  const save = found.filter((x): x is readonly [string, number] => typeof x[1] === "number" && x[1] > 0.2 && x[1] < 5);
  for (const [ref, ratio] of save) out.set(ref, ratio);
  if (save.length) {
    const w = ctx.db.batch(save.map(([ref, ratio]) => ctx.db.prepare("INSERT INTO media_aspects (ref, ratio, src) VALUES (?, ?, ?) ON CONFLICT(ref) DO UPDATE SET ratio = excluded.ratio, src = excluded.src, checked_at = datetime('now')").bind(ref, ratio, srcOf.get(ref) ?? "v2"))).catch(() => undefined);
    if (ctx.defer) ctx.defer(w);
    else await w;
  }
  return out;
}

const artKey = (url: string) => new URL(url, "https://x").searchParams.get("k") ?? "";
/**
 * 哪些圖是直式（杜杜龍 2026-12-22：四格有直式原圖就優先用直式）：給公開圖片網址，回傳其中「高大於寬」的那些。
 * 系列與課程的海報沒有存長寬，第一次用 Cloudflare Images 量一次就存進 media_aspects（換圖＝換檔名，不必重查）；量不到的當成不是直式，下次再量。
 */
export async function tallArt(ctx: Ctx, urls: string[]): Promise<Set<string>> {
  const keys = [...new Set(urls.map(artKey).filter(Boolean))].slice(0, 60);
  if (!keys.length) return new Set();
  const ratio = new Map<string, number>();
  const { results } = await ctx.db.prepare(`SELECT ref, ratio FROM media_aspects WHERE ref IN (${keys.map(() => "?").join(",")})`).bind(...keys).all<{ ref: string; ratio: number }>().catch(() => ({ results: [] }));
  for (const r of results) ratio.set(r.ref, r.ratio);
  const { MEDIA, IMAGES } = ctx.env;
  const miss = keys.filter((k) => !ratio.has(k));
  if (miss.length && MEDIA && IMAGES?.info) {
    const measure = async (k: string) => {
      const o = await MEDIA.get(k);
      const i = o?.body ? await IMAGES.info?.(o.body) : null;
      const [w, h] = i && "width" in i ? [Number(i.width), Number(i.height)] : [0, 0];
      if (!(w > 0 && h > 0)) return;
      ratio.set(k, w / h);
      await ctx.db.prepare("INSERT INTO media_aspects (ref, ratio, src) VALUES (?, ?, 'art') ON CONFLICT(ref) DO UPDATE SET ratio = excluded.ratio, src = excluded.src").bind(k, w / h).run();
    };
    const work = Promise.all(miss.map((k) => measure(k).catch(() => undefined)));
    ctx.defer?.(work); // 超過時間先回畫面，剩下的在背景量完，下次就有
    await Promise.race([work, new Promise((ok) => setTimeout(ok, 2500))]);
  }
  return new Set(urls.filter((u) => (ratio.get(artKey(u)) ?? 9) < 0.95));
}

/** 讀播放頻率設定：scope|key → 倍數。 */
export async function loadReelTune(db: D1Database): Promise<Map<string, number>> {
  const rows = await db
    .prepare("SELECT scope, key, w FROM reel_weights")
    .all<{ scope: string; key: string; w: number }>()
    .then((r) => r.results)
    .catch(() => [] as { scope: string; key: string; w: number }[]);
  return new Map(rows.map((r) => [`${r.scope}|${r.key}`, r.w]));
}

/** 整份換掉（一頁一個儲存鈕）；倍數 1 不存（＝沒設定）。 */
export async function saveReelTune(db: D1Database, v: unknown): Promise<ReelTuneSet[]> {
  const sets = cleanReelTune(v).filter((x) => x.w !== 1);
  await db.batch([db.prepare("DELETE FROM reel_weights"), ...sets.map((x) => db.prepare("INSERT INTO reel_weights (scope, key, w) VALUES (?, ?, ?)").bind(x.scope, x.key, x.w))]);
  return sets;
}

/** 一支影片在樹裡的位置。 */
export type TunePath = { zone: string; series: string; course: string; block: string; lesson: string };
export const tuneOf = (t: Map<string, number>, scope: ReelTuneScope, key: string): number => (key ? (t.get(`${scope}|${key}`) ?? 1) : 1);
/** 系列＋課程＋區塊＋教材的倍數相乘（不含專區；專區倍數用在輪流）。 */
export const itemTune = (t: Map<string, number>, p: TunePath): number => tuneOf(t, "series", p.series) * tuneOf(t, "course", p.course) * tuneOf(t, "block", p.block) * tuneOf(t, "lesson", p.lesson);

/** 每支教材屬於哪個區塊（同一門課、排在它前面最近的區塊）。 */
export async function blocksOf(db: D1Database, courseIds: string[]): Promise<{ blockOf: Map<string, string>; blocks: Map<string, { id: string; course: string; title: string }[]> }> {
  const blockOf = new Map<string, string>();
  const blocks = new Map<string, { id: string; course: string; title: string }[]>();
  if (!courseIds.length) return { blockOf, blocks };
  type Row = { id: string; course_id: string; kind: string | null; title: string };
  const parts: string[][] = [];
  for (let i = 0; i < courseIds.length; i += 90) parts.push(courseIds.slice(i, i + 90));
  // 每批 90 門同時查，不排隊（同一門課一定在同一批，順序不受影響）。
  const rows = (
    await Promise.all(
      parts.map((part) =>
        db
          .prepare(`SELECT id, course_id, kind, COALESCE(title, '') AS title FROM lessons WHERE course_id IN (${part.map(() => "?").join(",")}) ORDER BY course_id, position`)
          .bind(...part)
          .all<Row>()
          .then((r) => r.results),
      ),
    )
  ).flat();
  let course = "";
  let cur = "";
  for (const r of rows) {
    if (r.course_id !== course) ((course = r.course_id), (cur = ""));
    if (r.kind === "section") {
      cur = r.id;
      if (!blocks.has(course)) blocks.set(course, []);
      blocks.get(course)!.push({ id: r.id, course, title: r.title.trim() || "（沒有名稱的區塊）" });
    } else if (cur) blockOf.set(r.id, cur);
  }
  return { blockOf, blocks };
}

const ZONE_TITLES: Record<string, string> = { hglobal: "寰宇課程", centers: "寰宇教育中心", amway_material: "安麗官方資源", amway_brand: "安麗品牌館" };
export const TUNE_ZONES = ["hglobal", "centers", "amway_material", "amway_brand"];

/**
 * 後台樹狀清單：四大專區 → 系列 → 課程 → 區塊，附每一項的影片數與預估佔比。
 * 預估：專區佔比＝專區倍數÷所有（有影片的）專區倍數總和（四大專區輪流）；專區內＝(影片數×倍數)÷專區內總和。
 */
export function tuneTree(items: { id: string; path: TunePath }[], meta: { courseTitle: Map<string, string>; seriesTitle: Map<string, string>; blocks: Map<string, { id: string; title: string }[]>; lessonTitle?: Map<string, string> }, t: Map<string, number>): ReelTuneNode[] {
  const zw = new Map(TUNE_ZONES.map((z) => [z, tuneOf(t, "zone", z)]));
  const live = TUNE_ZONES.filter((z) => (zw.get(z) ?? 0) > 0 && items.some((x) => x.path.zone === z && itemTune(t, x.path) > 0));
  const zSum = live.reduce((a, z) => a + (zw.get(z) ?? 0), 0) || 1;
  const own = (scope: ReelTuneScope, key: string) => (t.has(`${scope}|${key}`) ? t.get(`${scope}|${key}`)! : null);
  return TUNE_ZONES.map((z) => {
    const zi = items.filter((x) => x.path.zone === z);
    const zShare = live.includes(z) ? ((zw.get(z) ?? 0) / zSum) * 100 : 0;
    const wsum = zi.reduce((a, x) => a + itemTune(t, x.path), 0) || 1;
    const shareOf = (xs: typeof zi) => Math.round(((zShare * xs.reduce((a, x) => a + itemTune(t, x.path), 0)) / wsum) * 10) / 10;
    const seriesKeys = [...new Set(zi.map((x) => x.path.series))];
    const courseNode = (cid: string, xs: typeof zi): ReelTuneNode => {
      // 最底層是每一支教材（杜杜龍 2026-12-22 排除名單：可以排除單一教材）；不在任何區塊裡的教材直接掛在課程下面。
      const leaves = (ys: typeof zi): ReelTuneNode[] => ys.map((x) => ({ scope: "lesson", key: x.id, title: meta.lessonTitle?.get(x.id)?.trim() || "（沒有名稱的教材）", w: own("lesson", x.id), count: 1, share: shareOf([x]) }));
      const bl = (meta.blocks.get(cid) ?? []).map((b) => ({ b, xs: xs.filter((x) => x.path.block === b.id) })).filter((x) => x.xs.length);
      const loose = leaves(xs.filter((x) => !x.path.block));
      const kids: ReelTuneNode[] = [...bl.map(({ b, xs: bx }) => ({ scope: "block" as const, key: b.id, title: b.title, w: own("block", b.id), count: bx.length, share: shareOf(bx), children: leaves(bx) })), ...loose];
      return { scope: "course", key: cid, title: meta.courseTitle.get(cid) ?? cid, w: own("course", cid), count: xs.length, share: shareOf(xs), children: kids.length ? kids : undefined };
    };
    const coursesOf = (xs: typeof zi) =>
      [...new Set(xs.map((x) => x.path.course))]
        .map((cid) =>
          courseNode(
            cid,
            xs.filter((x) => x.path.course === cid),
          ),
        )
        .sort((a, b) => b.count - a.count);
    const children: ReelTuneNode[] = seriesKeys
      .flatMap((sk) => {
        const xs = zi.filter((x) => x.path.series === sk);
        if (!sk) return coursesOf(xs); // 沒有系列的課程直接掛在專區下面
        return [{ scope: "series" as const, key: sk, title: meta.seriesTitle.get(sk) ?? (sk === UNCATEGORIZED ? "未分類" : sk), w: own("series", sk), count: xs.length, share: shareOf(xs), children: coursesOf(xs) }];
      })
      .sort((a, b) => b.count - a.count);
    return { scope: "zone", key: z, title: ZONE_TITLES[z] ?? z, w: own("zone", z), count: zi.length, share: Math.round(zShare * 10) / 10, children };
  });
}
