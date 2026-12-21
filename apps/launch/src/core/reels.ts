/**
 * 首頁短影音（杜杜龍 2026-12-21，規則見 docs/rules/reels-home.md）。
 *
 * 來源：課程頁四個專區（寰宇課程 hglobal、寰宇教育中心＝中心主辦的課、安麗官方資源 amway_material、安麗品牌館 amway_brand）
 *   裡、看的人在課程頁看得到的課程（和課程頁同一份 listCourses：誰能瀏覽、私密連結、非寰宇限制都一樣），
 *   底下有影片（YouTube、Mux）的教材；純聲音、沒有影片的教材（簡報、文件、照片、連結）不放；勾了「不顯示在首頁」的課不放。
 *   用查詢條件取，未來新增進四個專區的課程自動包含。
 * 權限：獎銜不符、沒報名的課照樣出現（宣傳用），但只有「能看」（canWatch：已報名、本來就能看）的才給試看片段；其他只給封面。
 * 推薦：沿用Line雲端頻道的演算法（core/space.ts 的 rankFeed）：特徵＝系列（或課程）、專區、品牌、課程；訊號＝按讚、停留、看完整版。
 * 一輪不重複：游標＝「種子.開始時間.位置」；一輪看完前端不帶游標重新要，換新種子＝新順序、每支換不同的一段。
 */
import { centerKey } from "../central.ts";
import { cleanReelsSettings, clipRange, DEFAULT_REELS_SETTINGS, UNCATEGORIZED, type ReelEdmCard, type ReelFeed, type ReelItem, type ReelPick, type ReelsSettings, type SpaceSettings } from "../contract.ts";
import type { D1Database } from "../d1.ts";
import { fail, type Ctx } from "./base.ts";
import { canWatch, courseSubKey, pubUrl, seriesSubKey } from "./course-admin.ts";
import { listCourses } from "./courses.ts";
import { interestOf, rankFeed, seeded, signalsFrom, type SpaceFeat } from "./space.ts";

const EVENT_MAX = 3000;
type Course = Awaited<ReturnType<typeof listCourses>>[number];
type LessonRow = { id: string; course_id: string; title: string; media_type: "youtube" | "mux"; media_ref: string; start_seconds: number | null; end_seconds: number | null; duration_minutes: number; event_date: string | null; cover_key: string | null; poster_key: string | null; frame_key: string | null; art_version: number };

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
/** 字串雜湊（片段起點用：同一個種子、同一堂＝同一段，翻頁重新整理也一樣）。 */
export function hashOf(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}
/** 是不是四個專區之一的課（寰宇課程、安麗官方資源、安麗品牌館；中心主辦＝寰宇教育中心）。 */
export const inReelZones = (c: Pick<Course, "zone" | "centerCourse">) => c.centerCourse || c.zone === "hglobal" || c.zone === "amway_material" || c.zone === "amway_brand";
const zoneKey = (c: Course) => (c.centerCourse ? "centers" : c.zone);
const ytPoster = (id: string) => `https://i.ytimg.com/vi/${encodeURIComponent(id)}/hqdefault.jpg`;

/** 演算法沿用Line雲端頻道的設定格式：類型多樣性在短影音不用（專區只有四種）。 */
const asSpace = (s: ReelsSettings): SpaceSettings => ({ ...s, maxSameKind: 999, wKindMix: 0, wSave: 0 });

/** 看的人看得到的短影音候選：課程（依 id）＋有影片的教材。 */
async function candidates(ctx: Ctx): Promise<{ courses: Map<string, Course>; lessons: LessonRow[] }> {
  const all = await listCourses(ctx, false);
  const courses = new Map(all.filter((c) => c.status === "published" && !c.hideFromHome && inReelZones(c)).map((c) => [c.id, c]));
  const { results } = await ctx.db
    .prepare(
      `SELECT l.id, l.course_id, l.title, l.media_type, l.media_ref, l.start_seconds, l.end_seconds, COALESCE(l.duration_minutes, 0) AS duration_minutes, l.event_date, l.cover_key, l.poster_key, l.frame_key, COALESCE(l.art_version, 0) AS art_version
       FROM lessons l JOIN courses c ON c.id = l.course_id
       WHERE c.status = 'published' AND l.media_type IN ('youtube', 'mux') AND l.media_ref IS NOT NULL AND l.media_ref <> '' AND l.is_full = 0
       ORDER BY l.course_id, l.position`,
    )
    .all<LessonRow>();
  return { courses, lessons: results.filter((l) => courses.has(l.course_id)) };
}

