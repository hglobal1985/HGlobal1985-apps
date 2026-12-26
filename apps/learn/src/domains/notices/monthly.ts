/**
 * 每月學習報告：每月幾號幾點（後台設）起寄上個月的，每分鐘 20 封，一個人一個月只會有一封（monthly_reports 的主鍵）。
 * 內容全部由數字組成，不用 AI、沒有費用。推薦、熱門用短影音那一套（kernel/sources.ts 的 report），這裡不可以另寫一套推薦。
 * 不想收：信最下面按一下，或在設定關掉；關掉全部 Email 的人也不會收到。
 * 第一次寄給會員以前（杜杜龍 2026-12-26）：先寄一封範本給超級管理員，他在後台按「可以寄」才開始寄；按過一次，以後每個月自動寄、不再問。
 */
import type { Base } from "../../kernel/base.ts";
import { parse, row, rows, run, st, write } from "../../kernel/db.ts";
import type { Job } from "../../kernel/jobs.ts";
import { holders } from "../../kernel/org.ts";
import { reportParts } from "../../kernel/sources.ts";
import { type MemberKind, type MonthlyState, type NoticeRules, iso, SITES, twDay, twHour } from "../../shared.ts";
import { gatesOf } from "../catalog/access.ts";
import { coverOf, lessonPic } from "../catalog/cards.ts";
import type { Lesson } from "../catalog/types.ts";
import { type Mail, mailLog, mailOpen, mailsOf, sendMail } from "./mail.ts";
import { type Card, type Mine, type Report, type Site, monthlyMail, sampleNote } from "./monthly-mail.ts";
import { mailOff, mailTokens } from "./prefs.ts";

const H = 3600_000;
const TW = 8 * H;
const BATCH = 20;
const MAX_TRY = 6;
/** 超過五天沒寄完就不補了，免得月中才收到上個月的報告。 */
const WINDOW = 5 * 24 * H;
const SHOW = 3;
const IN = "(SELECT value FROM json_each(?1))";

export const shiftMonth = (month: string, by: number): string => {
  const n = Number(month.slice(0, 4)) * 12 + Number(month.slice(5)) - 1 + by;
  return `${Math.floor(n / 12)}-${String((n % 12) + 1).padStart(2, "0")}`;
};
/** 台灣時間那個月的第一天，到下個月第一天。 */
export function monthRange(month: string): { from: string; to: string; firstDay: string; nextDay: string } {
  const next = shiftMonth(month, 1);
  const at = (m: string) => iso(Date.parse(`${m}-01T00:00:00Z`) - TW);
  return { from: at(month), to: at(next), firstDay: `${month}-01`, nextDay: `${next}-01` };
}
const thisMonth = (now: number) => iso(now + TW).slice(0, 7);
/** 這個月幾號幾點寄、寄的是哪個月的。 */
export const monthlyMoment = (now: number, m: NoticeRules["monthly"]): { at: number; month: string } => ({
  at: Date.parse(`${thisMonth(now)}-${String(m.day).padStart(2, "0")}T00:00:00Z`) + m.hour * H - TW,
  month: shiftMonth(thisMonth(now), -1),
});
const nextAt = (now: number, m: NoticeRules["monthly"]): number => {
  const cur = monthlyMoment(now, m).at;
  return cur > now ? cur : monthlyMoment(Date.parse(`${shiftMonth(thisMonth(now), 1)}-02T00:00:00Z`), m).at;
};

