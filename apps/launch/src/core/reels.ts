/**
 * 首頁短影音（杜杜龍 2026-12-21，規則見 docs/rules/reels-home.md）。
 *
 * 來源：課程頁四個專區（寰宇課程 hglobal、寰宇教育中心＝中心主辦的課、安麗官方資源 amway_material、安麗品牌館 amway_brand）
 *   裡所有已上架的課程（杜杜龍 2026-12-22：無視「誰可以瀏覽」等任何限制，訪客也一樣；只排除私密連結的課程。listCourses 的 reels 選項），
 *   底下有影片（YouTube、Mux）的教材；純聲音、沒有影片的教材（簡報、文件、照片、連結）不放；勾了「不顯示在首頁」的課不放。
 *   用查詢條件取，未來新增進四個專區的課程自動包含。
 * 權限（杜杜龍 2026-12-22 改）：四大專區所有課程一律可以試看那一段，無視權限、報名、獎銜等任何限制（訪客也一樣）；
 *   按「看完整版」進課程頁後仍照原本權限。只給那一段：YouTube 用 start／end 參數；Mux 用即時剪輯（簽章只開放那一段，見 mux.ts 的 muxClipUrl）。
 * 推薦：沿用Line雲端頻道的演算法（core/space.ts 的 rankFeed）算分數：特徵＝系列（或課程）、專區、品牌、課程；訊號＝按讚、停留、看完整版。
 *   再用 diversify 打散（杜杜龍 2026-12-22：實測同樣課程佔九成）：分數加隨機、四大專區輪流、同一門課／同一系列在連續幾支內有上限（後台可調）。
 * 一輪不重複：游標＝「種子.開始時間.位置」；一輪看完前端不帶游標重新要，換新種子＝新順序。
 * 片段（杜杜龍 2026-12-23）：同一支影片當天固定同一段、隔天再換，每一段附三位數密碼（reel-pass.ts）。
 */
import { cleanReelsSettings, DEFAULT_REELS_SETTINGS, UNCATEGORIZED, type ReelEdmCard, type ReelFeed, type ReelItem, type ReelLiker, type ReelPick, type ReelsSettings, type SpaceSettings } from "../contract.ts";
import type { D1Database } from "../d1.ts";
import { fail, type Ctx } from "./base.ts";
import { muxClipUrl, muxThumbUrl } from "../mux.ts";
import type { CaptionCue } from "../contract/transcribe.ts";
import { gjThumbUrl, mediaKind } from "../contract/ganjing.ts";
import { loadGj } from "./ganjing.ts";
import { lessonCaptions } from "./media-tr.ts";
import { bumpView, courseSubKey, pubUrl, seriesSubKey } from "./course-admin.ts";
import { listCourses } from "./courses.ts";
import { allLikes, commentCounts, likesOf } from "./material-share.ts";
import { keywordMap, loadRec, primePlan, recTargets, tagsOf, usesKeywords, viewerWho } from "./reel-rec.ts";
import { blockedBy, groupOf, hasRules, type RecDoc, type RecVideo, type RecWho } from "../contract/reel-rec.ts";
import { blocksOf, itemTune, loadReelTune, mediaRatios, tallArt, tuneOf, tuneTree, type TunePath } from "./reels-tune.ts";
import { checkReelAt, dayClip, lessonSpan, reelPass, type ClipLesson } from "./reel-pass.ts";
import { interestOf, rankFeed, seeded, signalsFrom, type SpaceFeat } from "./space.ts";

const EVENT_MAX = 3000;
export type Course = Awaited<ReturnType<typeof listCourses>>[number];
export type LessonRow = { id: string; course_id: string; title: string; media_type: "youtube" | "mux"; media_ref: string; start_seconds: number | null; end_seconds: number | null; duration_minutes: number; event_date: string | null; cover_key: string | null; poster_key: string | null; frame_key: string | null; art_version: number; brand_id: string | null; brand_ids: string | null; categories: string | null };

// ---------- 設定 ----------
let memo: { at: number; v: ReelsSettings } | null = null;
/** 課程的系列（「未分類」當作沒有系列：不顯示、不能訂閱）。 */
const serOf = (c: { series?: string | null } | undefined): string => {
  const v = c?.series?.trim() ?? "";
  return v === UNCATEGORIZED ? "" : v;
};

export async function loadReelsSettings(db: D1Database): Promise<ReelsSettings> {
  if (memo && Date.now() - memo.at < 30_000) return memo.v;
  const r = await db.prepare("SELECT v FROM space_settings WHERE k = 'reels'").first<{ v: string }>().catch(() => null);
  let v = DEFAULT_REELS_SETTINGS;
  try {
    if (r?.v) v = cleanReelsSettings(JSON.parse(r.v));
  } catch {
    v = DEFAULT_REELS_SETTINGS;
  }
  memo = { at: Date.now(), v };
  return v;
}
export async function saveReelsSettings(db: D1Database, v: unknown): Promise<ReelsSettings> {
  const clean = cleanReelsSettings(v);
  await db.prepare("INSERT INTO space_settings (k, v) VALUES ('reels', ?1) ON CONFLICT(k) DO UPDATE SET v = ?1").bind(JSON.stringify(clean)).run();
  memo = null;
  return clean;
}

// ---------- 小工具 ----------
const ts = (v: string | null | undefined): number => {
  const t = Date.parse(v && !v.includes("T") ? `${v.replace(" ", "T")}Z` : (v ?? ""));
  return Number.isFinite(t) ? t : 0;
};
const marks = (n: number) => Array.from({ length: n }, () => "?").join(",");
/** 是不是四個專區之一的課（寰宇課程、安麗官方資源、安麗品牌館；中心主辦＝寰宇教育中心）。 */
export const inReelZones = (c: Pick<Course, "zone" | "centerCourse">) => c.centerCourse || c.zone === "hglobal" || c.zone === "amway_material" || c.zone === "amway_brand";
const zoneKey = (c: Course) => (c.centerCourse ? "centers" : c.zone);
export const ytPoster = (id: string) => `https://i.ytimg.com/vi/${encodeURIComponent(id)}/hqdefault.jpg`;
/** 影片自己的封面圖：YouTube、乾淨世界有；Mux 沒有公開網址回 null。 */
export const sitePoster = (type: string, ref: string): string | null => (type === "youtube" ? ytPoster(ref) : mediaKind(type, ref) === "ganjing" ? gjThumbUrl(ref) : null);

/** 演算法沿用Line雲端頻道的設定格式：類型多樣性在短影音不用（專區只有四種）。 */
export const asSpace = (s: ReelsSettings): SpaceSettings => ({ ...s, maxSameKind: 999, wKindMix: 0, wSave: 0 });

