/**
 * 每月學習報告信（杜杜龍 2026-12-23：「每個月自動發一封 Email：該用戶的學習進度、本 APP 的月度成長、熱門項目的推薦，目的是鼓勵、帶動用戶回流；
 * 推薦要依照會員三種身分，參考短影音的喜好設定，和使用者看短影音後收集到的喜好」）。規則見 docs/rules/notices.md「每月學習報告」。
 *
 * - 每月 day 號 hour 點（台灣時間）起，每分鐘寄一小批（20 人），一個人一個月只會有一封（monthly_reports 主鍵）；寄信服務忙就晚點再試。
 * - 推薦：直接用首頁短影音同一套引擎（core/reels.ts＋core/reel-rec.ts）：三種身分各看到什麼、播放頻率、每個人的喜好（讚、停留、看完整版）全部一樣，
 *   另外把「看過哪些課程教材」也算進喜好；已經看過的不推薦。
 * - 文字全部由程式依數字組成，不用 AI、沒有費用。信箱寄信當下才向會員中心查，不保存。
 * - 不想收：信最下面一按就取消（不用登入），或在「通知設定」關閉；關掉全部 Email 的人也不會收到。
 */
import type { MonthlyCard, MonthlyMine, MonthlyReport, MonthlyStatus, RecWho, ReelsSettings } from "../contract.ts";
import { blockedBy, recWhoOf } from "../contract/reel-rec.ts";
import type { D1Database, Env } from "../d1.ts";
import { emailOn, esc, logMail, mailButton, mailerOf, mailFrame, sendMail, SITE } from "../email.ts";
import { lookupContactEmails } from "../central.ts";
import { loadConfig } from "../ui-config.ts";
import { mailTokens } from "./mail-prefs.ts";
import type { Ctx } from "./base.ts";
import { pubUrl } from "./course-admin.ts";
import { allLikes } from "./material-share.ts";
import { keywordMap, loadRec, tagsOf } from "./reel-rec.ts";
import { reelSharePath } from "./reel-codes.ts";
import { asSpace, candidates, diversify, featsOf, loadReelsSettings, recMix, sitePoster, zoneMeta, zoneWeights, type Candidates, type LessonRow } from "./reels.ts";
import { interestOf, rankFeed, seeded, signalsFrom, type SpaceFeat } from "./space.ts";

const H = 3600_000;
const DAY = 24 * H;
const TW = 8 * H;
/** 一分鐘寄幾人、最多試幾次、超過幾天沒寄完就不再寄（避免月中才收到上個月的報告）。 */
const BATCH = 20;
const MAX_TRY = 6;
const WINDOW = 5 * DAY;
const PICKS = 3;
const HOTS = 3;

const twDate = (ms: number) => new Date(ms + TW).toISOString().slice(0, 10);
const J = (v: unknown) => JSON.stringify(v);
const IN = "(SELECT value FROM json_each(?1))";

/** 月份的起訖：台灣時間的第一天～下個月第一天。 */
export function monthRange(month: string): { from: string; to: string; firstDay: string; nextDay: string } {
  const [y, m] = month.split("-").map(Number) as [number, number];
  const next = m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, "0")}`;
  const at = (ym: string) => new Date(Date.parse(`${ym}-01T00:00:00Z`) - TW).toISOString();
  return { from: at(month), to: at(next), firstDay: `${month}-01`, nextDay: `${next}-01` };
}
export function prevMonth(month: string): string {
  const [y, m] = month.split("-").map(Number) as [number, number];
  return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, "0")}`;
}

/** 這一輪大家共用的資料：候選影片、三種身分的推薦設定、本站成長、熱門排行。一批只算一次。 */
export type MonthlyBase = {
  month: string;
  s: ReelsSettings;
  cand: Candidates;
  feats: Map<string, SpaceFeat>;
  tags: Map<string, string[]>;
  doc: Awaited<ReturnType<typeof loadRec>>;
  mix: Record<RecWho, Awaited<ReturnType<typeof recMix>>>;
  site: MonthlyReport["site"];
  hot: Record<RecWho, string[]>;
  /** 每位會員這個月的認真程度（天數為主、支數為輔），算「比幾 % 的學員更認真」。 */
  effort: number[];
  quote: string;
  link: (id: string) => Promise<string>;
};

const effortOf = (m: { days: number; lessons: number; reels: number }) => m.days * 10 + m.lessons * 3 + Math.min(20, m.reels) / 2;

