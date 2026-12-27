/**
 * 每週學習報告（杜杜龍 2026-12-26：格式 ok，改成每週一次）：每星期幾、幾點（後台設，預設星期一早上 10 點）起，寄到前一天為止的那七天，
 * 每分鐘 20 封，一個人一週只會有一封（weekly_reports 的主鍵）。
 * 內容全部由數字組成，不用 AI、沒有費用。推薦、熱門用短影音那一套（kernel/sources.ts 的 report），這裡不可以另寫一套推薦。
 * 不想收：信最下面按一下，或在設定關掉；關掉全部 Email 的人也不會收到。
 */
import type { Base } from "../../kernel/base.ts";
import { parse, row, rows, run, st, write } from "../../kernel/db.ts";
import type { Job } from "../../kernel/jobs.ts";
import { reportParts } from "../../kernel/sources.ts";
import { type MemberKind, type NoticeRules, type WeeklyState, addDays, iso, SITES, twDay, twHour, weekStart } from "../../shared.ts";
import { gatesOf } from "../catalog/access.ts";
import { coverOf, lessonPic } from "../catalog/cards.ts";
import { skinAt } from "../core/festivals.ts";
import type { Lesson } from "../catalog/types.ts";
import { belongOf } from "../catalog/where.ts";
import { type Mail, mailLog, mailOpen, mailsOf, sendMail } from "./mail.ts";
import { type Card, type Mine, type Report, type Site, weeklyMail } from "./weekly-mail.ts";
import { mailOff, mailTokens } from "./prefs.ts";

const H = 3600_000;
const TW = 8 * H;
const BATCH = 20;
const MAX_TRY = 6;
const WEEK = 7 * 24 * H;
/** 超過三天沒寄完就不補了，免得快到下一封才收到。 */
const WINDOW = 3 * 24 * H;
const SHOW = 3;
const IN = "(SELECT value FROM json_each(?1))";

/** 一週用它的第一天當代號（YYYY-MM-DD）：從那天起七天，台灣時間。 */
export function weekRange(week: string): { from: string; to: string; firstDay: string; nextDay: string } {
  const at = (d: string) => iso(Date.parse(`${d}T00:00:00Z`) - TW);
  return { from: at(week), to: at(addDays(week, 7)), firstDay: week, nextDay: addDays(week, 7) };
}
/** 最近一次該寄的時間（已經到了的），寄的是到前一天為止的七天。 */
export function weeklyMoment(now: number, w: Pick<NoticeRules["weekly"], "day" | "hour">): { at: number; week: string } {
  const on = addDays(weekStart(twDay(now)), w.day - 1);
  const at = Date.parse(`${on}T00:00:00Z`) + w.hour * H - TW;
  return at <= now ? { at, week: addDays(on, -7) } : { at: at - WEEK, week: addDays(on, -14) };
}

/** 大家共用的那一份：本站成長、熱門、每個人來了幾天。一週只算一次，存在 KV，寄送期間重複用。fresh＝這一週上架的課（新的在前面），寄的時候每個人只列他看得到的。 */
type Shared = { site: Omit<Site, "newCourses" | "newCourseN">; fresh: string[]; hot: Record<MemberKind, string[]>; days: Record<string, number>; effort: number[]; people: number; quote: string };
const effortOf = (days: number, lessons: number) => days * 10 + lessons * 3;
async function sharedOf(b: Base, week: string): Promise<Shared> {
  const key = `weekly:${week}`;
  const kept = await b.env.SHARED.get<Shared>(key, "json").catch(() => null);
  if (kept?.fresh) return kept;
  const { from, to, firstDay, nextDay } = weekRange(week);
  const cat = await b.catalog();
  const parts = reportParts();
  const open = cat.list.filter((x) => x.status === "published");
  const fresh1 = open.filter((x) => x.createdAt >= from && x.createdAt < to && !x.scope.startsWith("link_"));
  const [people, seen, learned, plays, added, hot, quote] = await Promise.all([
    b.roster.filter({ limit: 1 }).then((p) => p.total ?? 0),
    rows<{ who: string; n: number }>(b.events, "SELECT who, COUNT(DISTINCT day) AS n FROM views WHERE day >= ? AND day < ? AND who NOT LIKE 'g:%' GROUP BY who", firstDay, nextDay),
    rows<{ m: string; days: number; lessons: number }>(b.watch, "SELECT member_id AS m, COUNT(*) AS days, SUM(lessons) AS lessons FROM watch_days WHERE day >= ? AND day < ? GROUP BY member_id", firstDay, nextDay),
    row<{ n: number }>(b.watch, "SELECT COUNT(*) AS n FROM watch WHERE last_at >= ? AND last_at < ?", from, to),
    // 2026-12-23 才開始記教材是哪天加的：還沒滿一週的不說這個數字。
    week < "2026-12-24" ? null : row<{ n: number }>(b.db, "SELECT COUNT(*) AS n FROM lessons l JOIN courses c ON c.id = l.course_id WHERE c.status = 'published' AND l.created_at >= ? AND l.created_at < ?", from, to),
    parts.hot?.(b, { from, to, n: 60 }) ?? { partner: [], consumer: [], outsider: [] },
    parts.quote?.(b).catch(() => "") ?? "",
  ]);
  const days: Record<string, number> = Object.fromEntries(seen.map((r) => [r.who, r.n]));
  for (const r of learned) days[r.m] = Math.max(days[r.m] ?? 0, r.days);
  const done = new Map(learned.map((r) => [r.m, r.lessons]));
  const out: Shared = {
    site: {
      members: people, lessons: open.reduce((a, x) => a + x.learn.length, 0), newLessons: added?.n ?? null, hours: Math.round(open.reduce((a, x) => a + x.minutes, 0) / 60), views: plays?.n ?? 0,
    },
    fresh: fresh1.sort((x, y) => (x.createdAt < y.createdAt ? 1 : -1)).map((x) => x.id), hot, days, people, quote,
    effort: Object.entries(days).map(([m, n]) => effortOf(n, done.get(m) ?? 0)).sort((a, z) => a - z),
  };
  // 還沒過完的（預覽）不記，數字還會變。
  if (Date.parse(to) <= Date.now()) await b.env.SHARED.put(key, JSON.stringify(out), { expirationTtl: 10 * 86_400 });
  return out;
}