/** 看的人看得到的短影音候選：課程（依 id）＋有影片的教材。 */
/**
 * 候選影片＋每支在「專區→系列→課程→區塊」的位置與播放頻率倍數（後台「短影音播放頻率」）。
 * all＝true 時不排除倍數 0 的（後台樹狀清單要全部列出來）。
 */
export type Candidates = { courses: Map<string, Course>; lessons: LessonRow[]; paths: Map<string, TunePath>; tune: Map<string, number> };
export async function candidates(ctx: Ctx, all = false, withBlocks = all): Promise<Candidates> {
  const tuneP = loadReelTune(ctx.db); // 調整權重和課程清單同時查
  const base = await candidatesRaw(ctx);
  const tune = await tuneP;
  // 「教材在哪個區塊」只有後台有設定區塊倍數（或後台要列整棵樹）才需要查（杜杜龍 2026-12-23 短影音第一次進入要更快：以前每次都多排隊查好幾趟）。
  const needBlock = withBlocks || [...tune.keys()].some((k) => k.startsWith("block|"));
  const blockOf = needBlock ? (await blocksOf(ctx.db, [...base.courses.keys()])).blockOf : new Map<string, string>();
  const paths = new Map<string, TunePath>();
  for (const l of base.lessons) {
    const c = base.courses.get(l.course_id)!;
    paths.set(l.id, { zone: zoneKey(c), series: serOf(c), course: c.id, block: blockOf.get(l.id) ?? "", lesson: l.id });
  }
  const lessons = all ? base.lessons : base.lessons.filter((l) => {
    const p = paths.get(l.id)!;
    return tuneOf(tune, "zone", p.zone) > 0 && itemTune(tune, p) > 0;
  });
  return { courses: base.courses, lessons, paths, tune };
}

async function candidatesRaw(ctx: Ctx): Promise<{ courses: Map<string, Course>; lessons: LessonRow[] }> {
  // 課程清單與教材清單同時查（杜杜龍 2026-12-22 嫌第一次進短影音太慢：以前排隊各等一趟）。
  const [all, { results }] = await Promise.all([
    listCourses(ctx, false, { reels: true }),
    ctx.db
    .prepare(
      `SELECT l.id, l.course_id, l.title, l.media_type, l.media_ref, l.start_seconds, l.end_seconds, COALESCE(l.duration_minutes, 0) AS duration_minutes, l.event_date, l.cover_key, l.poster_key, l.frame_key, COALESCE(l.art_version, 0) AS art_version, l.brand_id, l.brand_ids, l.categories
       FROM lessons l JOIN courses c ON c.id = l.course_id
       WHERE c.status = 'published' AND l.media_type IN ('youtube', 'mux') AND l.media_ref IS NOT NULL AND l.media_ref <> '' AND l.is_full = 0
       ORDER BY l.course_id, l.position`,
    )
    .all<LessonRow>(),
  ]);
  const courses = new Map(all.filter((c) => c.status === "published" && !c.hideFromHome && inReelZones(c)).map((c) => [c.id, c]));
  return { courses, lessons: results.filter((l) => courses.has(l.course_id)) };
}