export async function monthlyBase(env: Env, month: string): Promise<MonthlyBase> {
  const db = env.DB;
  const ctx: Ctx = { env, db, req: new Request(SITE), url: new URL(SITE), platform: "web", session: null };
  const { from, to, firstDay, nextDay } = monthRange(month);
  const one = <T>(sql: string, ...v: unknown[]) => db.prepare(sql).bind(...v).first<T>();
  const [s, cand, doc, kw, likeN, total, members, fresh, views, added, addedFrom, courses, courseN, reelRows, watchRows, likeRows, seenRows, quote] = await Promise.all([
    loadReelsSettings(db),
    candidates(ctx),
    loadRec(db),
    keywordMap(db),
    allLikes(db),
    one<{ n: number; m: number }>("SELECT COUNT(*) AS n, COALESCE(SUM(l.duration_minutes), 0) AS m FROM lessons l JOIN courses c ON c.id = l.course_id WHERE c.status = 'published' AND l.kind <> 'section'"),
    one<{ n: number }>("SELECT COUNT(*) AS n FROM member_contacts WHERE member_sub NOT LIKE 'demo-%'"),
    one<{ n: number }>("SELECT COUNT(*) AS n FROM (SELECT MIN(day) AS d FROM daily_active WHERE member = 1 GROUP BY who) WHERE d >= ? AND d < ?", firstDay, nextDay),
    one<{ n: number }>("SELECT (SELECT COUNT(*) FROM reel_events WHERE kind = 'dwell' AND sec >= 3 AND at >= ?1 AND at < ?2) + (SELECT COUNT(*) FROM lesson_watch WHERE updated_at >= ?1 AND updated_at < ?2) AS n", from, to),
    one<{ n: number }>("SELECT COUNT(*) AS n FROM lesson_added a JOIN lessons l ON l.id = a.lesson_id JOIN courses c ON c.id = l.course_id WHERE c.status = 'published' AND a.at >= ? AND a.at < ?", from, to),
    one<{ at: string | null }>("SELECT MIN(at) AS at FROM lesson_added"),
    db.prepare("SELECT id, title FROM courses WHERE status = 'published' AND view_scope NOT LIKE 'link_%' AND COALESCE(hide_home, 0) = 0 AND created_at >= ? AND created_at < ? ORDER BY created_at DESC LIMIT 3").bind(from, to).all<{ id: string; title: string }>(),
    one<{ n: number }>("SELECT COUNT(*) AS n FROM courses WHERE status = 'published' AND created_at >= ? AND created_at < ?", from, to),
    // 杜杜龍自己滑的（adm）不列入熱門。
    db.prepare("SELECT lesson_id AS id, who, SUM(s10 + 2 * s30 + 3 * fulls + 3 * agains + 4 * opens + 5 * likes) AS n FROM reel_day WHERE day >= ? AND day < ? AND who <> 'adm' GROUP BY lesson_id, who").bind(firstDay, nextDay).all<{ id: string; who: string; n: number }>(),
    db.prepare("SELECT w.lesson_id AS id, COALESCE(h.identity, '') AS who, SUM(1 + w.ratio) AS n FROM lesson_watch w LEFT JOIN member_hglobal h ON h.member_sub = w.member_sub WHERE w.updated_at >= ? AND w.updated_at < ? GROUP BY 1, 2").bind(from, to).all<{ id: string; who: string; n: number }>(),
    db.prepare("SELECT lesson_id AS id, COUNT(*) AS n FROM lesson_likes WHERE created_at >= ? AND created_at < ? GROUP BY lesson_id").bind(from, to).all<{ id: string; n: number }>(),
    db.prepare("SELECT key AS id, total AS n FROM page_views WHERE kind = 'lesson'").all<{ id: string; n: number }>(),
    one<{ body: string }>("SELECT body FROM quotes ORDER BY RANDOM() LIMIT 1").catch(() => null),
  ]);
  const tags = new Map(cand.lessons.map((l) => [l.id, tagsOf(l, cand.courses.get(l.course_id)!, kw.get(l.id))]));
  const whos: RecWho[] = ["non", "con", "biz"];
  const [mn, mc, mb] = await Promise.all(whos.map((w) => recMix(ctx, s, cand, doc, w, kw)));
  // 熱門：這個月大家看完、重看、點看完整版、按讚的次數；同一種身分的人看的算兩倍。這種身分「不出現」的影片不列。
  const views0 = new Map(seenRows.results.map((r) => [r.id, r.n]));
  const hotOf = (who: RecWho): string[] => {
    const n = new Map<string, number>();
    const add = (id: string, v: number) => n.set(id, (n.get(id) ?? 0) + v);
    for (const r of reelRows.results) add(r.id, r.n * (r.who === who ? 2 : 1));
    for (const r of watchRows.results) add(r.id, r.n * 4 * (r.who && recWhoOf(r.who) === who ? 2 : 1));
    for (const r of likeRows.results) add(r.id, r.n * 5);
    const ranked = cand.lessons
      .filter((l) => !blockedBy(doc, who, tags.get(l.id)!))
      .map((l) => ({ l, k: (n.get(l.id) ?? 0) * 1000 + (views0.get(l.id) ?? 0) }))
      .filter((x) => x.k > 0)
      .sort((a, b) => b.k - a.k || (a.l.id < b.l.id ? -1 : 1));
    return ranked.map((x) => x.l.id);
  };
  const quiet = await db
    .prepare(
      `SELECT COALESCE(d.n, 0) AS days, COALESCE(w.n, 0) AS lessons FROM member_contacts c
         LEFT JOIN (SELECT who, COUNT(*) AS n FROM daily_active WHERE day >= ?1 AND day < ?2 GROUP BY who) d ON d.who = c.member_sub
         LEFT JOIN (SELECT member_sub, COUNT(*) AS n FROM lesson_watch WHERE updated_at >= ?3 AND updated_at < ?4 GROUP BY member_sub) w ON w.member_sub = c.member_sub
        WHERE c.member_sub NOT LIKE 'demo-%' LIMIT 20000`,
    )
    .bind(firstDay, nextDay, from, to)
    .all<{ days: number; lessons: number }>();
  const links = new Map<string, string>();
  return {
    month,
    s,
    cand,
    feats: featsOf(cand.lessons, cand.courses, likeN),
    tags,
    doc,
    mix: { non: mn!, con: mc!, biz: mb! },
    site: {
      members: members?.n ?? 0,
      newMembers: fresh?.n ?? 0,
      lessons: total?.n ?? 0,
      newLessons: addedFrom?.at && addedFrom.at <= from ? (added?.n ?? 0) : null, // 這個月中途才開始記的：不說，免得數字不對
      hours: Math.round((total?.m ?? 0) / 60),
      views: views?.n ?? 0,
      newCourses: courses.results.map((c) => ({ title: c.title.replace(/\n/g, ""), link: `/course/${c.id}` })),
      newCourseN: courseN?.n ?? 0,
    },
    hot: { non: hotOf("non"), con: hotOf("con"), biz: hotOf("biz") },
    effort: quiet.results.map((r) => effortOf({ ...r, reels: 0 })).sort((a, b) => a - b),
    quote: quote?.body?.trim() ?? "",
    link: async (id) => {
      const hit = links.get(id);
      if (hit) return hit;
      const l = cand.lessons.find((x) => x.id === id);
      const v = (await reelSharePath(db, id).catch(() => null)) ?? (l ? `/course/${l.course_id}?lesson=${id}&mark=${id}` : "/");
      links.set(id, v);
      return v;
    },
  };
}