/** 大家共用的那一份：本站成長、熱門、每個人來了幾天。一個月只算一次，存在 KV，寄送期間重複用。fresh＝這個月上架的課（新的在前面），寄的時候每個人只列他看得到的。 */
type Shared = { site: Omit<Site, "newCourses" | "newCourseN">; fresh: string[]; hot: Record<MemberKind, string[]>; days: Record<string, number>; effort: number[]; people: number; quote: string };
const effortOf = (days: number, lessons: number) => days * 10 + lessons * 3;
async function sharedOf(b: Base, month: string): Promise<Shared> {
  const key = `monthly:${month}`;
  // 這個月還沒過完（範本）：數字還會變，不可以記起來，不然下個月寄出去的會是半個月的數字。
  const over = month < thisMonth(Date.now());
  const kept = !over ? null : await b.env.SHARED.get<Shared>(key, "json").catch(() => null);
  if (kept?.fresh) return kept;
  const { from, to, firstDay, nextDay } = monthRange(month);
  const cat = await b.catalog();
  const parts = reportParts();
  const open = cat.list.filter((x) => x.status === "published");
  const fresh1 = open.filter((x) => x.createdAt >= from && x.createdAt < to && !x.scope.startsWith("link_"));
  const [people, seen, learned, plays, added, hot, quote] = await Promise.all([
    b.roster.filter({ limit: 1 }).then((p) => p.total ?? 0),
    rows<{ who: string; n: number }>(b.events, "SELECT who, COUNT(DISTINCT day) AS n FROM views WHERE day >= ? AND day < ? AND who NOT LIKE 'g:%' GROUP BY who", firstDay, nextDay),
    rows<{ m: string; days: number; lessons: number }>(b.watch, "SELECT member_id AS m, COUNT(*) AS days, SUM(lessons) AS lessons FROM watch_days WHERE day >= ? AND day < ? GROUP BY member_id", firstDay, nextDay),
    row<{ n: number }>(b.watch, "SELECT COUNT(*) AS n FROM watch WHERE last_at >= ? AND last_at < ?", from, to),
    // 2026-12-23 才開始記教材是哪天加的：還沒滿一個月的月份不說這個數字。
    month < "2027-01" ? null : row<{ n: number }>(b.db, "SELECT COUNT(*) AS n FROM lessons l JOIN courses c ON c.id = l.course_id WHERE c.status = 'published' AND l.created_at >= ? AND l.created_at < ?", from, to),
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
  if (over) await b.env.SHARED.put(key, JSON.stringify(out), { expirationTtl: 10 * 86_400 });
  return out;
}

const linkOf = (l: Lesson): string => (l.no ? `${l.course.path}?${l.no}` : l.course.path);
function cardOf(l: Lesson, why = ""): Card {
  const title = l.course.title.replace(/\n/g, "");
  const ser = l.course.series?.title ?? "";
  // 信裡的圖要一直打得開：只用站上自己的圖和公開的影片縮圖；mqdefault 這個尺寸沒有上下黑邊。
  const src = (lessonPic(l) ?? coverOf(l.course.art, l.course.series?.art ?? null))?.src.replace(/\/(?:hq|sd)default\.jpg/, "/mqdefault.jpg");
  return { title: l.title.replace(/\n/g, ""), from: ser && !title.startsWith(ser) ? `${ser} › ${title}` : title, img: src ? (src.startsWith("/") ? SITES.learn + src : src) : null, link: linkOf(l), why };
}

/** 一批會員的報告（同一批的查詢一次查完）。名冊問不到會丟錯誤：晚點再寄，不可以寄一封沒有名字的。 */
export async function monthlyReports(b: Base, month: string, members: string[], kind?: MemberKind): Promise<Map<string, Report>> {
  const { from, to, firstDay, nextDay } = monthRange(month);
  const list = JSON.stringify(members);
  const parts = reportParts();
  const [all, cat, cards, gates, time, watch, last, reels, badges] = await Promise.all([
    sharedOf(b, month),
    b.catalog(),
    b.roster.cards(members),
    gatesOf(b, members, kind),
    rows<{ m: string; s: number }>(b.watch, `SELECT member_id AS m, SUM(seconds) AS s FROM watch_days WHERE member_id IN ${IN} AND day >= ?2 AND day < ?3 GROUP BY member_id`, list, firstDay, nextDay),
    rows<{ m: string; lesson: string; pct: number; at: string; done: string | null }>(b.watch, `SELECT member_id AS m, lesson_id AS lesson, pct, last_at AS at, done_at AS done FROM watch WHERE member_id IN ${IN} ORDER BY last_at DESC LIMIT 20000`, list),
    rows<{ m: string; stats: string }>(b.db, `SELECT member_id AS m, stats_json AS stats FROM monthly_reports WHERE member_id IN ${IN} AND month = ?2`, list, shiftMonth(month, -1)),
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
    const inMonth = mineAll.filter((x) => x.at >= from && x.at < to);
    const got = badges?.get(m) ?? [];
    const mine: Mine = { days: all.days[m] ?? 0, lessons: inMonth.length, minutes: Math.round((seconds.get(m) ?? 0) / 60), done: mineAll.filter((x) => x.done && x.done >= from && x.done < to).length, reels: reels?.get(m)?.seen ?? 0, badges: got.length };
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
    const news = g.visible(all.fresh.flatMap((id) => cat.courses.get(id) ?? []));
    const prev = before.get(m);
    out.set(m, {
      month, name: card.name, mine, last: typeof prev?.lessons === "number" ? { days: 0, lessons: 0, minutes: 0, done: 0, reels: 0, badges: 0, ...prev } : null,
      beats: beats >= 50 ? Math.min(99, beats) : 0, badgeNames: got.slice(0, 3),
      resume: half ? { title: half.l!.title.replace(/\n/g, ""), from: cardOf(half.l!).from, percent: half.x.pct, link: linkOf(half.l!) } : null,
      site: { ...all.site, newCourses: news.slice(0, 3).map((x) => ({ title: x.title.replace(/\n/g, ""), link: x.path })), newCourseN: news.length }, picks: picks.map((p) => cardOf(p.l, p.why)), hot: hot.slice(0, SHOW), quote: all.quote,
    });
  }
  return out;
}

/** 寄範本給杜杜龍：一天試一次，寄到了就不再寄。快到月底時用這個月到今天為止的數字，才看得到內容。 */
async function sendSample(j: Job, now: number): Promise<void> {
  const seen = await row(j.db, "SELECT 1 AS x FROM day_marks WHERE name = 'monthly.sample' OR (name = 'monthly.try' AND day = ?) LIMIT 1", twDay(now));
  if (seen || !(await mailOpen(j)) || !(await run(j.db, "INSERT OR IGNORE INTO day_marks (name, day) VALUES ('monthly.try', ?)", twDay(now)))) return;
  const to = await holders(j, ["super_admin"]);
  const month = shiftMonth(thisMonth(now + 7 * 24 * H), -1);
  const [mails, reports] = await Promise.all([mailsOf(j, to), monthlyReports(j, month, to)]);
  for (const m of to) {
    const [mail, r] = [mails?.get(m), reports.get(m)];
    if (!mail || !r) continue;
    const res = await sendMail(j, mail, sampleNote(monthlyMail(r, "")));
    await mailLog(j, m, "monthly", res).run();
    // 日期寫很遠：這張表 40 天前的會清掉，清掉就會再寄一次範本。
    if (res === "ok") await run(j.db, "INSERT OR IGNORE INTO day_marks (name, day) VALUES ('monthly.sample', '9999-12-31')");
  }
}

/** 到了時間就把名單排好，接著每分鐘寄一小批。回這次寄了幾封。 */
export async function monthlyTick(j: Job, now = Date.now()): Promise<number> {
  const { monthly: cfg } = await j.settings("notices");
  const { at, month } = monthlyMoment(now, cfg);
  if (cfg.on && !(await j.settings("monthly_ok")).at) {
    if (twHour(now) >= 9 && twHour(now) < 21) await sendSample(j, now);
    return 0;
  }
  if (!cfg.on || now < at || now > at + WINDOW || twHour(now) < 9 || twHour(now) >= 21) return 0;
  const listed = `monthly:${month}`;
  if (!(await row(j.db, "SELECT 1 AS x FROM day_marks WHERE name = ?", listed))) {
    for (let after: string | null = null; ; ) {
      const p = await j.roster.filter({ limit: 500, ...(after ? { after } : {}) });
      const ids = p.cards.filter((x) => x.state === "ok").map((x) => x.id);
      const off = await mailOff(j, ids, true);
      await run(j.db, "INSERT OR IGNORE INTO monthly_reports (month, member_id, next_at) SELECT ?1, value, ?2 FROM json_each(?3)", month, iso(now), JSON.stringify(ids.filter((x) => !off.has(x))));
      if (!p.next) break;
      after = p.next;
    }
    await run(j.db, "INSERT OR IGNORE INTO day_marks (name, day) VALUES (?, ?)", listed, month);
  }
  if (!(await mailOpen(j))) return 0;
  // 先佔住（10 分鐘後才能再拿）再寄：寄到一半斷掉也不會重複寄。
  const got = await rows<{ m: string; tries: number }>(
    j.db,
    "UPDATE monthly_reports SET tries = tries + 1, next_at = ?1 WHERE month = ?2 AND state = 'wait' AND member_id IN (SELECT member_id FROM monthly_reports WHERE month = ?2 AND state = 'wait' AND next_at <= ?3 ORDER BY next_at LIMIT ?4) RETURNING member_id AS m, tries",
    iso(now + 10 * 60_000), month, iso(now), BATCH,
  );
  if (!got.length) return 0;
  const mark = (m: string, state: "sent" | "skip" | "fail", mine?: Mine) => st(j.db, "UPDATE monthly_reports SET state = ?1, sent_at = CASE WHEN ?1 = 'sent' THEN ?2 ELSE sent_at END, stats_json = COALESCE(?3, stats_json) WHERE month = ?4 AND member_id = ?5", state, iso(now), mine ? JSON.stringify(mine) : null, month, m);
  const off = await mailOff(j, got.map((r) => r.m), true);
  const want = got.filter((r) => !off.has(r.m));
  const mails = await mailsOf(j, want.map((r) => r.m));
  await write(j.db, got.map((r) => (off.has(r.m) || (mails && !mails.has(r.m)) ? mark(r.m, "skip") : !mails && r.tries >= MAX_TRY ? mark(r.m, "fail") : null)));
  const ready = mails ? want.filter((r) => mails.has(r.m)).map((r) => r.m) : [];
  if (!ready.length) return 0;
  const [reports, tokens] = await Promise.all([monthlyReports(j, month, ready), mailTokens(j, ready)]);
  let sent = 0;
  for (const [i, m] of ready.entries()) {
    const rep = reports.get(m);
    if (!rep) continue;
    const r = await sendMail(j, mails!.get(m)!, monthlyMail(rep, tokens.get(m)!));
    await mailLog(j, m, "monthly", r).run();
    if (r === "retry" || r === "full") {
      // 寄信服務忙、今天的量用完：這一批剩下的一小時後再來，不算他們的次數。
      await run(j.db, `UPDATE monthly_reports SET next_at = ?2, tries = tries - 1 WHERE month = ?3 AND member_id IN ${IN}`, JSON.stringify(ready.slice(i)), iso(now + H), month);
      break;
    }
    await mark(m, r === "ok" ? "sent" : "fail", r === "ok" ? rep.mine : undefined).run();
    if (r === "ok") sent++;
  }
  return sent;
}

/** 後台：最近一次寄得怎麼樣、下一次什麼時候。 */
export async function monthlyState(b: Base, now = Date.now()): Promise<MonthlyState> {
  const { monthly: cfg } = await b.settings("notices");
  const [list, off, ok, sample] = await Promise.all([
    rows<{ month: string; state: string; n: number; back: number }>(b.db, "SELECT month, state, COUNT(*) AS n, COALESCE(SUM(back_at IS NOT NULL), 0) AS back FROM monthly_reports WHERE month = (SELECT MAX(month) FROM monthly_reports) GROUP BY month, state"),
    row<{ n: number }>(b.db, "SELECT COUNT(*) AS n FROM mail_prefs WHERE monthly = 0"),
    b.settings("monthly_ok"),
    row(b.db, "SELECT 1 AS x FROM day_marks WHERE name = 'monthly.sample' LIMIT 1"),
  ]);
  const n = (k: string) => list.find((r) => r.state === k)?.n ?? 0;
  // 還沒按「可以」、又正好在月初寄送的那幾天：按了會馬上寄，不是等下個月。
  const { at } = monthlyMoment(now, cfg);
  const soon = !ok.at && now >= at && now <= at + WINDOW;
  return { okAt: ok.at, sample: !!sample, month: list[0]?.month ?? null, sent: n("sent"), wait: n("wait"), skip: n("skip"), fail: n("fail"), back: list.reduce((a, r) => a + r.back, 0), nextAt: cfg.on ? iso(soon ? now : nextAt(now, cfg)) : null, off: off?.n ?? 0 };
}
/** 用自己的資料做一份看看；kind＝假裝是哪一種身分。 */
export async function monthlyPreview(b: Base, member: string, o: { month?: string; kind?: MemberKind } = {}): Promise<Mail | null> {
  const r = (await monthlyReports(b, o.month ?? shiftMonth(thisMonth(Date.now()), -1), [member], o.kind)).get(member);
  return r ? monthlyMail(r, "") : null;
}