/** 一堂教材的日期（教材日期＞課程活動日期＞上架日期）。 */
const dateOf = (l: LessonRow, c: Course) => (l.event_date || c.eventStart || c.createdAt || "").slice(0, 10);
/** 把一頁的教材組成畫面要的資料（權限、讚、留言數、訂閱、系列標題）。forceStart＝分享連結指定的那一段（密碼已經檢查過）；沒給＝當天那一段。 */
async function buildItems(ctx: Ctx, s: ReelsSettings, rows: LessonRow[], courses: Map<string, Course>, forceStart?: number): Promise<ReelItem[]> {
  if (!rows.length) return [];
  const me = ctx.session?.sub ?? "";
  const ids = rows.map((r) => r.id);
  const cids = [...new Set(rows.map((r) => r.course_id))];
  const seriesNames = [...new Set(cids.map((id) => serOf(courses.get(id))).filter(Boolean))];
  const subKeys = cids.map((id) => {
    const c = courses.get(id)!;
    return serOf(c) ? seriesSubKey(serOf(c)) : courseSubKey(id);
  });
  const uniqSubKeys = [...new Set(subKeys)];
  const ratiosP = mediaRatios(ctx, rows); // 影片比例和下面的查詢同時查
  const [likes, cmtN, subs, titles, descs, views, firsts, subCounts, likerRows] = await Promise.all([
    // 讚與留言以「每一筆教材」計算，同一支影片放在好幾個地方共用（杜杜龍 2026-12-23，見 material-share.ts）；讚數＝會員＋訪客（杜杜龍 2026-12-22）。
    likesOf(ctx.db, me, ids),
    commentCounts(ctx.db, ids).catch(() => new Map<string, number>()),
    me ? ctx.db.prepare(`SELECT center_key AS k FROM center_subscriptions WHERE member_sub = ? AND center_key IN (${marks(subKeys.length)})`).bind(me, ...subKeys).all<{ k: string }>().then((r) => r.results) : [],
    seriesNames.length ? ctx.db.prepare(`SELECT series, title FROM series_settings WHERE series IN (${marks(seriesNames.length)})`).bind(...seriesNames).all<{ series: string; title: string }>().then((r) => r.results).catch(() => [] as { series: string; title: string }[]) : [],
    ctx.db.prepare(`SELECT id, COALESCE(description, '') AS d FROM courses WHERE id IN (${marks(cids.length)})`).bind(...cids).all<{ id: string; d: string }>().then((r) => r.results),
    ctx.db.prepare(`SELECT key AS id, total AS n FROM page_views WHERE kind = 'lesson' AND key IN (${marks(ids.length)})`).bind(...ids).all<{ id: string; n: number }>().then((r) => r.results).catch(() => [] as { id: string; n: number }[]),
    // 頭像最後一層備援：這門課第一支影片（依教材順序）的縮圖。
    ctx.db
      .prepare(
        `SELECT l.course_id AS c, l.media_type AS t, l.media_ref AS ref, l.start_seconds AS st, l.cover_key, l.poster_key, l.frame_key, COALESCE(l.art_version, 0) AS v FROM lessons l
         WHERE l.course_id IN (${marks(cids.length)}) AND l.media_type IN ('youtube', 'mux') AND l.media_ref IS NOT NULL AND l.media_ref <> '' AND l.is_full = 0
           AND l.position = (SELECT MIN(x.position) FROM lessons x WHERE x.course_id = l.course_id AND x.media_type IN ('youtube', 'mux') AND x.media_ref IS NOT NULL AND x.media_ref <> '' AND x.is_full = 0)`,
      )
      .bind(...cids)
      .all<{ c: string; t: string; ref: string; st: number | null; cover_key: string | null; poster_key: string | null; frame_key: string | null; v: number }>()
      .then((r) => r.results)
      .catch(() => []),
    ctx.db.prepare(`SELECT center_key AS k, COUNT(*) AS n FROM center_subscriptions WHERE center_key IN (${marks(uniqSubKeys.length)}) GROUP BY center_key`).bind(...uniqSubKeys).all<{ k: string; n: number }>().then((r) => r.results).catch(() => [] as { k: string; n: number }[]),
    // 誰說讚（杜杜龍 2026-12-22）：每支最多 3 位，自己排第一，其餘最近按的在前；名字與頭像取本站記的會員資料。
    ctx.db
      .prepare(
        `SELECT id, sub, name, avatar FROM (SELECT x.id, x.sub, COALESCE(p.name, '') AS name, COALESCE(p.avatar, '') AS avatar,
           ROW_NUMBER() OVER (PARTITION BY x.id ORDER BY (x.sub = ?1) DESC, x.at DESC) AS rn
         FROM (SELECT a.id, k.member_sub AS sub, MAX(k.created_at) AS at FROM lessons a JOIN lessons z ON z.share_key = a.share_key JOIN lesson_likes k ON k.lesson_id = z.id
           WHERE a.id IN (${marks(ids.length)}) GROUP BY a.id, k.member_sub) x LEFT JOIN member_profiles p ON p.sub = x.sub) WHERE rn <= 3 ORDER BY id, rn`,
      )
      .bind(me, ...ids)
      .all<{ id: string; sub: string; name: string; avatar: string }>()
      .then((r) => r.results)
      .catch(() => [] as { id: string; sub: string; name: string; avatar: string }[]),
  ]);
  const myAvatar = ctx.session?.kind === "central" ? ctx.session.avatarUrl ?? null : null;
  const likersOf = new Map<string, ReelLiker[]>();
  for (const r of likerRows) {
    const mine = !!me && r.sub === me;
    const one: ReelLiker = { name: (mine && ctx.session?.name?.trim()) || r.name.trim() || "會員", avatar: (mine && myAvatar) || r.avatar || null, ...(mine ? { me: true } : {}) };
    likersOf.set(r.id, [...(likersOf.get(r.id) ?? []), one]);
  }
  const subN = new Map(subCounts.map((x) => [x.k, x.n]));
  const firstThumb = new Map<string, string>();
  await Promise.all(
    firsts.map(async (f) => {
      if (firstThumb.has(f.c)) return;
      const u = f.poster_key ? pubUrl(f.poster_key, f.v) : f.cover_key ? pubUrl(f.cover_key, f.v) : f.frame_key ? pubUrl(f.frame_key, 0) : sitePoster(f.t, f.ref) ?? await muxThumbUrl(ctx.env, f.ref, (f.st ?? 0) + 20).catch(() => null);
      if (u) firstThumb.set(f.c, u);
    }),
  );
  const viewN = new Map(views.map((x) => [x.id, x.n]));
  const subbed = new Set(subs.map((x) => x.k));
  const descOf = new Map(descs.map((x) => [x.id, x.d]));
  const titleOf = new Map(titles.filter((t) => t.title?.trim()).map((t) => [t.series, t.title.trim()]));
  const clips = rows.map((l) => (forceStart != null ? { start: forceStart, end: Math.min(forceStart + s.clipSec, lessonSpan(l).hi ?? Infinity) } : dayClip(l, s.clipSec)));
  const passP = Promise.all(rows.map((l, i) => reelPass(ctx.env, l.id, clips[i]!.start)));
  // Mux 試看網址：每支簽一次（只開放這一段），放進資料裡，畫面不必再多問一趟（滑到就能播）。
  // 乾淨世界的影片沒有「只給一段」的網址，直接給整支串流（whole），畫面自己跳到那一段。
  const gjP = loadGj(ctx.db, rows.filter((l) => mediaKind(l.media_type, l.media_ref) === "ganjing").map((l) => l.media_ref), Infinity);
  const [muxUrls, ratios] = await Promise.all([Promise.all(rows.map(async (l, i) => (mediaKind(l.media_type, l.media_ref) === "ganjing" ? (await gjP).get(l.media_ref)?.hls ?? null : l.media_type === "mux" ? muxClipUrl(ctx.env, l.media_ref, clips[i]!.start, clips[i]!.end).catch(() => null) : null))), ratiosP]);
  const passes = await passP;
  return rows.map((l, i): ReelItem => {
    const c = courses.get(l.course_id)!;
    const series = serOf(c);
    const clip = clips[i]!;
    const muxUrl = muxUrls[i] ?? null;
    const playable = l.media_type === "youtube" || !!muxUrl;
    const own = l.poster_key ? pubUrl(l.poster_key, l.art_version) : l.cover_key ? pubUrl(l.cover_key, l.art_version) : l.frame_key ? pubUrl(l.frame_key, 0) : null;
    return {
      id: l.id,
      courseId: c.id,
      title: l.title,
      courseTitle: c.title,
      series,
      seriesTitle: series ? titleOf.get(series) ?? series : "",
      avatarUrl: c.coverUrl || c.seriesCoverUrl || c.edmUrl || c.seriesEdmUrl || (c.brand ? null : firstThumb.get(c.id) ?? null),
      ratio: ratios.get(l.media_ref) ?? null,
      avatarBrand: c.coverUrl || c.seriesCoverUrl || c.edmUrl || c.seriesEdmUrl ? null : c.brand ?? null,
      posterUrl: own || sitePoster(l.media_type, l.media_ref) || c.edmUrl || c.coverUrl || null,
      description: (c.subtitle ? `${c.subtitle}\n` : "") + (descOf.get(c.id) ?? ""),
      date: dateOf(l, c),
      media: l.media_type,
      playable,
      youtubeId: l.media_type === "youtube" ? l.media_ref : null,
      muxUrl,
      ...(mediaKind(l.media_type, l.media_ref) === "ganjing" ? { whole: true } : {}),
      clipStart: clip.start,
      clipEnd: clip.end,
      ...(passes[i] ? { pass: passes[i] } : {}),
      likes: likes.get(l.id)?.n ?? 0,
      liked: !!likes.get(l.id)?.mine,
      likers: likersOf.get(l.id) ?? [],
      views: viewN.get(l.id) ?? 0,
      subs: subN.get(series ? seriesSubKey(series) : courseSubKey(c.id)) ?? 0,
      comments: cmtN.get(l.id) ?? 0,
      subKind: series ? "series" : "course",
      subscribed: subbed.has(series ? seriesSubKey(series) : courseSubKey(c.id)),
      lockText: playable ? null : "影片暫時無法試看，點這裡看課程",
      href: `/course/${c.id}?lesson=${l.id}&mark=${l.id}`, // mark＝捲到那一列並金框高光（share-mark.tsx；杜杜龍 2026-12-23）
    };
  });
}

