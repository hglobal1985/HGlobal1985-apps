/**
 * 全站統計的數字：某幾天每一種各多少（day × 種類）。
 * 平常每天凌晨算好前一天的存進 stat_days，打開後台時只要現數今天的；杜杜龍自己的操作不算（own.ts）。
 */
import type { Base } from "../../kernel/base.ts";
import { many, row, rows, st, write } from "../../kernel/db.ts";
import type { Job } from "../../kernel/jobs.ts";
import { holders } from "../../kernel/org.ts";
import { addDays, iso, twDay } from "../../shared.ts";

/** 存在 stat_days 的種類。secs＝看了幾秒；members、guests 是那一天來過的人。 */
export const KEYS = ["members", "guests", "visits", "views", "secs", "done", "joined", "orders", "likes", "follows", "comments"] as const;
export type Key = (typeof KEYS)[number];
export type Num = { k: string; day: string; n: number };
/** 台灣某一天的開始（UTC）。 */
export const dayStart = (day: string): string => iso(Date.parse(`${day}T00:00:00Z`) - 8 * 3_600_000);

/** from～to（含）每一天、每一種各多少；沒有的不會出現。self＝連杜杜龍自己的也算。 */
export async function numbersOf(b: Base, from: string, to: string, self = false): Promise<Num[]> {
  const mine = JSON.stringify(self ? [] : await holders(b, ["super_admin"]));
  const [a, z] = [dayStart(from), dayStart(addDays(to, 1))];
  const at = (k: string, table: string, col: string, more = "") => `SELECT '${k}' AS k, date(${col}, '+8 hours') AS day, COUNT(*) AS n FROM ${table} WHERE ${col} >= ?1 AND ${col} < ?2 AND member_id NOT IN (SELECT value FROM json_each(?3))${more} GROUP BY 2`;
  const [main, watch, [people, visits, reels, joined]] = await Promise.all([
    rows<Num>(b.db, [at("likes", "likes", "at"), at("follows", "follows", "at"), at("comments", "comments", "created_at", " AND status = 'ok'"), at("orders", "orders", "at")].join(" UNION ALL "), a, z, mine),
    rows<{ day: string; secs: number; done: number }>(b.watch, "SELECT day, SUM(seconds) AS secs, SUM(lessons) AS done FROM watch_days WHERE day >= ?1 AND day <= ?2 AND member_id NOT IN (SELECT value FROM json_each(?3)) GROUP BY day", from, to, mine),
    many<[{ day: string; page: string; guest: number; people: number; n: number }, { day: string; n: number }, { day: string; views: number; secs: number }, { day: string; n: number }]>(
      b.events,
      // +page：請它照日期找（那幾天的全部列），不要翻出這種頁面從以前到現在的每一列。
      st(b.events, "SELECT day, page, substr(who, 1, 2) = 'g:' AS guest, COUNT(*) AS people, SUM(n) AS n FROM views WHERE day >= ?1 AND day <= ?2 AND +page IN ('open', 'lesson') AND self <= ?3 GROUP BY 1, 2, 3", from, to, Number(self)),
      st(b.events, "SELECT day, SUM(n) AS n FROM visits WHERE day >= ?1 AND day <= ?2 AND self <= ?3 GROUP BY day", from, to, Number(self)),
      st(b.events, "SELECT day, SUM(views) AS views, SUM(secs) AS secs FROM reel_days WHERE day >= ?1 AND day <= ?2 AND (who <> 'super' OR ?3) GROUP BY day", from, to, Number(self)),
      st(b.events, "SELECT day, COUNT(*) AS n FROM first_days WHERE day >= ?1 AND day <= ?2 GROUP BY day", from, to),
    ),
  ]);
  const out = new Map<string, Num>();
  const add = (k: Key, day: string, n: number) => {
    const x = out.get(`${k}:${day}`);
    if (x) x.n += n;
    else if (n) out.set(`${k}:${day}`, { k, day, n });
  };
  for (const x of main) add(x.k as Key, x.day, x.n);
  for (const x of watch) (add("secs", x.day, x.secs), add("done", x.day, x.done));
  for (const x of people) x.page === "open" ? add(x.guest ? "guests" : "members", x.day, x.people) : add("views", x.day, x.n);
  for (const x of visits) add("visits", x.day, x.n);
  for (const x of reels) (add("views", x.day, x.views), add("secs", x.day, Math.round(x.secs)));
  for (const x of joined) add("joined", x.day, x.n);
  return [...out.values()].map((x) => ({ ...x, n: Math.round(x.n) }));
}