type Ev = { sub: string; id: string; kind: string; sec: number; at: string };
/** 一批會員的報告（同一批的查詢一次查完）。 */
export async function monthlyReports(env: Env, base: MonthlyBase, subs: string[], whoOf?: RecWho): Promise<Map<string, MonthlyReport>> {
  const db = env.DB;
  const { from, to, firstDay, nextDay } = monthRange(base.month);
  const all = async <T>(sql: string, ...v: unknown[]) => (await db.prepare(sql).bind(J(subs), ...v).all<T>()).results;
  const [names, idents, days, watch, done, badges, likes, events, last] = await Promise.all([
    all<{ sub: string; name: string }>(`SELECT sub, name FROM member_profiles WHERE sub IN ${IN}`),
    all<{ sub: string; identity: string | null }>(`SELECT member_sub AS sub, identity FROM member_hglobal WHERE member_sub IN ${IN}`),
    all<{ sub: string; day: string }>(`SELECT who AS sub, day FROM daily_active WHERE who IN ${IN} AND day >= ?2 AND day < ?3`, firstDay, nextDay),
    all<{ sub: string; id: string; course: string; title: string; ctitle: string; ratio: number; minutes: number; at: string; kind: string }>(
      `SELECT w.member_sub AS sub, w.lesson_id AS id, l.course_id AS course, l.title, c.title AS ctitle, w.ratio, COALESCE(l.duration_minutes, 0) AS minutes, w.updated_at AS at, l.media_type AS kind
         FROM lesson_watch w JOIN lessons l ON l.id = w.lesson_id JOIN courses c ON c.id = l.course_id WHERE w.member_sub IN ${IN} AND c.status = 'published' ORDER BY w.updated_at DESC LIMIT 20000`,
    ),
    all<{ sub: string; n: number }>(`SELECT member_sub AS sub, COUNT(*) AS n FROM lesson_progress WHERE member_sub IN ${IN} AND completed_at >= ?2 AND completed_at < ?3 GROUP BY 1`, from, to),
    all<{ sub: string; name: string }>(`SELECT m.member_sub AS sub, a.name FROM member_achievements m JOIN achievements a ON a.id = m.achievement_id WHERE m.member_sub IN ${IN} AND m.earned_at >= ?2 AND m.earned_at < ?3 ORDER BY a.difficulty DESC, m.earned_at DESC`, from, to),
    all<{ sub: string; id: string; at: string }>(`SELECT member_sub AS sub, lesson_id AS id, created_at AS at FROM lesson_likes WHERE member_sub IN ${IN} ORDER BY created_at DESC LIMIT 10000`),
    all<Ev>(`SELECT sub, lesson_id AS id, kind, sec, at FROM (SELECT sub, lesson_id, kind, sec, at, ROW_NUMBER() OVER (PARTITION BY sub ORDER BY at DESC) AS rn FROM reel_events WHERE sub IN ${IN} AND kind IN ('dwell', 'open')) WHERE rn <= 1500`),
    all<{ sub: string; stats: string }>(`SELECT member_sub AS sub, stats FROM monthly_reports WHERE member_sub IN ${IN} AND month = ?2`, prevMonth(base.month)),
  ]);
  const by = <T extends { sub: string }>(rows: T[]) => {
    const m = new Map<string, T[]>();
    for (const r of rows) {
      const l = m.get(r.sub);
      if (l) l.push(r);
      else m.set(r.sub, [r]);
    }
    return (sub: string) => m.get(sub) ?? [];
  };
  const [nameOf, identOf, daysOf, watchOf, doneOf, badgesOf, likesOfSub, eventsOf, lastOf] = [by(names), by(idents), by(days), by(watch), by(done), by(badges), by(likes), by(events), by(last)];
  const inMonth = (at: string) => at >= from && at < to;
  const out = new Map<string, MonthlyReport>();
  for (const sub of subs) {
    const who = whoOf ?? recWhoOf(identOf(sub)[0]?.identity);
    const w = watchOf(sub);
    const mw = w.filter((x) => inMonth(x.at));
    const ev = eventsOf(sub);
    const dayset = new Set([...daysOf(sub).map((d) => d.day), ...mw.map((x) => twDate(Date.parse(x.at)))]);
    const mine: MonthlyMine = {
      days: dayset.size,
      lessons: mw.length,
      minutes: Math.round(mw.reduce((a, x) => a + x.minutes * x.ratio, 0)),
      done: doneOf(sub)[0]?.n ?? 0,
      reels: new Set(ev.filter((e) => inMonth(e.at) && (e.kind === "open" || e.sec >= 3)).map((e) => e.id)).size,
      badges: badgesOf(sub).length,
    };
    const eff = effortOf({ ...mine, reels: 0 });
    const beats = eff > 0 && base.effort.length >= 10 ? Math.floor((base.effort.filter((x) => x < eff).length / base.effort.length) * 100) : 0;
    const half = w.find((x) => x.ratio >= 0.05 && x.ratio < 0.9 && (x.kind === "youtube" || x.kind === "mux"));
    const picks = await picksFor(base, sub, who, { watched: w, likes: likesOfSub(sub), events: ev, resume: half?.id });
    const hot: MonthlyCard[] = [];
    const used = new Set(picks.map((p) => p.id));
    const courseN = new Map<string, number>();
    const seen = new Set(w.filter((x) => x.ratio >= 0.5).map((x) => x.id));
    for (const id of base.hot[who]) {
      if (hot.length >= HOTS) break;
      const l = base.cand.lessons.find((x) => x.id === id)!;
      if (used.has(id) || seen.has(id) || id === half?.id || (courseN.get(l.course_id) ?? 0) >= 1) continue;
      courseN.set(l.course_id, 1);
      hot.push(await cardOf(base, l, ""));
    }
    let prev: MonthlyMine | null = null;
    try {
      const v = JSON.parse(lastOf(sub)[0]?.stats ?? "{}") as Partial<MonthlyMine>;
      if (typeof v.lessons === "number") prev = { days: 0, lessons: 0, minutes: 0, done: 0, reels: 0, badges: 0, ...v };
    } catch {
      /* 上個月的數字讀不懂：當作沒有 */
    }
    out.set(sub, {
      month: base.month,
      name: nameOf(sub)[0]?.name?.trim() ?? "",
      who,
      mine,
      last: prev,
      beats: beats >= 50 ? Math.min(99, beats) : 0,
      badgeNames: badgesOf(sub).slice(0, 3).map((b) => b.name),
      resume: half ? { title: half.title.replace(/\n/g, ""), from: half.ctitle.replace(/\n/g, ""), percent: Math.round(half.ratio * 100), link: `/course/${half.course}?lesson=${half.id}&mark=${half.id}` } : null,
      site: base.site,
      picks,
      hot,
      quote: base.quote,
    });
  }
  return out;
}

