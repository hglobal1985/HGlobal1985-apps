/**
 * 全站統計總覽（杜杜龍 2026-12-22）：後台一頁看懂全站——課程總時數、堂數、會員人數、使用人數、今日登入、
 * 新增訂閱、觀看次數、按讚、留言、報名、完成教材，外加每日趨勢、開站時段、裝置與各種排行。
 * 期間（今天／7／30／90 天）只影響「新增」「趨勢」「排行裡的裝置與活躍會員」；累計數字不受期間影響。
 * 日期一律台灣時間；杜杜龍本人的操作不列入（daily_active、usage_stats 都已排除）。
 */
import type { D1Database } from "../d1.ts";
import { ZONES, zoneOf, type OverviewBar, type OverviewRank, type OverviewTile, type OverviewTrend, type SiteOverview } from "../contract.ts";

type Row = Record<string, unknown>;
const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : Number(v) || 0);
const twDay = (ms = Date.now()) => new Date(ms + 8 * 3600_000).toISOString().slice(0, 10);
/** 時間欄位換成台灣日期（ISO 或 'YYYY-MM-DD HH:MM:SS' 都可以）。 */
const D = (col: string) => `date(${col}, '+8 hours')`;

export async function siteOverview(db: D1Database, daysRaw: number): Promise<SiteOverview> {
  const days = [1, 7, 30, 90].includes(daysRaw) ? daysRaw : 30;
  const today = twDay();
  const since = twDay(Date.now() - (days - 1) * 86400_000);
  const dayList = Array.from({ length: days }, (_, i) => twDay(Date.now() - (days - 1 - i) * 86400_000));
  const all = async (sql: string, ...args: unknown[]) => (await db.prepare(sql).bind(...args).all<Row>()).results;
  const one = async (sql: string, ...args: unknown[]) => (await db.prepare(sql).bind(...args).first<Row>()) ?? {};

  const [courseRows, courseStat, members, newMembers, actToday, actYesterday, actPeriod, visits, push, views, viewsNew, likes, likesNew, guestLikes, subs, subsNew, comments, commentsNew, enroll, enrollNew, done, doneNew] = await Promise.all([
    all(`SELECT c.id, c.zone, c.is_list, c.series, COUNT(l.id) AS n, COALESCE(SUM(l.duration_minutes), 0) AS m FROM courses c LEFT JOIN lessons l ON l.course_id = c.id WHERE c.status = 'published' GROUP BY c.id`),
    one(`SELECT SUM(status = 'draft') AS draft, SUM(status = 'archived') AS arch, COUNT(DISTINCT CASE WHEN status = 'published' AND COALESCE(host_center_key, '') <> '' THEN host_center_key END) AS centers FROM courses`),
    one(`SELECT COUNT(*) AS n FROM member_contacts`),
    one(`SELECT COUNT(*) AS n FROM (SELECT MIN(day) AS d FROM daily_active WHERE member = 1 GROUP BY who) WHERE d >= ?`, since),
    one(`SELECT SUM(member = 1) AS m, COUNT(*) AS a FROM daily_active WHERE day = ?`, today),
    one(`SELECT SUM(member = 1) AS m, COUNT(*) AS a FROM daily_active WHERE day = ?`, twDay(Date.now() - 86400_000)),
    one(`SELECT COUNT(DISTINCT CASE WHEN member = 1 THEN who END) AS m, COUNT(DISTINCT who) AS a FROM daily_active WHERE day >= ?`, since),
    one(`SELECT COALESCE(SUM(n), 0) AS n FROM usage_stats WHERE kind = 'visit' AND admin = 0 AND day >= ?`, since),
    one(`SELECT COUNT(*) AS n, COUNT(DISTINCT member_sub) AS m FROM push_subscriptions`),
    one(`SELECT COALESCE(SUM(total), 0) AS n FROM page_views WHERE kind = 'lesson'`),
    one(`SELECT (SELECT COUNT(*) FROM reel_events WHERE kind = 'dwell' AND sec >= 3 AND ${D("at")} >= ?1) + (SELECT COUNT(*) FROM lesson_watch WHERE ${D("updated_at")} >= ?1) AS n`, since),
    one(`SELECT COUNT(*) AS n, COUNT(DISTINCT member_sub) AS m FROM lesson_likes`),
    one(`SELECT COUNT(*) AS n FROM lesson_likes WHERE ${D("created_at")} >= ?`, since),
    one(`SELECT COALESCE(SUM(n), 0) AS n FROM lesson_guest_likes`),
    one(`SELECT (SELECT COUNT(*) FROM center_subscriptions) + (SELECT COUNT(*) FROM channel_subs) + (SELECT COUNT(*) FROM brand_subs) AS n,
      (SELECT COUNT(DISTINCT member_sub) FROM (SELECT member_sub FROM center_subscriptions UNION SELECT member_sub FROM channel_subs UNION SELECT member_sub FROM brand_subs)) AS m`),
    one(`SELECT (SELECT COUNT(*) FROM center_subscriptions WHERE ${D("created_at")} >= ?1) + (SELECT COUNT(*) FROM channel_subs WHERE ${D("created_at")} >= ?1) + (SELECT COUNT(*) FROM brand_subs WHERE ${D("created_at")} >= ?1) AS n`, since),
    one(`SELECT COUNT(*) AS n FROM course_comments WHERE status = 'visible'`),
    one(`SELECT COUNT(*) AS n FROM course_comments WHERE status = 'visible' AND ${D("created_at")} >= ?`, since),
    one(`SELECT COUNT(*) AS n, COUNT(DISTINCT member_sub) AS m FROM enrollments`),
    one(`SELECT COUNT(*) AS n FROM enrollments WHERE ${D("granted_at")} >= ?`, since),
    one(`SELECT COUNT(*) AS n, COUNT(DISTINCT member_sub) AS m FROM lesson_progress`),
    one(`SELECT COUNT(*) AS n FROM lesson_progress WHERE ${D("completed_at")} >= ?`, since),
  ]);

  const lessonCount = courseRows.reduce((s, r) => s + num(r.n), 0);
  const minutes = courseRows.reduce((s, r) => s + num(r.m), 0);
  const seriesSet = new Set(courseRows.map((r) => String(r.series ?? "").trim()).filter(Boolean));
  const tiles: OverviewTile[] = [
    { key: "courses", group: "content", label: "課程數", value: courseRows.length, unit: "門", sub: `草稿 ${num(courseStat.draft)}・封存 ${num(courseStat.arch)}` },
    { key: "lessons", group: "content", label: "教材堂數", value: lessonCount, unit: "堂", sub: "已上架課程裡的教材" },
    { key: "hours", group: "content", label: "課程總時數", value: Math.round(minutes / 60), unit: "小時", sub: `約 ${minutes.toLocaleString()} 分鐘` },
    { key: "series", group: "content", label: "系列數", value: seriesSet.size, unit: "個" },
    { key: "centers", group: "content", label: "開課中心", value: num(courseStat.centers), unit: "個", sub: "有上架課程的中心" },
    { key: "members", group: "members", label: "會員人數", value: num(members.n), unit: "人", sub: "曾登入本 App 的會員", added: num(newMembers.n), trend: "members" },
    { key: "today", group: "members", label: "今日登入會員", value: num(actToday.m), unit: "人", sub: `昨天 ${num(actYesterday.m)} 人`, trend: "members" },
    { key: "todayUsers", group: "members", label: "今日使用人數", value: num(actToday.a), unit: "人", sub: `含訪客・昨天 ${num(actYesterday.a)} 人`, trend: "users" },
    { key: "active", group: "members", label: days === 1 ? "今天活躍會員" : `近 ${days} 天活躍會員`, value: num(actPeriod.m), unit: "人", sub: `含訪客共 ${num(actPeriod.a)} 人`, trend: "members" },
    { key: "visits", group: "members", label: days === 1 ? "今天開站次數" : `近 ${days} 天開站次數`, value: num(visits.n), unit: "次", sub: "打開網站／App（離開 30 分鐘再回來算一次）", trend: "visits" },
    { key: "push", group: "members", label: "開啟推播", value: num(push.m), unit: "人", sub: `${num(push.n)} 台裝置` },
    { key: "views", group: "engage", label: "觀看次數", value: num(views.n), unit: "次", sub: "全部教材累計（含訪客）", added: num(viewsNew.n), trend: "views" },
    { key: "likes", group: "engage", label: "按讚", value: num(likes.n) + num(guestLikes.n), unit: "個", sub: `會員 ${num(likes.m)} 人・訪客 ${num(guestLikes.n)} 個`, added: num(likesNew.n), trend: "likes" },
    { key: "subs", group: "engage", label: "訂閱", value: num(subs.n), unit: "筆", sub: `${num(subs.m)} 位會員（中心、系列、課程、頻道、品牌）`, added: num(subsNew.n), trend: "subs" },
    { key: "comments", group: "engage", label: "留言", value: num(comments.n), unit: "則", added: num(commentsNew.n), trend: "comments" },
    { key: "enroll", group: "engage", label: "報名開通", value: num(enroll.n), unit: "人次", sub: `${num(enroll.m)} 位會員`, added: num(enrollNew.n), trend: "enroll" },
    { key: "done", group: "engage", label: "完成教材", value: num(done.n), unit: "堂次", sub: `${num(done.m)} 位會員`, added: num(doneNew.n), trend: "done" },
  ];

  // 每日趨勢：一次查完，依日期補 0。
  const daily = async (sql: string) => {
    const m = new Map((await all(sql, since)).map((r) => [String(r.d), num(r.n)]));
    return dayList.map((day) => ({ day, n: m.get(day) ?? 0 }));
  };
  const [tMembers, tUsers, tVisits, tReel, tWatch, tLikes, tSubs, tComments, tEnroll, tDone] = await Promise.all([
    daily(`SELECT day AS d, COUNT(*) AS n FROM daily_active WHERE member = 1 AND day >= ? GROUP BY day`),
    daily(`SELECT day AS d, COUNT(*) AS n FROM daily_active WHERE day >= ? GROUP BY day`),
    daily(`SELECT day AS d, SUM(n) AS n FROM usage_stats WHERE kind = 'visit' AND admin = 0 AND day >= ? GROUP BY day`),
    daily(`SELECT ${D("at")} AS d, COUNT(*) AS n FROM reel_events WHERE kind = 'dwell' AND sec >= 3 AND ${D("at")} >= ? GROUP BY d`),
    daily(`SELECT ${D("updated_at")} AS d, COUNT(*) AS n FROM lesson_watch WHERE ${D("updated_at")} >= ? GROUP BY d`),
    daily(`SELECT ${D("created_at")} AS d, COUNT(*) AS n FROM lesson_likes WHERE ${D("created_at")} >= ? GROUP BY d`),
    daily(`SELECT d, COUNT(*) AS n FROM (SELECT ${D("created_at")} AS d FROM center_subscriptions UNION ALL SELECT ${D("created_at")} FROM channel_subs UNION ALL SELECT ${D("created_at")} FROM brand_subs) WHERE d >= ? GROUP BY d`),
    daily(`SELECT ${D("created_at")} AS d, COUNT(*) AS n FROM course_comments WHERE status = 'visible' AND ${D("created_at")} >= ? GROUP BY d`),
    daily(`SELECT ${D("granted_at")} AS d, COUNT(*) AS n FROM enrollments WHERE ${D("granted_at")} >= ? GROUP BY d`),
    daily(`SELECT ${D("completed_at")} AS d, COUNT(*) AS n FROM lesson_progress WHERE ${D("completed_at")} >= ? GROUP BY d`),
  ]);
  const trends: OverviewTrend[] = [
    { key: "members", label: "登入會員", unit: "人", note: "每天有用過網站的會員人數", points: tMembers },
    { key: "users", label: "使用人數", unit: "人", note: "會員＋訪客（訪客從 2026-12-22 起才開始記）", points: tUsers },
    { key: "visits", label: "開站次數", unit: "次", points: tVisits },
    { key: "views", label: "觀看", unit: "次", note: "會員看短影音滿 3 秒＋課程頁看教材", points: tReel.map((p, i) => ({ day: p.day, n: p.n + (tWatch[i]?.n ?? 0) })) },
    { key: "likes", label: "新按讚", unit: "個", note: "會員按讚（訪客的讚沒有記日期）", points: tLikes },
    { key: "subs", label: "新訂閱", unit: "筆", points: tSubs },
    { key: "comments", label: "新留言", unit: "則", points: tComments },
    { key: "enroll", label: "報名開通", unit: "人次", points: tEnroll },
    { key: "done", label: "完成教材", unit: "堂次", points: tDone },
  ];

  const [hourRows, deviceRows, osRows, modeRows, topLessons, topCourses, topCenters, topSeries, subRows, likeRows, topMembers] = await Promise.all([
    all(`SELECT hour AS h, SUM(n) AS n FROM usage_stats WHERE kind = 'visit' AND admin = 0 AND day >= ? GROUP BY hour`, since),
    all(`SELECT device AS k, SUM(n) AS n FROM usage_stats WHERE kind = 'visit' AND admin = 0 AND day >= ? GROUP BY device ORDER BY n DESC`, since),
    all(`SELECT os AS k, SUM(n) AS n FROM usage_stats WHERE kind = 'visit' AND admin = 0 AND day >= ? GROUP BY os ORDER BY n DESC`, since),
    all(`SELECT mode AS k, SUM(n) AS n FROM usage_stats WHERE kind = 'visit' AND admin = 0 AND day >= ? GROUP BY mode ORDER BY n DESC`, since),
    all(`SELECT l.id, l.title, c.id AS cid, c.title AS ct, v.total AS n FROM page_views v JOIN lessons l ON l.id = v.key JOIN courses c ON c.id = l.course_id WHERE v.kind = 'lesson' ORDER BY v.total DESC LIMIT 10`),
    all(`SELECT c.id, c.title, v.total AS n FROM page_views v JOIN courses c ON c.id = v.key WHERE v.kind = 'course' ORDER BY v.total DESC LIMIT 10`),
    all(`SELECT key, total AS n FROM page_views WHERE kind = 'center' ORDER BY total DESC LIMIT 10`),
    all(`SELECT key, total AS n FROM page_views WHERE kind = 'series' ORDER BY total DESC LIMIT 10`),
    all(`SELECT s.center_key AS key, COUNT(*) AS n, c.title AS ct FROM center_subscriptions s LEFT JOIN courses c ON s.center_key = 'course:' || c.id GROUP BY s.center_key ORDER BY n DESC LIMIT 10`),
    // 同一支影片放在好幾個地方＝同一筆教材，讚數合在一起（杜杜龍 2026-12-23）。
    all(`SELECT l.id, l.title, c.id AS cid, c.title AS ct, x.likes AS n FROM (SELECT MIN(a.id) AS id, SUM(y.k) AS likes FROM (SELECT lesson_id AS id, COUNT(*) AS k FROM lesson_likes GROUP BY lesson_id UNION ALL SELECT lesson_id, n FROM lesson_guest_likes WHERE n > 0) y JOIN lessons a ON a.id = y.id GROUP BY a.share_key) x JOIN lessons l ON l.id = x.id JOIN courses c ON c.id = l.course_id ORDER BY x.likes DESC LIMIT 10`),
    all(`SELECT a.who, COUNT(*) AS n, p.name FROM daily_active a LEFT JOIN member_profiles p ON p.sub = a.who WHERE a.member = 1 AND a.day >= ? GROUP BY a.who ORDER BY n DESC LIMIT 10`, since),
  ]);
  const hours = Array.from({ length: 24 }, () => 0);
  for (const r of hourRows) if (num(r.h) >= 0 && num(r.h) < 24) hours[num(r.h)] = num(r.n);

  const zoneAgg = new Map<string, { courses: number; lessons: number; minutes: number }>();
  const seriesAgg = new Map<string, { courses: number; lessons: number; minutes: number }>();
  for (const r of courseRows) {
    const z = zoneOf(r.zone as string, num(r.is_list) === 1);
    const a = zoneAgg.get(z) ?? { courses: 0, lessons: 0, minutes: 0 };
    zoneAgg.set(z, { courses: a.courses + 1, lessons: a.lessons + num(r.n), minutes: a.minutes + num(r.m) });
    const s = String(r.series ?? "").trim() || "（沒有系列）";
    const b = seriesAgg.get(s) ?? { courses: 0, lessons: 0, minutes: 0 };
    seriesAgg.set(s, { courses: b.courses + 1, lessons: b.lessons + num(r.n), minutes: b.minutes + num(r.m) });
  }
  const LABEL: Record<string, string> = { mobile: "手機", tablet: "平板", desktop: "電腦", ios: "iOS", android: "Android", other: "其他（電腦等）", elder: "至尊模式", super: "超派模式", "": "未記錄" };
  const bars = (rows: Row[], f: (r: Row) => OverviewBar) => rows.map(f).filter((b) => b.n > 0);
  const subLabel = (k: string, ct: unknown) => (k.startsWith("series:") ? `系列：${k.slice(7)}` : k.startsWith("course:") ? `課程：${String(ct ?? k.slice(7))}` : k);
  const ranks: OverviewRank[] = [
    { key: "zones", title: "各專區課程時數", unit: "小時", bars: ZONES.map((z) => { const a = zoneAgg.get(z.id) ?? { courses: 0, lessons: 0, minutes: 0 }; return { key: z.id, label: z.label, n: Math.round(a.minutes / 6) / 10, extra: `（${a.courses} 門・${a.lessons} 堂）` }; }) },
    { key: "seriesHours", title: "各系列課程時數（前 12）", unit: "小時", bars: [...seriesAgg.entries()].sort((a, b) => b[1].minutes - a[1].minutes).slice(0, 12).map(([k, a]) => ({ key: k, label: k, n: Math.round(a.minutes / 6) / 10, extra: `（${a.courses} 門・${a.lessons} 堂）` })) },
    { key: "topLessons", title: "觀看最多的教材", unit: "次", note: "點一下打開課程", bars: bars(topLessons, (r) => ({ key: String(r.id), label: `${String(r.ct)} › ${String(r.title)}`, n: num(r.n), href: `/course/${String(r.cid)}` })) },
    { key: "topLiked", title: "按讚最多的教材", unit: "個", note: "會員＋訪客", bars: bars(likeRows, (r) => ({ key: String(r.id), label: `${String(r.ct)} › ${String(r.title)}`, n: num(r.n), href: `/course/${String(r.cid)}` })) },
    { key: "topCourses", title: "點閱最多的課程", unit: "次", bars: bars(topCourses, (r) => ({ key: String(r.id), label: String(r.title), n: num(r.n), href: `/course/${String(r.id)}` })) },
    { key: "topSeries", title: "點閱最多的系列", unit: "次", bars: bars(topSeries, (r) => ({ key: String(r.key), label: String(r.key), n: num(r.n) })) },
    { key: "topCenters", title: "點閱最多的中心", unit: "次", bars: bars(topCenters, (r) => ({ key: String(r.key), label: String(r.key), n: num(r.n) })) },
    { key: "topSubs", title: "訂閱最多（中心、系列、課程）", unit: "人", bars: bars(subRows, (r) => ({ key: String(r.key), label: subLabel(String(r.key), r.ct), n: num(r.n) })) },
    { key: "topMembers", title: days === 1 ? "今天使用的會員" : `最常使用的會員（近 ${days} 天用過幾天）`, unit: "天", bars: bars(topMembers, (r) => ({ key: String(r.who), label: String(r.name || "（沒有名字）"), n: num(r.n) })) },
    { key: "devices", title: "裝置（開站次數）", unit: "次", bars: bars(deviceRows, (r) => ({ key: String(r.k), label: LABEL[String(r.k)] ?? String(r.k), n: num(r.n) })) },
    { key: "os", title: "手機系統（開站次數）", unit: "次", bars: bars(osRows, (r) => ({ key: String(r.k), label: LABEL[String(r.k)] ?? String(r.k), n: num(r.n) })) },
    { key: "modes", title: "至尊／超派模式（開站次數）", unit: "次", bars: bars(modeRows, (r) => ({ key: String(r.k), label: LABEL[String(r.k)] ?? String(r.k), n: num(r.n) })) },
  ];
  return { generatedAt: new Date().toISOString(), days, today, tiles, trends, hours, ranks };
}

/** 記一筆「今天有用過網站」（開站時呼叫）。會員記會員編號；訪客記裝置＋網路的雜湊（不存 IP）。 */
export async function markDailyActive(db: D1Database, who: string, member: boolean): Promise<void> {
  if (!who) return;
  await db.prepare("INSERT OR IGNORE INTO daily_active (day, who, member) VALUES (?, ?, ?)").bind(twDay(), who, member ? 1 : 0).run();
}