/** 一堂教材的日期（教材日期＞課程活動日期＞上架日期）。 */
const dateOf = (l: LessonRow, c: Course) => (l.event_date || c.eventStart || c.createdAt || "").slice(0, 10);
/** 片段：教材自己的起訖秒數內（沒有結束秒數就用長度推算）。 */
function clipOf(l: LessonRow, len: number, r: number) {
  const lo = l.start_seconds ?? 0;
  const hi = l.end_seconds ?? (l.duration_minutes > 0 ? lo + l.duration_minutes * 60 : null);
  return clipRange(lo, hi, len, r);
}

/** 把一頁的教材組成畫面要的資料（權限、讚、留言數、訂閱、系列標題）。 */
async function buildItems(ctx: Ctx, s: ReelsSettings, rows: LessonRow[], courses: Map<string, Course>, seed: number, forceStart?: number): Promise<ReelItem[]> {
  if (!rows.length) return [];
  const me = ctx.session?.sub ?? "";
  const ids = rows.map((r) => r.id);
  const cids = [...new Set(rows.map((r) => r.course_id))];
  const seriesNames = [...new Set(cids.map((id) => serOf(courses.get(id))).filter(Boolean))];
  const subKeys = cids.map((id) => {
    const c = courses.get(id)!;
    return serOf(c) ? seriesSubKey(serOf(c)) : courseSubKey(id);
  });
  const watchable = new Map<string, boolean>();
  const [likes, mine, cmts, subs, titles, descs] = await Promise.all([
    ctx.db.prepare(`SELECT lesson_id AS id, COUNT(*) AS n FROM lesson_likes WHERE lesson_id IN (${marks(ids.length)}) GROUP BY lesson_id`).bind(...ids).all<{ id: string; n: number }>().then((r) => r.results),
    me ? ctx.db.prepare(`SELECT lesson_id AS id FROM lesson_likes WHERE member_sub = ? AND lesson_id IN (${marks(ids.length)})`).bind(me, ...ids).all<{ id: string }>().then((r) => r.results) : [],
    ctx.db.prepare(`SELECT course_id AS id, COUNT(*) AS n FROM course_comments WHERE status = 'visible' AND course_id IN (${marks(cids.length)}) GROUP BY course_id`).bind(...cids).all<{ id: string; n: number }>().then((r) => r.results).catch(() => [] as { id: string; n: number }[]),
    me ? ctx.db.prepare(`SELECT center_key AS k FROM center_subscriptions WHERE member_sub = ? AND center_key IN (${marks(subKeys.length)})`).bind(me, ...subKeys).all<{ k: string }>().then((r) => r.results) : [],
    seriesNames.length ? ctx.db.prepare(`SELECT series, title FROM series_settings WHERE series IN (${marks(seriesNames.length)})`).bind(...seriesNames).all<{ series: string; title: string }>().then((r) => r.results).catch(() => [] as { series: string; title: string }[]) : [],
    ctx.db.prepare(`SELECT id, COALESCE(description, '') AS d FROM courses WHERE id IN (${marks(cids.length)})`).bind(...cids).all<{ id: string; d: string }>().then((r) => r.results),
    // 能不能試看：和播放同一個判斷（canWatch）；一門課查一次。
    Promise.all(cids.map(async (id) => watchable.set(id, await canWatch(ctx, id, { soft: true }).catch(() => false)))),
  ]);
  const likeN = new Map(likes.map((x) => [x.id, x.n]));
  const liked = new Set(mine.map((x) => x.id));
  const cmtN = new Map(cmts.map((x) => [x.id, x.n]));
  const subbed = new Set(subs.map((x) => x.k));
  const descOf = new Map(descs.map((x) => [x.id, x.d]));
  const titleOf = new Map(titles.filter((t) => t.title?.trim()).map((t) => [t.series, t.title.trim()]));
  return rows.map((l): ReelItem => {
    const c = courses.get(l.course_id)!;
    const series = serOf(c);
    const playable = watchable.get(l.course_id) === true;
    const r = seeded(seed ^ hashOf(l.id))();
    let clip = clipOf(l, s.clipSec, r);
    if (forceStart != null) clip = { start: forceStart, end: forceStart + s.clipSec };
    const own = l.poster_key ? pubUrl(l.poster_key, l.art_version) : l.cover_key ? pubUrl(l.cover_key, l.art_version) : l.frame_key ? pubUrl(l.frame_key, 0) : null;
    const pending = c.enrollment === "pending";
    return {
      id: l.id,
      courseId: c.id,
      title: l.title,
      courseTitle: c.title,
      series,
      seriesTitle: series ? titleOf.get(series) ?? series : "",
      avatarUrl: c.coverUrl || c.seriesCoverUrl || c.edmUrl || c.seriesEdmUrl || null,
      posterUrl: own || (l.media_type === "youtube" ? ytPoster(l.media_ref) : null) || c.edmUrl || c.coverUrl || null,
      description: (c.subtitle ? `${c.subtitle}\n` : "") + (descOf.get(c.id) ?? ""),
      date: dateOf(l, c),
      media: l.media_type,
      playable,
      youtubeId: playable && l.media_type === "youtube" ? l.media_ref : null,
      clipStart: clip.start,
      clipEnd: clip.end,
      likes: likeN.get(l.id) ?? 0,
      liked: liked.has(l.id),
      comments: cmtN.get(c.id) ?? 0,
      subKind: series ? "series" : "course",
      subscribed: subbed.has(series ? seriesSubKey(series) : courseSubKey(c.id)),
      lockText: playable ? null : !ctx.session ? "登入並報名後就能看完整版" : pending ? "報名審核中，通過後就能看完整版" : "報名後就能看完整版",
      href: `/course/${c.id}?lesson=${l.id}`,
    };
  });
}