export type ReelMeta = { course: string; series: string; zone: string; /** 播放頻率倍數（系列×課程×區塊；沒有＝1）。 */ w?: number };
const ZONES = ["hglobal", "centers", "amway_material", "amway_brand"];
/**
 * 打散（杜杜龍 2026-12-22：實測益之源、鍋具約佔九成——安麗品牌館幾門課各有幾十上百支教材，照分數排就一直是它們）：
 * 1. 分數加隨機：推薦順位（ranked 的位置）和亂數依「隨機程度」混合；最近看過的仍排最後。
 * 2. 四大專區輪流：寰宇課程→寰宇教育中心→安麗官方資源→安麗品牌館…（某專區沒有了就跳過），平均分配。
 * 3. 連續 mixWindow 支之內，同一門課最多 maxSameCourse 支、同一個系列最多 maxSameSeries 支；
 *    找不到符合的才放寬（先放寬系列，再放寬課程），不會卡住。
 * 只算到需要的支數（limit），同一個種子＝同一個順序（翻頁一致）。
 */
export function diversify(ranked: string[], meta: Map<string, ReelMeta>, seen: Set<string>, s: Pick<ReelsSettings, "mixWindow" | "maxSameCourse" | "maxSameSeries" | "zoneRotate" | "randomPct"> & { seriesBalance?: number; /** 每一區嚴格照倍數分配（短影音推薦的「每 100 支幾支」）：輪到哪一區就一定出那一區的，同系列上限只在區內盡量遵守。 */ exact?: boolean }, rand: () => number, limit: number, zoneW: Map<string, number> = new Map()): string[] {
  const n = Math.max(1, ranked.length);
  const w = Math.min(1, Math.max(0, s.randomPct / 100));
  const zw = (z: string) => zoneW.get(z) ?? 1;
  // 系列機會平均（杜杜龍 2026-12-22「滑很久都沒看到美力之星」：寰宇課程 371 支裡它只有 12 支）：
  // 同一個專區裡，影片少的系列乘上「專區平均支數÷自己的支數」，讓每個系列合起來的機會一樣；seriesBalance 0～100 調強弱。
  const bal = Math.min(1, Math.max(0, (s.seriesBalance ?? 0) / 100));
  // 沒有系列的課程（未分類）同一個專區合成一組，不要每門課各算一組（實測中心專區 44 支未分類拆成很多小組，反而把其他系列擠掉）。
  const groupOf = (m: ReelMeta) => `${m.zone}|${m.series || "(未分類)"}`;
  const gN = new Map<string, number>();
  const zG = new Map<string, Set<string>>();
  const zN = new Map<string, number>();
  if (bal > 0) for (const id of ranked) {
    const m = meta.get(id);
    if (!m) continue;
    const g = groupOf(m);
    gN.set(g, (gN.get(g) ?? 0) + 1);
    if (!zG.has(m.zone)) zG.set(m.zone, new Set());
    zG.get(m.zone)!.add(g);
    zN.set(m.zone, (zN.get(m.zone) ?? 0) + 1);
  }
  const balOf = (m: ReelMeta) => {
    if (bal <= 0) return 1;
    const size = gN.get(groupOf(m)) ?? 1;
    const mean = (zN.get(m.zone) ?? size) / Math.max(1, zG.get(m.zone)?.size ?? 1);
    return (mean / size) ** bal;
  };
  // 播放頻率（杜杜龍 2026-12-22）：倍數越大，亂數那一半越容易排前面（加權隨機：亂數^(1/倍數)）；不輪流專區時專區倍數也乘進來。
  // 推薦分數那一半也一樣：開了系列平均時，排名改用「在自己系列裡排第幾」，每個系列最推薦的那支都排得到前面。
  const gSeen = new Map<string, number>();
  const keyed = ranked.map((id, i) => {
    const m = meta.get(id) ?? { course: id, series: "", zone: "" };
    const g = bal > 0 ? groupOf(m) : "";
    const gi = gSeen.get(g) ?? 0;
    gSeen.set(g, gi + 1);
    const rank = bal > 0 ? (1 - bal) * (i / n) + bal * (gi / Math.max(1, gN.get(g) ?? 1)) : i / n;
    const mw = Math.max(0.01, (m.w ?? 1) * balOf(m) * (s.zoneRotate ? 1 : zw(m.zone)));
    const r = rand();
    return { id, m, k: (seen.has(id) ? -10 : 0) + (1 - w) * (1 - rank) + w * (mw === 1 ? r : r ** (1 / mw)) };
  });
  keyed.sort((a, b) => b.k - a.k);
  const zoneOf = (z: string) => (s.zoneRotate ? z : "");
  const lists = new Map<string, typeof keyed>();
  for (const x of keyed) {
    const z = zoneOf(x.m.zone);
    if (!lists.has(z)) lists.set(z, []);
    lists.get(z)!.push(x);
  }
  // 專區輪流的順序：固定四個專區（起點隨機），其他（沒有對到的）排後面。
  const zs = [...lists.keys()].sort((a, b) => (ZONES.indexOf(a) + 99) % 99 - (ZONES.indexOf(b) + 99) % 99);
  let ptr = Math.floor(rand() * zs.length);
  // 專區輪流照倍數分配（倍數 2 的專區輪到兩次）：每輪各專區加上自己的倍數，選累積最多的，選到的扣掉總和；倍數都一樣＝照順序輪流。
  const credit = new Map(zs.map((z) => [z, 0]));
  if (s.exact) {
    // 先空轉隨機幾輪再開始：不然每次打開第一支都是最多的那一色。
    const sum = zs.reduce((a, z) => a + zw(z), 0);
    for (let k = Math.floor(rand() * 100); k > 0; k--) {
      let top = zs[0]!;
      for (const z of zs) {
        credit.set(z, credit.get(z)! + zw(z));
        if (credit.get(z)! > credit.get(top)!) top = z;
      }
      credit.set(top, credit.get(top)! - sum);
    }
  }
  const recent: ReelMeta[] = [];
  const out: string[] = [];
  const winN = Math.max(1, s.mixWindow - 1);
  while (out.length < limit) {
    const live = zs.filter((z) => lists.get(z)!.length);
    if (!live.length) break;
    const courseN = new Map<string, number>();
    const seriesN = new Map<string, number>();
    for (const m of recent) {
      courseN.set(m.course, (courseN.get(m.course) ?? 0) + 1);
      if (m.series) seriesN.set(m.series, (seriesN.get(m.series) ?? 0) + 1);
    }
    const okCourse = (m: ReelMeta) => (courseN.get(m.course) ?? 0) < s.maxSameCourse;
    const okSeries = (m: ReelMeta) => !m.series || (seriesN.get(m.series) ?? 0) < s.maxSameSeries;
    const tries: ((m: ReelMeta) => boolean)[] = [(m) => okCourse(m) && okSeries(m), okCourse, () => true];
    let pickZ = "";
    let pickI = -1;
    for (const z of live) credit.set(z, (credit.get(z) ?? 0) + zw(z));
    const order = zs.map((z, j) => ({ z, j })).sort((a, b) => (credit.get(b.z) ?? 0) - (credit.get(a.z) ?? 0) || ((a.j - ptr + zs.length) % zs.length) - ((b.j - ptr + zs.length) % zs.length)).map((x) => x.z);
    if (s.exact) {
      pickZ = order.find((z) => lists.get(z)!.length) ?? "";
      for (const ok of tries) if (pickI < 0) pickI = lists.get(pickZ)!.findIndex((x) => ok(x.m));
    }
    else for (const ok of tries) {
      for (let j = 0; j < order.length && pickI < 0; j++) {
        const z = order[j]!;
        const i = lists.get(z)!.findIndex((x) => ok(x.m));
        if (i >= 0) (pickZ = z, pickI = i);
      }
      if (pickI >= 0) break;
    }
    if (pickI < 0) break;
    const [x] = lists.get(pickZ)!.splice(pickI, 1);
    out.push(x!.id);
    recent.push(x!.m);
    if (recent.length > winN) recent.shift();
    ptr = (zs.indexOf(pickZ) + 1) % zs.length;
    credit.set(pickZ, (credit.get(pickZ) ?? 0) - live.reduce((a, z) => a + zw(z), 0));
  }
  return out;
}