const linkOf = (l: Lesson): string => (l.no ? `${l.course.path}?${l.no}` : l.course.path);
function cardOf(l: Lesson, why = ""): Card {
  const title = l.course.title.replace(/\n/g, "");
  const ser = belongOf(l.course);
  // 信裡的圖要一直打得開：只用站上自己的圖和公開的影片縮圖；mqdefault 這個尺寸沒有上下黑邊。
  const src = (lessonPic(l) ?? coverOf(l.course.art, l.course.series?.art ?? null))?.src.replace(/\/(?:hq|sd)default\.jpg/, "/mqdefault.jpg");
  return { title: l.title.replace(/\n/g, ""), from: ser && !title.startsWith(ser) ? `${ser} › ${title}` : title, img: src ? (src.startsWith("/") ? SITES.learn + src : src) : null, link: linkOf(l), why };
}

/** 一批會員的報告（同一批的查詢一次查完）。名冊問不到會丟錯誤：晚點再寄，不可以寄一封沒有名字的。 */
export async function weeklyReports(b: Base, week: string, members: string[], kind?: MemberKind): Promise<Map<string, Report>> {
  const { from, to, firstDay, nextDay } = weekRange(week);
  const list = JSON.stringify(members);
  const parts = reportParts();
  const [all, cat, cards, gates, time, watch, last, reels, badges] = await Promise.all([
    sharedOf(b, week),
    b.catalog(),
    b.roster.cards(members),
    gatesOf(b, members, kind),
    rows<{ m: string; s: number }>(b.watch, `SELECT member_id AS m, SUM(seconds) AS s FROM watch_days WHERE member_id IN ${IN} AND day >= ?2 AND day < ?3 GROUP BY member_id`, list, firstDay, nextDay),
    rows<{ m: string; lesson: string; pct: number; at: string; done: string | null }>(b.watch, `SELECT member_id AS m, lesson_id AS lesson, pct, last_at AS at, done_at AS done FROM watch WHERE member_id IN ${IN} ORDER BY last_at DESC LIMIT 20000`, list),
    rows<{ m: string; stats: string }>(b.db, `SELECT member_id AS m, stats_json AS stats FROM weekly_reports WHERE member_id IN ${IN} AND week = ?2`, list, addDays(week, -7)),
    parts.reels?.(b, { members, from, to, n: SHOW }),
    parts.badges?.(b, { members, from, to }),
  ]);
  const seconds = new Map(time.map((r) => [r.m, r.s]));
  const before = new Map(last.map((r) => [r.m, parse<Partial<Mine>>(r.stats, {})]));
  const out = new Map<string, Report>();
  for (const m of members) {
    const card = cards.get(m);
    const g = gates.get(m);
    if (!card || !g) continue;
    const mineAll = watch.filter((x) => x.m === m);
    const inWeek = mineAll.filter((x) => x.at >= from && x.at < to);
    const got = badges?.get(m) ?? [];
    const mine: Mine = { days: all.days[m] ?? 0, lessons: inWeek.length, minutes: Math.round((seconds.get(m) ?? 0) / 60), done: mineAll.filter((x) => x.done && x.done >= from && x.done < to).length, reels: reels?.get(m)?.seen ?? 0, badges: got.length };
    const eff = effortOf(mine.days, mine.done);
    const less = all.people - all.effort.length + all.effort.filter((x) => x < eff).length;
    const beats = eff > 0 && all.people >= 10 ? Math.floor((less / all.people) * 100) : 0;
    const half = mineAll.map((x) => ({ x, l: cat.lessons.get(x.lesson) })).find(({ x, l }) => l?.media && l.course.status === "published" && x.pct >= 5 && x.pct < 90 && g.lesson(l, true).open);
    const picks = (reels?.get(m)?.picks ?? []).flatMap((p) => {
      const l = cat.lessons.get(p.lesson);
      return l ? [{ l, why: p.why }] : [];
    });
    const seen = new Set([...mineAll.filter((x) => x.pct >= 50).map((x) => x.lesson), ...picks.map((p) => p.l.id), half?.x.lesson]);
    const taken = new Set<string>();
    const hot = all.hot[kind ?? card.kind].flatMap((id) => {
      const l = cat.lessons.get(id);
      if (!l || seen.has(id) || taken.has(l.course.id)) return [];
      taken.add(l.course.id);
      return [cardOf(l)];
    });
    const news = g.visible(all.fresh.flatMap((id) => cat.courses.get(id) ?? [])).filter((x) => g.fits(x));
    const prev = before.get(m);
    out.set(m, {
      week, name: card.name, mine, last: typeof prev?.lessons === "number" ? { days: 0, lessons: 0, minutes: 0, done: 0, reels: 0, badges: 0, ...prev } : null,
      beats: beats >= 50 ? Math.min(99, beats) : 0, badgeNames: got.slice(0, 3),
      resume: half ? { title: half.l!.title.replace(/\n/g, ""), from: cardOf(half.l!).from, percent: half.x.pct, link: linkOf(half.l!) } : null,
      site: { ...all.site, newCourses: news.slice(0, 3).map((x) => ({ title: x.title.replace(/\n/g, ""), link: x.path })), newCourseN: news.length }, picks: picks.map((p) => cardOf(p.l, p.why)), hot: hot.slice(0, SHOW), quote: all.quote,
    });
  }
  return out;
}