/** 短影音動態牆：cursor＝「種子.開始時間.位置」。 */
export async function reelsFeed(ctx: Ctx, cursor: string): Promise<ReelFeed> {
  const s = await loadReelsSettings(ctx.db);
  const me = ctx.session?.sub ?? "";
  const m = /^(\d{1,10})\.(\d{1,15})\.(\d{1,6})$/.exec(cursor);
  const seed = m ? Number(m[1]) : Math.floor(Math.random() * 2 ** 31);
  const now = m ? Number(m[2]) : Date.now();
  const offset = m ? Number(m[3]) : 0;
  const { courses, lessons } = await candidates(ctx);
  const nowIso = new Date(now).toISOString();
  const [likes, events, allLikes] = await Promise.all([
    me ? ctx.db.prepare("SELECT lesson_id AS id, created_at AS at FROM lesson_likes WHERE member_sub = ? AND created_at <= ? ORDER BY created_at DESC LIMIT 2000").bind(me, nowIso).all<{ id: string; at: string }>().then((r) => r.results) : [],
    me ? ctx.db.prepare(`SELECT lesson_id AS id, kind, sec, at FROM reel_events WHERE sub = ? AND at <= ? AND kind IN ('dwell', 'open', 'impression') ORDER BY at DESC LIMIT ${EVENT_MAX}`).bind(me, nowIso).all<{ id: string; kind: string; sec: number; at: string }>().then((r) => r.results) : [],
    ctx.db.prepare("SELECT lesson_id AS id, COUNT(*) AS n FROM lesson_likes GROUP BY lesson_id").all<{ id: string; n: number }>().then((r) => r.results),
  ]);
  const likeN = new Map(allLikes.map((x) => [x.id, x.n]));
  const feats = new Map<string, SpaceFeat>(
    lessons.map((l) => {
      const c = courses.get(l.course_id)!;
      return [l.id, { id: l.id, owner: serOf(c) ? `s:${serOf(c)}` : `c:${c.id}`, kind: zoneKey(c), brands: [`c${c.id}`, ...(c.brandIds ?? [])], createdAt: ts(dateOf(l, c)) || 0, likes: likeN.get(l.id) ?? 0, views: 0 }];
    }),
  );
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
  const order = rankFeed(ss, [...feats.values()], interest, { now, rand: seeded(seed), seen });
  const page = order.slice(offset, offset + s.pageSize);
  const byId = new Map(lessons.map((l) => [l.id, l]));
  const items = await buildItems(ctx, s, page.map((id) => byId.get(id)!).filter(Boolean), courses, seed);
  const next = offset + s.pageSize;
  return { items, cursor: next < order.length ? `${seed}.${now}.${next}` : null, total: order.length, gridEvery: s.gridEvery, gridMode: s.gridMode };
}

/** 分享連結打開的那一支（同一堂、同一段）：放在動態牆最前面。 */
export async function reelOne(ctx: Ctx, id: string, start: number | null): Promise<ReelItem> {
  const s = await loadReelsSettings(ctx.db);
  const { courses, lessons } = await candidates(ctx);
  const l = lessons.find((x) => x.id === id) ?? fail(404, "not_found", "找不到這支影片，可能已經下架或沒有權限");
  const [it] = await buildItems(ctx, s, [l], courses, Math.floor(Math.random() * 2 ** 31), start != null && Number.isFinite(start) && start >= 0 ? Math.floor(start) : undefined);
  return it!;
}