/** 每支影片算興趣用的特徵。 */
export const featsOf = (lessons: LessonRow[], courses: Map<string, Course>, likeN: Map<string, number>): Map<string, SpaceFeat> =>
  new Map(
    lessons.map((l) => {
      const c = courses.get(l.course_id)!;
      return [l.id, { id: l.id, owner: serOf(c) ? `s:${serOf(c)}` : `c:${c.id}`, kind: zoneKey(c), brands: [`c${c.id}`, ...(c.brandIds ?? [])], createdAt: ts(dateOf(l, c)) || 0, likes: likeN.get(l.id) ?? 0, views: 0 }];
    }),
  );
export const zoneMeta = (lessons: LessonRow[], courses: Map<string, Course>, paths: Map<string, TunePath>, tune: Map<string, number>): Map<string, ReelMeta> =>
  new Map(
    lessons.map((l) => {
      const c = courses.get(l.course_id)!;
      return [l.id, { course: c.id, series: serOf(c), zone: zoneKey(c), w: itemTune(tune, paths.get(l.id)!) }];
    }),
  );
export const zoneWeights = (tune: Map<string, number>) => new Map(ZONES.map((z) => [z, tuneOf(tune, "zone", z)]));

const loadRecKw = async (ctx: Ctx): Promise<{ doc: RecDoc; kw: Map<string, string[]> }> => {
  const doc = await loadRec(ctx.db);
  return { doc, kw: usesKeywords(doc) ? await keywordMap(ctx.db) : new Map() };
};
/** 模擬幾輪「沒有任何身分設定」的動態牆，算出每支影片平常每 100 支會出現幾次（後台的「平常幾支」與自動分配的比例）。 */
const SIM_RUNS = 24;
export function naturalVideos(cand: Candidates, s: ReelsSettings, kw: Map<string, string[]>): RecVideo[] {
  const meta = zoneMeta(cand.lessons, cand.courses, cand.paths, cand.tune);
  const zoneW = zoneWeights(cand.tune);
  const n = new Map<string, number>();
  for (let k = 0; k < SIM_RUNS; k++) {
    const r = seeded(k * 7919 + 1);
    const shuffled = cand.lessons.map((l) => ({ id: l.id, r: r() })).sort((a, b) => a.r - b.r).map((x) => x.id);
    const got = diversify(shuffled, meta, new Set(), s, seeded(k * 104729 + 7), 100, zoneW);
    for (const id of got) n.set(id, (n.get(id) ?? 0) + 100 / Math.max(1, got.length) / SIM_RUNS);
  }
  // 沒被抽到的也給一點點，新分出來的一色才不會是 0。
  return cand.lessons.map((l) => ({ id: l.id, tags: tagsOf(l, cand.courses.get(l.course_id)!, kw.get(l.id)), w: Math.max(0.002, n.get(l.id) ?? 0) }));
}
/** 這種身分的動態牆要用的影片與分色（沒有任何設定＝null，照原本的）。 */
export async function recMix(ctx: Ctx, s: ReelsSettings, cand: Candidates, doc: RecDoc, who: RecWho, kw: Map<string, string[]>, targets?: Record<string, number>): Promise<{ lessons: LessonRow[]; meta: Map<string, ReelMeta>; zoneW: Map<string, number> } | null> {
  if (!hasRules(doc, who)) return null;
  const want = targets ?? (await recTargets(ctx, doc, who, () => naturalVideos(cand, s, kw)));
  const meta = new Map<string, ReelMeta>();
  const lessons = cand.lessons.filter((l) => {
    const c = cand.courses.get(l.course_id)!;
    const tags = tagsOf(l, c, kw.get(l.id));
    const g = groupOf(doc, tags);
    if (blockedBy(doc, who, tags) || !(want[g.id]! > 0)) return false;
    const p = cand.paths.get(l.id)!;
    meta.set(l.id, { course: c.id, series: serOf(c), zone: g.id, w: itemTune(cand.tune, p) * tuneOf(cand.tune, "zone", p.zone) });
    return true;
  });
  if (!lessons.length) return null; // 全部被擋掉（設定錯了）：照原本的，不要讓人看到空白
  return { lessons, meta, zoneW: new Map(Object.entries(want).filter(([, n]) => n > 0)) };
}