/** 到現在一共（每天凌晨整張表數一次；後台看的時候再加上今天的）。x. 開頭的是統計頁最下面那幾個數字。 */
async function totalsOf(b: Base): Promise<Num[]> {
  const n = (k: string, sql: string) => ({ k, sql });
  const main = [
    n("views", "SELECT COALESCE(SUM(views), 0) AS n FROM counts WHERE kind = 'play'"),
    n("likes", "SELECT COALESCE(SUM(likes + guest_likes), 0) AS n FROM counts"),
    n("follows", "SELECT COUNT(*) AS n FROM follows"),
    n("comments", "SELECT COUNT(*) AS n FROM comments WHERE status = 'ok'"),
    n("orders", "SELECT COUNT(*) AS n FROM orders"),
    n("x.open", "SELECT COUNT(*) AS n FROM enrollments WHERE state = 'ok'"),
    n("x.lists", "SELECT COUNT(*) AS n FROM lists"),
    n("x.badges", "SELECT COUNT(*) AS n FROM member_badges"),
    n("x.push", "SELECT COUNT(DISTINCT member_id) AS n FROM push_devices"),
    n("x.login", "SELECT COUNT(DISTINCT member_id) AS n FROM sessions WHERE revoked_at IS NULL"),
    n("x.files", "SELECT COUNT(*) AS n FROM locker_files WHERE deleted_at IS NULL"),
  ];
  const [a, [w], [e, secs], [c]] = await Promise.all([
    many<{ n: number }[]>(b.db, ...main.map((x) => st(b.db, x.sql))),
    many<[{ secs: number; done: number }]>(b.watch, st(b.watch, "SELECT COALESCE(SUM(seconds), 0) AS secs, COALESCE(SUM(lessons), 0) AS done FROM learn_totals")),
    many<[{ n: number }, { n: number }]>(b.events, st(b.events, "SELECT COUNT(*) AS n FROM first_days"), st(b.events, "SELECT COALESCE(SUM(n), 0) AS n FROM stat_days WHERE k = 'secs' AND day <> ''")),
    many<[{ n: number }]>(b.chat, st(b.chat, "SELECT COUNT(*) AS n FROM chat_convs")),
  ]);
  return [...main.map((x, i) => ({ k: x.k, n: (a[i] as unknown as { n: number }[])[0]?.n ?? 0 })), { k: "secs", n: Math.max(w[0]?.secs ?? 0, secs[0]?.n ?? 0) }, { k: "done", n: w[0]?.done ?? 0 }, { k: "joined", n: e[0]?.n ?? 0 }, { k: "x.chat", n: c[0]?.n ?? 0 }].map((x) => ({ ...x, day: "" }));
}

async function keep(j: Job, all: readonly Num[]): Promise<void> {
  for (let i = 0; i < all.length; i += 1000) {
    await write(j.events, [st(j.events, "INSERT INTO stat_days (k, day, n) SELECT json_extract(value, '$.k'), json_extract(value, '$.day'), json_extract(value, '$.n') FROM json_each(?) WHERE true ON CONFLICT(k, day) DO UPDATE SET n = excluded.n", JSON.stringify(all.slice(i, i + 1000)))]);
  }
}
/** 最多往回補幾天（剛搬家、停了好幾天）。 */
const BACK = 400;
/** 每天凌晨：把還沒算過的那幾天算好存起來；前一天剛過完，再算一次才完整。 */
export async function rollStats(j: Job): Promise<{ note: string }> {
  const to = addDays(twDay(j.ms), -1);
  // 上次算到哪一天：visits 每天都留一列，沒有人來也寫 0。
  const last = (await row<{ day: string | null }>(j.events, "SELECT MAX(day) AS day FROM stat_days WHERE k = 'visits'"))?.day;
  const far = addDays(to, -BACK);
  const from = !last || last < far ? far : last > to ? to : last;
  const list = await numbersOf(j, from, to);
  if (!list.some((x) => x.k === "visits" && x.day === to)) list.push({ k: "visits", day: to, n: 0 });
  await keep(j, list);
  // 先存每天的，再算一共（看了多久＝每天加起來，連短影音、訪客看的都在內）。
  await keep(j, await totalsOf(j));
  return { note: from === to ? `算好 ${to}` : `算好 ${from} 到 ${to}` };
}