async function cardOf(base: MonthlyBase, l: LessonRow, why: string): Promise<MonthlyCard> {
  const c = base.cand.courses.get(l.course_id)!;
  const ser = c.series?.trim() && c.series.trim() !== "未分類" ? c.series.trim() : "";
  // 信件裡的圖要永久有效：只用站上自己的圖或 YouTube、乾淨世界的公開縮圖（Mux 的縮圖網址會過期）。
  const site = sitePoster(l.media_type, l.media_ref)?.replace(/\/(?:hq|sd)default\.jpg/, "/mqdefault.jpg"); // 這個尺寸沒有上下黑邊
  const own = l.poster_key ? pubUrl(l.poster_key, l.art_version) : l.cover_key ? pubUrl(l.cover_key, l.art_version) : l.frame_key ? pubUrl(l.frame_key, 0) : null;
  const img = own ?? site ?? c.edmUrl ?? c.coverUrl ?? null;
  const title = c.title.replace(/\n/g, "");
  return { id: l.id, title: l.title.replace(/\n/g, ""), from: ser && !title.startsWith(ser) ? `${ser} › ${title}` : title, img: img ? (img.startsWith("/") ? `${SITE}${img}` : img) : null, link: await base.link(l.id), why };
}

/** 為你推薦：和首頁短影音同一套順序（身分的比例、播放頻率、個人喜好），拿掉看過的，一門課最多一支。 */
async function picksFor(base: MonthlyBase, sub: string, who: RecWho, me: { watched: { id: string; at: string; ratio: number }[]; likes: { id: string; at: string }[]; events: Ev[]; resume?: string }): Promise<MonthlyCard[]> {
  const { s, cand } = base;
  const mix = base.mix[who];
  const lessons = mix ? mix.lessons : cand.lessons;
  const now = Date.parse(monthRange(base.month).to);
  const ss = asSpace(s);
  const signals = signalsFrom(ss, {
    likes: me.likes.map((x) => ({ id: x.id, at: Date.parse(x.at) })),
    saves: [],
    dwells: me.events.filter((e) => e.kind === "dwell").map((e) => ({ id: e.id, at: Date.parse(e.at), sec: e.sec })),
    // 在課程頁看過的教材＝很有興趣（和短影音「看完整版」一樣算）。
    opens: [...me.events.filter((e) => e.kind === "open").map((e) => ({ id: e.id, at: Date.parse(e.at) })), ...me.watched.filter((x) => x.ratio >= 0.1).map((x) => ({ id: x.id, at: Date.parse(x.at) }))],
  });
  const interest = interestOf(ss, signals, base.feats, now);
  const seen = new Set([...me.watched.filter((x) => x.ratio >= 0.3).map((x) => x.id), ...me.events.filter((e) => e.kind === "open" || e.sec >= s.clipSec * 0.9).map((e) => e.id), ...(me.resume ? [me.resume] : [])]);
  const pool = lessons.filter((l) => !seen.has(l.id));
  const from = pool.length >= PICKS ? pool : lessons;
  const rand = seeded(hash(`${base.month}|${sub}`));
  const ranked = rankFeed(ss, from.map((l) => base.feats.get(l.id)!).filter(Boolean), interest, { now, rand, seen: new Set() });
  // 信裡只有三支，隨機程度調低一點：喜好排前面的優先。
  const cfg = { ...s, randomPct: Math.min(s.randomPct, 25), maxSameSeries: 1, maxSameCourse: 1 };
  const order = mix ? diversify(ranked, mix.meta, new Set(), { ...cfg, zoneRotate: 1, exact: true }, rand, 12, mix.zoneW) : diversify(ranked, zoneMeta(from, cand.courses, cand.paths, cand.tune), new Set(), cfg, rand, 12, zoneWeights(cand.tune));
  const byId = new Map(from.map((l) => [l.id, l]));
  const out: MonthlyCard[] = [];
  const used = new Set<string>();
  // 有喜好紀錄的人：前 12 支裡，先挑「喜好分數高」的。
  const liking = (id: string) => (interest.get(`o:${base.feats.get(id)!.owner}`) ?? 0) > 0.5;
  for (const id of [...order.filter(liking), ...order.filter((x) => !liking(x))]) {
    const l = byId.get(id)!;
    if (out.length >= PICKS) break;
    if (used.has(l.course_id)) continue;
    used.add(l.course_id);
    out.push(await cardOf(base, l, liking(id) ? "你最近常看這個系列" : ""));
  }
  return out;
}
function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