/** 到了時間就把名單排好，接著每分鐘寄一小批。回這次寄了幾封。 */
export async function weeklyTick(j: Job, now = Date.now()): Promise<number> {
  const { weekly: cfg } = await j.settings("notices");
  const { at, week } = weeklyMoment(now, cfg);
  if (!cfg.on || now > at + WINDOW || twHour(now) < 9 || twHour(now) >= 21) return 0;
  const listed = `weekly:${week}`;
  // 後台把星期幾改掉的那一週：六天內寄過就等下一次，不會一週收到兩封。
  if (!(await row(j.db, "SELECT 1 AS x FROM day_marks WHERE name >= 'weekly:' AND name < 'weekly;' AND day > ?1 LIMIT 1", addDays(week, -7)))) {
    for (let after: string | null = null; ; ) {
      const p = await j.roster.filter({ limit: 500, ...(after ? { after } : {}) });
      const ids = p.cards.filter((x) => x.state === "ok").map((x) => x.id);
      const off = await mailOff(j, ids, true);
      await run(j.db, "INSERT OR IGNORE INTO weekly_reports (week, member_id, next_at) SELECT ?1, value, ?2 FROM json_each(?3)", week, iso(now), JSON.stringify(ids.filter((x) => !off.has(x))));
      if (!p.next) break;
      after = p.next;
    }
    await run(j.db, "INSERT OR IGNORE INTO day_marks (name, day) VALUES (?, ?)", listed, week);
  }
  if (!(await mailOpen(j))) return 0;
  if (!(await row(j.db, "SELECT 1 AS x FROM weekly_reports WHERE week = ? AND state = 'wait' AND next_at <= ? LIMIT 1", week, iso(now)))) return 0;
  // Cloudflare 每天讓我們寄的封數有限（2026-12-26 查到 200 封）：一天只寄一部分，留給報名、審核那些重要的信；剩下的明天早上接著寄。
  const today = await row<{ n: number }>(j.db, "SELECT COUNT(*) AS n FROM weekly_reports WHERE week = ? AND state = 'sent' AND sent_at >= ?", week, iso(Date.parse(`${twDay(now)}T00:00:00+08:00`)));
  const room = cfg.perDay - (today?.n ?? 0);
  if (room <= 0) {
    await run(j.db, "UPDATE weekly_reports SET next_at = ?1 WHERE week = ?2 AND state = 'wait'", iso(Date.parse(`${addDays(twDay(now), 1)}T09:00:00+08:00`)), week);
    return 0;
  }
  // 先佔住（10 分鐘後才能再拿）再寄：寄到一半斷掉也不會重複寄。
  const got = await rows<{ m: string; tries: number }>(
    j.db,
    "UPDATE weekly_reports SET tries = tries + 1, next_at = ?1 WHERE week = ?2 AND state = 'wait' AND member_id IN (SELECT member_id FROM weekly_reports WHERE week = ?2 AND state = 'wait' AND next_at <= ?3 ORDER BY next_at LIMIT ?4) RETURNING member_id AS m, tries",
    iso(now + 10 * 60_000), week, iso(now), Math.min(BATCH, room),
  );
  if (!got.length) return 0;
  const mark = (m: string, state: "sent" | "skip" | "fail", mine?: Mine) => st(j.db, "UPDATE weekly_reports SET state = ?1, sent_at = CASE WHEN ?1 = 'sent' THEN ?2 ELSE sent_at END, stats_json = COALESCE(?3, stats_json) WHERE week = ?4 AND member_id = ?5", state, iso(now), mine ? JSON.stringify(mine) : null, week, m);
  const off = await mailOff(j, got.map((r) => r.m), true);
  const want = got.filter((r) => !off.has(r.m));
  const mails = await mailsOf(j, want.map((r) => r.m));
  await write(j.db, got.map((r) => (off.has(r.m) || (mails && !mails.has(r.m)) ? mark(r.m, "skip") : !mails && r.tries >= MAX_TRY ? mark(r.m, "fail") : null)));
  const ready = mails ? want.filter((r) => mails.has(r.m)).map((r) => r.m) : [];
  if (!ready.length) return 0;
  const [reports, tokens, skin] = await Promise.all([weeklyReports(j, week, ready), mailTokens(j, ready), skinAt(j)]);
  let sent = 0;
  for (const [i, m] of ready.entries()) {
    const rep = reports.get(m);
    if (!rep) continue;
    const r = await sendMail(j, mails!.get(m)!, weeklyMail(rep, tokens.get(m)!, skin));
    await mailLog(j, m, "weekly", r).run();
    if (r === "retry" || r === "full") {
      // 寄信服務忙、今天的量用完：這一批剩下的一小時後再來，不算他們的次數。
      await run(j.db, `UPDATE weekly_reports SET next_at = ?2, tries = tries - 1 WHERE week = ?3 AND member_id IN ${IN}`, JSON.stringify(ready.slice(i)), iso(now + H), week);
      break;
    }
    await mark(m, r === "ok" ? "sent" : "fail", r === "ok" ? rep.mine : undefined).run();
    if (r === "ok") sent++;
  }
  return sent;
}