/** 按讚之前確認看得到這一堂。 */
export async function requireReel(ctx: Ctx, id: string): Promise<void> {
  const { lessons } = await candidates(ctx);
  if (!lessons.some((l) => l.id === id)) fail(404, "not_found", "找不到這支影片，可能已經下架或沒有權限");
}

/** 為你推薦（四張）：隨機推薦系列、課程、會員公開的我的最愛清單。 */
export async function reelPicks(ctx: Ctx): Promise<ReelPick[]> {
  const me = ctx.session?.sub ?? "";
  const all = (await listCourses(ctx, false)).filter((c) => c.status === "published" && !c.hideFromHome && inReelZones(c));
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
  const pool = shuffle([...seriesPicks.slice(1), ...coursePicks.slice(1), ...listPicks.slice(1)]);
  const out = [seriesPicks[0], coursePicks[0], listPicks[0], ...pool].filter((x): x is ReelPick => !!x).slice(0, 4);
  if (me && out.length) {
    const keys = out.map((p) => (p.kind === "series" ? seriesSubKey(p.key) : p.kind === "course" ? courseSubKey(p.key) : ""));
    const subs = (await ctx.db.prepare(`SELECT center_key AS k FROM center_subscriptions WHERE member_sub = ? AND center_key IN (${marks(keys.length)})`).bind(me, ...keys).all<{ k: string }>()).results;
    const set = new Set(subs.map((x) => x.k));
    out.forEach((p, i) => (p.subscribed = set.has(keys[i]!)));
  }
  return shuffle(out);
}

/** 本月（台灣時間）YYYY-MM 與上個月第一天。 */
function months(now = Date.now()): { ym: string; lastStart: string } {
  const d = new Date(now + 8 * 3600_000);
  const y = d.getUTCFullYear();
  const mo = d.getUTCMonth();
  const prev = new Date(Date.UTC(y, mo - 1, 1));
  return { ym: `${y}-${String(mo + 1).padStart(2, "0")}`, lastStart: prev.toISOString().slice(0, 10) };
}

/** 當月中心課表（使用者所屬中心，沒有就隨機一個有本月課表的中心）＋三張隨機 EDM（上個月起已結束或還沒結束的都可以）。 */
export async function reelEdmGrid(ctx: Ctx, center: string): Promise<ReelEdmCard[]> {
  const { ym, lastStart } = months();
  const out: ReelEdmCard[] = [];
  const key = center ? centerKey(center) : "";
  const sch = await ctx.db
    .prepare(`SELECT s.center_key AS k, s.image_key, s.version, s.center_label AS name FROM center_schedules s WHERE s.ym = ?1 ${key ? "ORDER BY (s.center_key = ?2) DESC, RANDOM()" : "ORDER BY RANDOM()"} LIMIT 1`)
    .bind(...(key ? [ym, key] : [ym]))
    .first<{ k: string; image_key: string; version: number; name: string | null }>()
    .catch(() => null);
  if (sch) {
    const label = sch.name || (key === sch.k ? center : "") || sch.k;
    out.push({ kind: "schedule", key: `schedule:${sch.k}:${ym}`, url: pubUrl(sch.image_key, sch.version), title: `${label} ${Number(ym.slice(5))} 月課表`, href: `/courses?center=${encodeURIComponent(label)}`, date: `${ym}-01` });
  }
  const { results } = await ctx.db
    .prepare(
      `SELECT cm.id, cm.r2_key, cm.center_key, cm.course_id, c.title,
         CASE WHEN cm.course_id IS NOT NULL AND c.event_start IS NOT NULL AND c.event_start <> '' THEN substr(COALESCE(NULLIF(c.event_end, ''), c.event_start), 1, 10) ELSE cm.event_date END AS d
       FROM cover_media cm LEFT JOIN courses c ON c.id = cm.course_id
       WHERE cm.owner_kind = 'center' AND cm.scope = 'edm' AND cm.kind = 'image' AND cm.center_key IS NOT NULL AND cm.center_key <> ''
         AND (cm.course_id IS NULL OR (c.status = 'published' AND c.view_scope NOT LIKE 'link_%'))
       ORDER BY RANDOM() LIMIT 40`,
    )
    .all<{ id: string; r2_key: string; center_key: string; course_id: string | null; title: string | null; d: string | null }>();
  const edms = results.filter((r) => !r.d || r.d >= lastStart).slice(0, 4 - out.length);
  for (const r of edms) out.push({ kind: "edm", key: r.id, url: pubUrl(r.r2_key, 0), title: r.title ?? "", href: r.course_id ? `/course/${r.course_id}` : null, date: r.d });
  return out;
}