/** 短影音動態牆：cursor＝「種子.開始時間.位置」。 */
export async function reelsFeed(ctx: Ctx, cursor: string): Promise<ReelFeed> {
  const me = ctx.session?.sub ?? "";
  const m = /^(\d{1,10})\.(\d{1,15})\.(\d{1,6})$/.exec(cursor);
  const seed = m ? Number(m[1]) : Math.floor(Math.random() * 2 ** 31);
  const now = m ? Number(m[2]) : Date.now();
  const offset = m ? Number(m[3]) : 0;
  const nowIso = new Date(now).toISOString();
  // 設定、候選清單、讚與觀看紀錄全部同時查（杜杜龍 2026-12-22：第一次進短影音約 3 秒，以前一步等一步）。
  primePlan(ctx); // 各身分的分配表也先讀（recMix 要用），不排在後面多等一趟
  const [s, cand, rec, who, [likes, events, likeN]] = await Promise.all([loadReelsSettings(ctx.db), candidates(ctx), loadRecKw(ctx), viewerWho(ctx), Promise.all([
    me ? ctx.db.prepare("SELECT lesson_id AS id, created_at AS at FROM lesson_likes WHERE member_sub = ? AND created_at <= ? ORDER BY created_at DESC LIMIT 2000").bind(me, nowIso).all<{ id: string; at: string }>().then((r) => r.results) : [],
    me ? ctx.db.prepare(`SELECT lesson_id AS id, kind, sec, at FROM reel_events WHERE sub = ? AND at <= ? AND kind IN ('dwell', 'open', 'impression') ORDER BY at DESC LIMIT ${EVENT_MAX}`).bind(me, nowIso).all<{ id: string; kind: string; sec: number; at: string }>().then((r) => r.results) : [],
    allLikes(ctx.db),
  ])]);
  const { courses, paths, tune } = cand;
  // 三種身分各看到什麼（杜杜龍 2026-12-22，core/reel-rec.ts）：這種身分沒有任何設定＝照原本的四大專區輪流。
  const mix = await recMix(ctx, s, cand, rec.doc, who, rec.kw);
  const lessons = mix ? mix.lessons : cand.lessons;
  const feats = featsOf(lessons, courses, likeN);
  const ss = asSpace(s);
  const signals = signalsFrom(ss, {
    likes: likes.map((x) => ({ id: x.id, at: ts(x.at) })),
    saves: [],
    dwells: events.filter((e) => e.kind === "dwell").map((e) => ({ id: e.id, at: ts(e.at), sec: e.sec })),
    opens: events.filter((e) => e.kind === "open").map((e) => ({ id: e.id, at: ts(e.at) })),
  });
  const interest = interestOf(ss, signals, feats, now);
  const seenAfter = now - s.seenHours * 3600_000;
  const seen = new Set(events.filter((e) => e.kind === "impression" && ts(e.at) >= seenAfter).map((e) => e.id));
  const ranked = rankFeed(ss, [...feats.values()], interest, { now, rand: seeded(seed), seen });
  const order = mix
    ? diversify(ranked, mix.meta, seen, { ...s, zoneRotate: 1, exact: true }, seeded(seed ^ 0x5bd1e995), offset + s.pageSize, mix.zoneW)
    : diversify(ranked, zoneMeta(lessons, courses, paths, tune), seen, s, seeded(seed ^ 0x5bd1e995), offset + s.pageSize, zoneWeights(tune));
  const page = order.slice(offset, offset + s.pageSize);
  const byId = new Map(lessons.map((l) => [l.id, l]));
  const items = await buildItems(ctx, s, page.map((id) => byId.get(id)!).filter(Boolean), courses);
  const next = offset + s.pageSize;
  return { items, cursor: next < ranked.length ? `${seed}.${now}.${next}` : null, total: ranked.length, edmEvery: s.edmEvery, picksEvery: s.picksEvery, promoEvery: s.guestPromoEvery };
}

/** 請求的網路位置（密碼猜錯次數用；只存比對碼）。 */
export const ipOf = (ctx: Ctx): string => ctx.req.headers.get("cf-connecting-ip") ?? "";

/**
 * 分享連結打開的那一支（同一堂、同一段）：放在動態牆最前面。at＝網址上的「秒數-密碼」（杜杜龍 2026-12-23）：
 * 密碼不對＝不給影片；沒有密碼的舊網址＝同一支影片、改播當天那一段。
 */
export async function reelOne(ctx: Ctx, id: string, at: string | null): Promise<ReelItem> {
  const s = await loadReelsSettings(ctx.db);
  const { courses, lessons } = await candidates(ctx, true, false);
  const l = lessons.find((x) => x.id === id) ?? fail(404, "not_found", "找不到這支影片，可能已經下架或沒有權限");
  const got = await checkReelAt(ctx.env, ipOf(ctx), l, at, s.clipSec);
  if (!got.ok && got.why === "bad") fail(403, "reel_pass_bad", "這個短影音連結不正確");
  if (!got.ok && got.why === "wait") fail(403, "reel_pass_wait", "連結打錯太多次，請 10 分鐘後再試");
  const [it] = await buildItems(ctx, s, [l], courses, got.ok ? got.start : undefined);
  return it!;
}

/**
 * 短影音字幕（杜杜龍 2026-12-22：有字幕時間軸就強制顯示）：這一堂 [from, to] 這一段的 CC 字幕，
 * 斷句與時間軸一律沿用課程播放器的同一份（media-tr.ts 的 lessonCaptions → contract/transcribe.ts），不另寫。
 * 只檢查是四大專區、已上架、不是私密連結的課（和試看同一個範圍），不必查完整課程清單（快）。
 * at＝「秒數-密碼」（杜杜龍 2026-12-23）：和影片同一組密碼，不對就沒有字幕；一次只給那一段。
 */
export async function reelCaptions(ctx: Ctx, id: string, at: string | null): Promise<{ size: number; cues: CaptionCue[] }> {
  const l = await ctx.db
    .prepare(
      `SELECT l.id, l.start_seconds, l.end_seconds, COALESCE(l.duration_minutes, 0) AS duration_minutes FROM lessons l JOIN courses c ON c.id = l.course_id
       WHERE l.id = ? AND c.status = 'published' AND COALESCE(c.hide_home, 0) = 0 AND c.view_scope NOT LIKE 'link_%' AND l.media_type IN ('youtube', 'mux')
         AND (c.host_center_key IS NOT NULL OR c.zone IN ('hglobal', 'amway_material', 'amway_brand'))`,
    )
    .bind(id)
    .first<ClipLesson>();
  const s = await loadReelsSettings(ctx.db);
  const got = l ? await checkReelAt(ctx.env, ipOf(ctx), l, at, s.clipSec) : null;
  if (!l || !got?.ok) return { size: 2, cues: [] };
  const from = got.start;
  const to = Math.min(from + s.clipSec, lessonSpan(l).hi ?? Infinity);
  const cc = await lessonCaptions(ctx.db, id);
  if (!cc.enabled) return { size: cc.size, cues: [] };
  return { size: cc.size, cues: cc.cues.filter((c) => c.e > from - 1 && c.s < to + 1) };
}

/**
 * 短影音觀看次數（杜杜龍 2026-12-22）：每支播放滿 3 秒算一次（訪客也算；前端同一支只送一次），加到這一支教材的觀看次數（page_views kind='lesson'）與這門課的點閱數
 * （page_views kind='course'，沿用 bumpView），課程封面的「N 點閱」一起增加。只算四大專區、已上架的課；回傳加了幾次。
 */