// ---------- 信件長相 ----------
const num = (n: number) => n.toLocaleString("en-US");
const monthName = (m: string) => `${Number(m.slice(5))} 月`;

/** 一封信（純文字＋HTML）。go＝把站內連結換成會記「從信裡回來」的網址；token 沒有＝預覽。 */
export function monthlyMail(r: MonthlyReport, token: string): { subject: string; text: string; html: string; headers?: Record<string, string> } {
  const M = monthName(r.month);
  const go = (to: string) => (token ? `${SITE}/api/v2/mail/go?t=${token}&m=${r.month}&to=${encodeURIComponent(to)}` : `${SITE}${to}`);
  const unsub = token ? `${SITE}/api/v2/mail/unsub?t=${token}` : `${SITE}/settings/notifications`;
  const x = r.mine;
  const active = x.lessons > 0 || x.reels > 0 || x.days >= 3;
  const hi = r.name ? `${r.name}，` : "";
  const subject = active ? `${hi}你的 ${M}學習報告：${x.lessons ? `看了 ${x.lessons} 支教材、` : ""}學習 ${x.days} 天` : `${hi}${M}大家都在看這幾支影片`;
  const diff = (a: number, b: number | undefined, unit: string) => (b === undefined ? "" : a > b ? `比上個月多 ${a - b} ${unit}` : a === b && a > 0 ? "和上個月一樣" : "");
  const tiles: { n: string; label: string; sub: string }[] = active
    ? [
        { n: num(x.days), label: "天有來學習", sub: diff(x.days, r.last?.days, "天") },
        x.lessons || !x.reels ? { n: num(x.lessons), label: "支教材看過", sub: diff(x.lessons, r.last?.lessons, "支") } : { n: num(x.reels), label: "支短影音看過", sub: diff(x.reels, r.last?.reels, "支") },
        x.badges ? { n: num(x.badges), label: "枚新徽章", sub: "" } : x.minutes >= 5 ? { n: num(x.minutes), label: "分鐘學習時間", sub: "" } : { n: num(x.reels), label: "支短影音看過", sub: "" },
      ]
    : [];
  const cheer = r.beats ? `你比 ${r.beats}% 的學員更認真，繼續保持！` : active ? "每天看一點，累積起來就很可觀。" : `${M}比較忙嗎？沒關係，現在花 3 分鐘看一支，就重新開始了。`;
  const s = r.site;
  const grow = [
    `全站現在有 ${num(s.lessons)} 堂教材、約 ${num(s.hours)} 小時${s.newLessons ? `（${M}新增 ${num(s.newLessons)} 堂）` : ""}`,
    s.newCourseN ? `${M}上架 ${num(s.newCourseN)} 門新課程` : "",
    s.newMembers ? `${M}多了 ${num(s.newMembers)} 位新學員，現在一共 ${num(s.members)} 位` : `一共 ${num(s.members)} 位學員`,
    s.views ? `${M}大家一共看了 ${num(s.views)} 次` : "",
  ].filter(Boolean);

  const box = "background:#ffffff;border:1px solid #e3e0d5;border-radius:16px;padding:20px 18px;margin:0 0 14px";
  const h2 = (t: string) => `<div style="font-size:19px;line-height:1.4;font-weight:800;color:#1b2a22;margin:0 0 12px">${esc(t)}</div>`;
  const w = Math.floor(100 / Math.max(1, tiles.length));
  const tileHtml = tiles.length
    ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:16px 0 4px"><tr>${tiles
        .map((t) => `<td width="${w}%" align="center" valign="top" style="padding:0 4px"><div style="font-size:34px;line-height:1.1;font-weight:800;color:#0c603c">${esc(t.n)}</div><div style="font-size:14px;line-height:1.5;color:#55605a">${esc(t.label)}</div>${t.sub ? `<div style="font-size:12px;line-height:1.5;color:#b5651d">${esc(t.sub)}</div>` : ""}</td>`)
        .join("")}</tr></table>`
    : "";
  // 為你推薦的第一支放大圖，其餘一列一支（左邊小圖、右邊標題），信才不會太長。
  const words = (c: MonthlyCard, rank: number) =>
    `<div style="font-size:17px;line-height:1.45;font-weight:700">${rank ? `${rank}. ` : ""}${esc(c.title)}</div><div style="font-size:14px;line-height:1.5;color:#7a7f78">${esc(c.from)}</div>${c.why ? `<div style="font-size:14px;line-height:1.5;color:#b5651d">${esc(c.why)}</div>` : ""}`;
  const big = (c: MonthlyCard) =>
    `<a href="${esc(go(c.link))}" style="display:block;text-decoration:none;color:#1b2a22;margin:0 0 6px">${c.img ? `<img src="${esc(c.img)}" width="534" alt="" style="display:block;width:100%;max-width:534px;height:auto;border-radius:12px;background:#eeebe0;margin:0 0 8px">` : ""}${words(c, 0)}</a>`;
  const line = (c: MonthlyCard, rank = 0) =>
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0"><tr>${c.img ? `<td width="128" valign="top" style="padding:8px 12px 8px 0"><a href="${esc(go(c.link))}"><img src="${esc(c.img)}" width="128" alt="" style="display:block;width:128px;height:auto;border-radius:10px;background:#eeebe0"></a></td>` : ""}<td valign="top" style="padding:8px 0"><a href="${esc(go(c.link))}" style="display:block;text-decoration:none;color:#1b2a22">${words(c, rank)}</a></td></tr></table>`;
  const html = mailFrame(
    `<div style="${box}"><div style="font-size:23px;line-height:1.4;font-weight:800">${esc(active ? `${hi}這是你 ${M}的學習報告` : `${hi}${M}過完了，來看看大家在學什麼`)}</div>${tileHtml}<div style="font-size:16px;line-height:1.7;color:#3b463f;margin:12px 0 0">${esc(cheer)}</div>${r.badgeNames.length ? `<div style="font-size:15px;line-height:1.7;color:#55605a">新徽章：${esc(r.badgeNames.join("、"))}${x.badges > r.badgeNames.length ? `…等 ${x.badges} 枚` : ""}</div>` : ""}${
      r.resume
        ? `<div style="border-top:1px solid #eeebe0;margin:16px 0 0;padding:14px 0 0"><div style="font-size:14px;color:#7a7f78">看到一半的（${r.resume.percent}%）</div><div style="font-size:17px;line-height:1.5;font-weight:700;margin:2px 0 12px">${esc(r.resume.title)}</div>${mailButton("接著看", go(r.resume.link))}</div>`
        : `<div style="margin:16px 0 0">${mailButton("打開行動大學", go("/"))}</div>`
    }</div>
${r.picks.length ? `<div style="${box}">${h2("為你推薦")}${r.picks.map((c, i) => (i || !c.img ? line(c) : big(c))).join("")}</div>` : ""}
${r.hot.length ? `<div style="${box}">${h2(`${M}熱門`)}${r.hot.map((c, i) => line(c, i + 1)).join("")}</div>` : ""}
<div style="${box}">${h2(`行動大學 ${M}成長`)}${grow.map((g) => `<div style="font-size:16px;line-height:1.7;color:#3b463f">・${esc(g)}</div>`).join("")}${
      s.newCourses.length ? `<div style="border-top:1px solid #eeebe0;margin:12px 0 0;padding:12px 0 0"><div style="font-size:14px;color:#7a7f78;margin:0 0 4px">最新上架</div>${s.newCourses.map((c) => `<a href="${esc(go(c.link))}" style="display:block;font-size:16px;line-height:1.5;font-weight:700;color:#0c603c;text-decoration:none;padding:5px 0">${esc(c.title)}</a>`).join("")}</div>` : ""
    }</div>
${r.quote ? `<div style="font-size:16px;line-height:1.8;color:#55605a;text-align:center;padding:6px 14px 14px">「${esc(r.quote)}」</div>` : ""}`,
    `<p style="margin:0">這封信一個月只寄一次。不想收到：<a href="${esc(unsub)}" style="color:#7a7f78">按這裡取消每月學習報告</a></p>`,
  );
  const text = [
    active ? `${hi}這是你 ${M}的學習報告` : `${hi}${M}過完了，來看看大家在學什麼`,
    tiles.map((t) => `${t.n} ${t.label}${t.sub ? `（${t.sub}）` : ""}`).join("、"),
    cheer,
    r.resume ? `看到一半的：${r.resume.title}\n接著看：${go(r.resume.link)}` : "",
    r.picks.length ? `【為你推薦】\n${r.picks.map((c) => `・${c.title}（${c.from}）\n  ${go(c.link)}`).join("\n")}` : "",
    r.hot.length ? `【${M}熱門】\n${r.hot.map((c, i) => `${i + 1}. ${c.title}（${c.from}）\n  ${go(c.link)}`).join("\n")}` : "",
    `【行動大學 ${M}成長】\n${grow.map((g) => `・${g}`).join("\n")}`,
    r.quote ? `「${r.quote}」` : "",
    `——\n這封信一個月只寄一次。不想收到，按這裡取消：${unsub}`,
  ]
    .filter(Boolean)
    .join("\n\n");
  return { subject, text, html, ...(token ? { headers: { "List-Unsubscribe": `<${unsub}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" } } : {}) };
}

// ---------- 排程 ----------
/** 這個月的寄送時間（UTC 毫秒）與報告的月份。 */
export function monthlyMoment(now: number, day: number, hour: number): { at: number; month: string } {
  const ym = new Date(now + TW).toISOString().slice(0, 7);
  return { at: Date.parse(`${ym}-${String(day).padStart(2, "0")}T00:00:00Z`) + hour * H - TW, month: prevMonth(ym) };
}
export function nextMonthlyAt(now: number, day: number, hour: number): number {
  const cur = monthlyMoment(now, day, hour).at;
  if (cur > now) return cur;
  const [y, m] = new Date(now + TW).toISOString().slice(0, 7).split("-").map(Number) as [number, number];
  const next = m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, "0")}`;
  return Date.parse(`${next}-${String(day).padStart(2, "0")}T00:00:00Z`) + hour * H - TW;
}

/** 每分鐘：到了時間就把名單排好，接著每次寄一小批。回傳這次寄了幾封。 */
export async function monthlyTick(env: Env, now = Date.now()): Promise<number> {
  if (!mailerOf(env) || !env.CENTRAL_SERVICE_SECRET) return 0;
  const db = env.DB;
  const cfg = (await loadConfig(db)).app.monthlyReport;
  if (!cfg.on) return 0;
  const { at, month } = monthlyMoment(now, cfg.day, cfg.hour);
  const hour = new Date(now + TW).getUTCHours();
  if (now < at || now > at + WINDOW || hour < 9 || hour >= 21) return 0;
  const iso = (t: number) => new Date(t).toISOString();
  if (!(await db.prepare("SELECT 1 AS x FROM monthly_reports WHERE month = ? LIMIT 1").bind(month).first()))
    await db
      .prepare("INSERT OR IGNORE INTO monthly_reports (month, member_sub, next_at) SELECT ?1, c.member_sub, ?2 FROM member_contacts c WHERE c.member_sub NOT LIKE 'demo-%' AND c.notify_email = 1 AND c.member_sub NOT IN (SELECT member_sub FROM mail_prefs WHERE monthly = 0)")
      .bind(month, iso(now))
      .run();
  // 先占住（下次最快 10 分鐘後）再寄：兩個排程同時跑、或寄到一半斷掉，都不會重複寄。
  const { results } = await db
    .prepare("UPDATE monthly_reports SET tries = tries + 1, next_at = ?1 WHERE month = ?2 AND state = 'wait' AND member_sub IN (SELECT member_sub FROM monthly_reports WHERE month = ?2 AND state = 'wait' AND next_at <= ?3 ORDER BY next_at LIMIT ?4) RETURNING member_sub AS s, tries")
    .bind(iso(now + 10 * 60_000), month, iso(now), BATCH)
    .all<{ s: string; tries: number }>();
  if (!results.length) return 0;
  const tries = new Map(results.map((r) => [r.s, r.tries]));
  const mark = (sub: string, state: "sent" | "skip" | "fail" | "wait", extra: { stats?: MonthlyMine; next?: number } = {}) =>
    db
      .prepare("UPDATE monthly_reports SET state = ?1, sent_at = CASE WHEN ?1 = 'sent' THEN ?2 ELSE sent_at END, stats = COALESCE(?3, stats), next_at = COALESCE(?4, next_at) WHERE month = ?5 AND member_sub = ?6")
      .bind(state, iso(now), extra.stats ? J(extra.stats) : null, extra.next ? iso(extra.next) : null, month, sub)
      .run();
  const want = new Set(await emailOn(db, [...tries.keys()]));
  const off = new Set((await db.prepare(`SELECT member_sub AS s FROM mail_prefs WHERE monthly = 0 AND member_sub IN ${IN}`).bind(J([...tries.keys()])).all<{ s: string }>()).results.map((r) => r.s));
  const unknown = new Set<string>();
  const people = [...tries.keys()].filter((s) => want.has(s) && !off.has(s));
  for (const s of tries.keys()) if (!people.includes(s)) await mark(s, "skip");
  const mails = await lookupContactEmails(env.CENTRAL_SERVICE_SECRET, people, "course_notice", (l) => l.forEach((s) => unknown.add(s)));
  const ready = people.filter((s) => mails.has(s));
  // 沒有信箱的人跳過；會員中心這次沒有回答的（unknown）保留，10 分鐘後再查。
  for (const s of people) if (!mails.has(s)) await (unknown.has(s) ? (tries.get(s)! >= MAX_TRY ? mark(s, "fail") : undefined) : mark(s, "skip"));
  if (!ready.length) return 0;
  const [base, tokens] = await Promise.all([monthlyBase(env, month), mailTokens(db, ready)]);
  const reports = await monthlyReports(env, base, ready);
  let sent = 0;
  for (const [i, s] of ready.entries()) {
    const rep = reports.get(s)!;
    const r = await sendMail(env, mails.get(s)!, monthlyMail(rep, tokens.get(s)!));
    await logMail(db, s, "monthly", r, 1, now);
    if (r === "ok") sent++;
    if (r === "retry") {
      // 寄信服務忙、當天額度用完：這一批剩下的都不用試了，一小時後再來（不算他們的次數，最多寄到第五天）。
      await db.prepare(`UPDATE monthly_reports SET next_at = ?2, tries = tries - 1 WHERE month = ?3 AND member_sub IN ${IN}`).bind(J(ready.slice(i)), iso(now + H), month).run();
      break;
    }
    await mark(s, r === "ok" ? "sent" : "fail", r === "ok" ? { stats: rep.mine } : {});
  }
  return sent;
}

/** 後台：這個月的報告寄得怎麼樣、下一次什麼時候。 */
export async function monthlyStatus(db: D1Database, now = Date.now()): Promise<MonthlyStatus> {
  const cfg = (await loadConfig(db)).app.monthlyReport;
  const [rows, off] = await Promise.all([
    db.prepare("SELECT month, state, COUNT(*) AS n, SUM(back_at IS NOT NULL) AS b FROM monthly_reports WHERE month = (SELECT MAX(month) FROM monthly_reports) GROUP BY month, state").all<{ month: string; state: string; n: number; b: number }>(),
    db.prepare("SELECT COUNT(*) AS n FROM mail_prefs WHERE monthly = 0").first<{ n: number }>(),
  ]);
  const n = (k: string) => rows.results.find((r) => r.state === k)?.n ?? 0;
  return { month: rows.results[0]?.month ?? null, sent: n("sent"), wait: n("wait"), skip: n("skip"), fail: n("fail"), back: rows.results.reduce((a, r) => a + (r.b ?? 0), 0), nextAt: cfg.on ? new Date(nextMonthlyAt(now, cfg.day, cfg.hour)).toISOString() : null, off: off?.n ?? 0 };
}

/** 預覽：用這位會員自己的資料做一份（who＝假裝是哪一種身分）。平常看上個月；還沒過完的這個月也能看（month 指定）。 */
export async function monthlyPreview(env: Env, sub: string, month: string, who?: RecWho): Promise<MonthlyReport> {
  const base = await monthlyBase(env, month);
  return (await monthlyReports(env, base, [sub], who)).get(sub)!;
}