/** 後台：最近一次寄得怎麼樣、下一次什麼時候。 */
export async function weeklyState(b: Base, now = Date.now()): Promise<WeeklyState> {
  const { weekly: cfg } = await b.settings("notices");
  const [list, off] = await Promise.all([
    rows<{ week: string; state: string; n: number; back: number }>(b.db, "SELECT week, state, COUNT(*) AS n, COALESCE(SUM(back_at IS NOT NULL), 0) AS back FROM weekly_reports WHERE week = (SELECT MAX(week) FROM weekly_reports) GROUP BY week, state"),
    row<{ n: number }>(b.db, "SELECT COUNT(*) AS n FROM mail_prefs WHERE weekly = 0"),
  ]);
  const n = (k: string) => list.find((r) => r.state === k)?.n ?? 0;
  return { week: list[0]?.week ?? null, sent: n("sent"), wait: n("wait"), skip: n("skip"), fail: n("fail"), back: list.reduce((a, r) => a + r.back, 0), nextAt: cfg.on ? iso(weeklyMoment(now, cfg).at + WEEK) : null, off: off?.n ?? 0 };
}
/** 用自己最近七天的資料做一份看看；kind＝假裝是哪一種身分。 */
export async function weeklyPreview(b: Base, member: string, o: { week?: string; kind?: MemberKind } = {}): Promise<Mail | null> {
  const r = (await weeklyReports(b, o.week ?? addDays(twDay(Date.now()), -7), [member], o.kind)).get(member);
  return r ? weeklyMail(r, "", await skinAt(b)) : null;
}