export async function countReelViews(db: D1Database, ids: string[]): Promise<number> {
  const uniq = [...new Set(ids)].slice(0, 30);
  if (!uniq.length) return 0;
  const { results } = await db
    .prepare(`SELECT l.id, l.course_id AS c FROM lessons l JOIN courses c ON c.id = l.course_id WHERE l.id IN (${marks(uniq.length)}) AND c.status = 'published' AND (c.host_center_key IS NOT NULL OR c.zone IN ('hglobal', 'amway_material', 'amway_brand'))`)
    .bind(...uniq)
    .all<{ id: string; c: string }>();
  // 課程封面的點閱照舊一起加；另外記在這一支教材自己（短影音顯示的「觀看」，杜杜龍 2026-12-22）。
  for (const r of results) await Promise.all([bumpView(db, "course", r.c), bumpView(db, "lesson", r.id)]);
  return results.length;
}

/** 為你推薦（四張）：隨機推薦系列、課程、會員公開的我的最愛清單。 */
export async function reelPicks(ctx: Ctx): Promise<ReelPick[]> {
  const me = ctx.session?.sub ?? "";
  const [list, doc, who] = await Promise.all([listCourses(ctx, false), loadRec(ctx.db), viewerWho(ctx)]);
  // 對這種身分「不出現」的標籤（例如非安麗會員的培訓、事業），四格也不推薦那些課程與系列。
  const all = list.filter((c) => c.status === "published" && !c.hideFromHome && inReelZones(c) && !blockedBy(doc, who, tagsOf({ brand_id: null, brand_ids: null, categories: null }, c)));
  const rand = seeded(Math.floor(Math.random() * 2 ** 31));
  const shuffle = <T>(a: T[]) => {
    const x = [...a];
    for (let i = x.length - 1; i > 0; i--) {
      const k = Math.floor(rand() * (i + 1));
      [x[i], x[k]] = [x[k]!, x[i]!];
    }
    return x;
  };
  const seriesMap = new Map<string, Course>();
  for (const c of all) if (serOf(c) && !seriesMap.has(serOf(c))) seriesMap.set(serOf(c), c);
  const seriesNames = shuffle([...seriesMap.keys()]).slice(0, 6);
  const titles = seriesNames.length ? (await ctx.db.prepare(`SELECT series, title FROM series_settings WHERE series IN (${marks(seriesNames.length)})`).bind(...seriesNames).all<{ series: string; title: string }>()).results : [];
  const tOf = new Map(titles.filter((t) => t.title?.trim()).map((t) => [t.series, t.title.trim()]));
  const seriesPicks: ReelPick[] = seriesNames.map((n) => {
    const c = seriesMap.get(n)!;
    return { kind: "series", key: n, title: tOf.get(n) ?? n, sub: "系列", imageUrl: c.seriesCoverUrl || c.seriesEdmUrl || c.coverUrl || c.edmUrl, href: `/series/${encodeURIComponent(n)}`, subscribed: false };
  });
  const coursePicks: ReelPick[] = shuffle(all.filter((c) => !serOf(c) || c.enrollment == null))
    .slice(0, 6)
    .map((c) => ({ kind: "course", key: c.id, title: c.title, sub: c.isList ? "教材清單" : "課程", imageUrl: c.coverUrl || c.edmUrl || c.seriesCoverUrl || c.seriesEdmUrl, href: `/course/${c.id}`, subscribed: false }));
  const lists = await ctx.db
    .prepare("SELECT l.id, l.title, l.slug, l.number AS num, l.owner_name AS name FROM my_lists l WHERE (SELECT COUNT(*) FROM my_list_items i WHERE i.list_id = l.id) >= 3 AND l.owner_sub <> ? ORDER BY RANDOM() LIMIT 4")
    .bind(me)
    .all<{ id: string; title: string; slug: string; num: string; name: string }>()
    .then((r) => r.results)
    .catch(() => [] as { id: string; title: string; slug: string; num: string; name: string }[]);
  const listPicks: ReelPick[] = lists.filter((l) => l.num && l.slug).map((l) => ({ kind: "list", key: l.id, title: l.title, sub: l.name ? `${l.name}的我的最愛` : "我的最愛", imageUrl: null, href: `/${l.num}/${l.slug}`, subscribed: false }));
  // 四張：系列、課程至少各一張，清單有就放一張，其餘隨機補。
  // 四張要來自不同來源（杜杜龍 2026-12-22「四宮格都要來自四大來源，不同的系列、中心…」）：專區、系列、中心都不重複；湊不滿四張才依序放寬（先放寬專區、再放寬中心）。
  const srcOf = new Map<string, { zone: string; series: string; center: string }>();
  for (const n of seriesNames) { const c = seriesMap.get(n)!; srcOf.set(`series:${n}`, { zone: zoneKey(c) ?? "", series: n, center: c.hostUnit ?? "" }); }
  for (const c of all) srcOf.set(`course:${c.id}`, { zone: zoneKey(c) ?? "", series: serOf(c), center: c.hostUnit ?? "" });
  const pool = shuffle([...seriesPicks.slice(1), ...coursePicks.slice(1), ...listPicks.slice(1)]);
  const order = [seriesPicks[0], coursePicks[0], listPicks[0], ...pool].filter((x): x is ReelPick => !!x);
  const out: ReelPick[] = [];
  for (const level of [3, 2, 1, 0]) {
    const used = { zone: new Set<string>(), series: new Set<string>(), center: new Set<string>() };
    const take = (p: ReelPick) => {
      const a = srcOf.get(`${p.kind}:${p.key}`);
      if (!a) return true; // 會員的我的最愛清單：不屬於任何專區、系列、中心
      if (a.series && used.series.has(a.series)) return false;
      if (level >= 2 && a.center && used.center.has(a.center)) return false;
      if (level >= 3 && a.zone && used.zone.has(a.zone)) return false;
      return true;
    };
    const mark = (p: ReelPick) => {
      const a = srcOf.get(`${p.kind}:${p.key}`);
      if (a) (a.zone && used.zone.add(a.zone), a.series && used.series.add(a.series), a.center && used.center.add(a.center));
    };
    out.length = 0;
    for (const p of order) if (out.length < 4 && (level === 0 || take(p))) (out.push(p), mark(p));
    if (out.length >= 4 || level === 0) break;
  }
  // 有直式原圖就優先用直式（杜杜龍 2026-12-22）：課程看自己的海報（自己沒有任何圖才看系列的）；系列看系列海報，不是直式就用系列裡最近一門課的直式海報。
  const artOf = (p: ReelPick): string[] => {
    const c = p.kind === "course" ? all.find((x) => x.id === p.key) : null;
    const own = c ? [c.edmUrl, c.coverUrl || c.edmUrl ? null : c.seriesEdmUrl] : p.kind === "series" ? [seriesMap.get(p.key)?.seriesEdmUrl, ...all.filter((x) => serOf(x) === p.key).sort((a, b) => (b.eventStart ?? "").localeCompare(a.eventStart ?? "")).map((x) => x.edmUrl)] : [];
    return own.filter((u): u is string => !!u);
  };
  const tall = await tallArt(ctx, out.flatMap(artOf));
  for (const p of out) p.imageUrl = artOf(p).find((u) => tall.has(u)) ?? p.imageUrl;
  if (me && out.length) {
    const keys = out.map((p) => (p.kind === "series" ? seriesSubKey(p.key) : p.kind === "course" ? courseSubKey(p.key) : ""));
    const subs = (await ctx.db.prepare(`SELECT center_key AS k FROM center_subscriptions WHERE member_sub = ? AND center_key IN (${marks(keys.length)})`).bind(me, ...keys).all<{ k: string }>()).results;
    const set = new Set(subs.map((x) => x.k));
    out.forEach((p, i) => (p.subscribed = set.has(keys[i]!)));
  }
  return shuffle(out);
}

/** 本月（台灣時間）YYYY-MM、EDM 活動日期範圍（本月往前 back 個月的 1 號～往後 ahead 個月的月底；ahead≥99＝不限）。 */
export function months(back = 1, ahead = 99, now = Date.now()): { ym: string; from: string; to: string | null } {
  const d = new Date(now + 8 * 3600_000);
  const y = d.getUTCFullYear();
  const mo = d.getUTCMonth();
  const from = new Date(Date.UTC(y, mo - back, 1)).toISOString().slice(0, 10);
  const to = ahead >= 99 ? null : new Date(Date.UTC(y, mo + ahead + 1, 0)).toISOString().slice(0, 10);
  return { ym: `${y}-${String(mo + 1).padStart(2, "0")}`, from, to };
}

/**
 * 當月課表（隨機兩個中心各一張，放在同一格上下並排；杜杜龍 2026-12-22，取代「自己的中心優先」——那樣每次都是同一個中心）
 * ＋三張隨機 EDM（活動月份範圍照後台「課表與 EDM 出現條件」，預設上個月起）。
 */
export async function reelEdmGrid(ctx: Ctx): Promise<ReelEdmCard[]> {
  const st = await loadReelsSettings(ctx.db);
  const { ym, from, to } = months(st.edmMonthsBack, st.edmMonthsAhead);
  const out: ReelEdmCard[] = [];
  const { results: sch } = await ctx.db
    .prepare("SELECT s.center_key AS k, s.image_key, s.version, s.center_label AS name FROM center_schedules s WHERE s.ym = ? ORDER BY RANDOM() LIMIT 2")
    .bind(ym)
    .all<{ k: string; image_key: string; version: number; name: string | null }>()
    .catch(() => ({ results: [] }));
  const [first, second] = sch.map((x): Omit<ReelEdmCard, "also"> => {
    const label = x.name || x.k;
    return { kind: "schedule", key: `schedule:${x.k}:${ym}`, url: pubUrl(x.image_key, x.version), title: `${label} ${Number(ym.slice(5))} 月課表`, href: `/courses?center=${encodeURIComponent(label)}`, date: `${ym}-01`, center: label };
  });
  if (first) out.push(second ? { ...first, also: second } : first);
  const { results } = await ctx.db
    .prepare(
      `SELECT cm.id, cm.r2_key, cm.height > cm.width AS tall, cm.center_key, cm.course_id, c.title, c.cover_key, c.art_version AS cover_v,
         COALESCE((SELECT n.center_label FROM center_names n WHERE n.center_key = cm.center_key), (SELECT s.center_label FROM center_schedules s WHERE s.center_key = cm.center_key AND s.center_label IS NOT NULL LIMIT 1), cm.center_key) AS center,
         CASE WHEN cm.course_id IS NOT NULL AND c.event_start IS NOT NULL AND c.event_start <> '' THEN substr(COALESCE(NULLIF(c.event_end, ''), c.event_start), 1, 10) ELSE cm.event_date END AS d
       FROM cover_media cm LEFT JOIN courses c ON c.id = cm.course_id
       WHERE cm.owner_kind = 'center' AND cm.scope = 'edm' AND cm.kind = 'image' AND cm.center_key IS NOT NULL AND cm.center_key <> ''
         AND (cm.course_id IS NULL OR (c.status = 'published' AND c.view_scope NOT LIKE 'link_%'))
       ORDER BY RANDOM() LIMIT 40`,
    )
    .all<{ id: string; r2_key: string; tall: number; center_key: string; course_id: string | null; title: string | null; cover_key: string | null; cover_v: number | null; d: string | null; center: string }>();
  // 四格要來自不同中心（杜杜龍 2026-12-22）：課表那一格的兩個中心也算；不同中心湊不滿才用同中心的補滿。
  const inRange = results.filter((r) => (r.d ? r.d.slice(0, 10) >= from && (!to || r.d.slice(0, 10) <= to) : st.edmUndated === 1));
  const seen = new Set(sch.map((x) => x.k));
  const distinct = inRange.filter((r) => !seen.has(r.center_key) && (seen.add(r.center_key), true));
  const edms = [...distinct, ...inRange.filter((r) => !distinct.includes(r))].slice(0, 4 - out.length);
  // 海報本身是直式就直接用海報（格子是直的，整張放得最大）；海報是橫式才改用活動自己設定的封面
  for (const r of edms) out.push({ kind: "edm", key: r.id, url: pubUrl(r.r2_key, 0), ...(r.cover_key && !r.tall ? { coverUrl: pubUrl(r.cover_key, r.cover_v ?? 0) } : {}), title: r.title ?? "", href: r.course_id ? `/course/${r.course_id}` : null, date: r.d, center: r.center });
  return out;
}

/** 後台「短影音播放頻率」的樹狀清單（全部列出，包含設成不出現的）。 */
export async function reelsTuneTree(ctx: Ctx) {
  const { courses, lessons, paths, tune } = await candidates(ctx, true);
  const seriesNames = [...new Set([...courses.values()].map((c) => serOf(c)).filter(Boolean))];
  const titles = seriesNames.length ? await ctx.db.prepare(`SELECT series, title FROM series_settings WHERE series IN (${marks(seriesNames.length)})`).bind(...seriesNames).all<{ series: string; title: string }>().then((r) => r.results).catch(() => [] as { series: string; title: string }[]) : [];
  const { blocks } = await blocksOf(ctx.db, [...courses.keys()]);
  return tuneTree(
    lessons.map((l) => ({ id: l.id, path: paths.get(l.id)! })),
    { courseTitle: new Map([...courses.values()].map((c) => [c.id, c.title])), seriesTitle: new Map(titles.filter((t) => t.title?.trim()).map((t) => [t.series, t.title.trim()])), blocks, lessonTitle: new Map(lessons.map((l) => [l.id, l.title])) },
    tune,
  );
}
