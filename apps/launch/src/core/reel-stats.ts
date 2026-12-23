/**
 * 短影音成效的統計（杜杜龍 2026-12-22，規則見 docs/rules/reels-recommend.md「短影音成效」）。
 * - 會員的滑動紀錄本來就在 reel_events：rollReels 從上次算到的那一筆接著加總進 reel_day／reel_hour（排程每 10 分鐘、開成效頁時各算一次；兩邊同時跑也不會重複加）。
 * - 訪客不留逐筆紀錄：收到時直接加進總數，不記是誰、不記裝置。
 * - 日期、時段用台灣時間。
 */
import { REEL_PLATS, SKIP_SEC, type ReelPlat, type ReelStats, type StartRow, type StatPeriod } from "../contract/reel-stats.ts";
import type { D1Database, D1PreparedStatement } from "../d1.ts";

const NUMS = ["shows", "skips", "s10", "s30", "fulls", "agains", "secs", "opens", "likes"] as const;
const ADD_DAY = `ON CONFLICT(day, lesson_id, who) DO UPDATE SET ${NUMS.map((k) => `${k} = ${k} + excluded.${k}`).join(", ")}`;
const ADD_HOUR = "ON CONFLICT(day, hour, who) DO UPDATE SET shows = shows + excluded.shows";
const WHO = "CASE WHEN m.is_admin = 1 THEN 'adm' WHEN h.identity = 'business' THEN 'biz' WHEN h.identity = 'consumer' THEN 'con' ELSE 'non' END";
const STEP = 20_000;

export async function rollReels(db: D1Database): Promise<void> {
  for (let i = 0; i < 10; i++) {
    const [wm, top] = await Promise.all([db.prepare("SELECT CAST(v AS INTEGER) AS n FROM space_settings WHERE k = 'reel-roll'").first<{ n: number }>(), db.prepare("SELECT MAX(id) AS n FROM reel_events").first<{ n: number | null }>()]);
    if (!wm || !top?.n || top.n <= wm.n) return;
    const to = Math.min(top.n, wm.n + STEP);
    // 三句在同一個交易裡、都檢查「還是從我看到的那一筆開始」：別人先算完了就全部不做。
    const from = `FROM reel_events e LEFT JOIN member_hglobal h ON h.member_sub = e.sub LEFT JOIN member_contacts m ON m.member_sub = e.sub
      WHERE e.id > ?1 AND e.id <= ?2 AND (SELECT CAST(v AS INTEGER) FROM space_settings WHERE k = 'reel-roll') = ?1`;
    // 舊紀錄沒帶片段長度的，用現在設定的秒數（沒設定＝50 秒）。
    const clip = "CASE WHEN e.clip > 0 THEN e.clip ELSE COALESCE((SELECT CAST(json_extract(v, '$.clipSec') AS REAL) FROM space_settings WHERE k = 'reels'), 50) END";
    const dw = "e.kind = 'dwell'";
    const full = `(${dw} AND e.sec >= 0.9 * ${clip})`;
    await db.batch([
      db
        .prepare(
          `INSERT INTO reel_day (day, lesson_id, who, ${NUMS.join(", ")})
           SELECT date(e.at, '+8 hours'), e.lesson_id, ${WHO}, SUM(${dw}), SUM(${dw} AND e.sec < ${SKIP_SEC}), SUM(${dw} AND e.sec >= 10 AND NOT ${full}), SUM(${dw} AND e.sec >= 30 AND NOT ${full}),
             SUM(${full}), SUM(${dw} AND e.sec >= 1.9 * ${clip}), SUM(CASE WHEN ${dw} THEN e.sec ELSE 0 END), SUM(e.kind = 'open'), SUM(e.kind = 'like') - SUM(e.kind = 'unlike')
           ${from} AND e.kind IN ('dwell', 'open', 'like', 'unlike') GROUP BY 1, 2, 3 ${ADD_DAY}`,
        )
        .bind(wm.n, to),
      db.prepare(`INSERT INTO reel_hour (day, hour, who, shows) SELECT date(e.at, '+8 hours'), CAST(strftime('%H', e.at, '+8 hours') AS INTEGER), ${WHO}, COUNT(*) ${from} AND ${dw} GROUP BY 1, 2, 3 ${ADD_HOUR}`).bind(wm.n, to),
      db.prepare("UPDATE space_settings SET v = ?2 WHERE k = 'reel-roll' AND CAST(v AS INTEGER) = ?1").bind(wm.n, String(to)),
    ]);
  }
}

/** 訪客的停留、看完整版：直接加進總數。 */
export function guestStats(db: D1Database, events: { id: string; kind: string; sec: number; clip: number }[], clipSec: number, now = Date.now()): D1PreparedStatement[] {
  const tw = new Date(now + 8 * 3600_000).toISOString();
  const day = tw.slice(0, 10), hour = Number(tw.slice(11, 13));
  const out: D1PreparedStatement[] = [];
  let shows = 0;
  for (const e of events) {
    if (e.kind !== "dwell" && e.kind !== "open") continue;
    const dw = e.kind === "dwell";
    const clip = e.clip > 0 ? e.clip : clipSec;
    const full = dw && e.sec >= 0.9 * clip;
    const v = [dw, dw && e.sec < SKIP_SEC, dw && e.sec >= 10 && !full, dw && e.sec >= 30 && !full, full, dw && e.sec >= 1.9 * clip].map(Number);
    if (dw) shows++;
    out.push(db.prepare(`INSERT INTO reel_day (day, lesson_id, who, ${NUMS.join(", ")}) VALUES (?, ?, 'guest', ?, ?, ?, ?, ?, ?, ?, ?, 0) ${ADD_DAY}`).bind(day, e.id, ...v, dw ? e.sec : 0, dw ? 0 : 1));
  }
  if (shows) out.push(db.prepare(`INSERT INTO reel_hour (day, hour, who, shows) VALUES (?, ?, 'guest', ?) ${ADD_HOUR}`).bind(day, hour, shows));
  return out;
}
/** 幾秒開始播（杜杜龍 2026-12-23）：會員、訪客都直接加進總數，不記是誰。ok＝false：等超過 3 秒沒等到就滑走。 */
export type StartEvent = { id: string; sec: number; plat: ReelPlat; first: boolean; ok: boolean };
export const platOf = (v: unknown): ReelPlat => (REEL_PLATS.includes(v as ReelPlat) ? (v as ReelPlat) : "other");
export function startStats(db: D1Database, events: StartEvent[], now = Date.now()): D1PreparedStatement[] {
  const day = new Date(now + 8 * 3600_000).toISOString().slice(0, 10);
  const K = ["n", "secs", "b1", "b2", "b4", "b8", "fails"] as const;
  const sql = `INSERT INTO reel_starts (day, lesson_id, plat, first, ${K.join(", ")}) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(day, lesson_id, plat, first) DO UPDATE SET ${K.map((k) => `${k} = ${k} + excluded.${k}`).join(", ")}`;
  return events.map(({ id, sec, plat, first, ok }) => {
    const s = Math.min(60, sec); // 放著等很久的不要把平均拉歪
    const in_ = (lo: number, hi: number) => Number(ok && s > lo && s <= hi);
    return db.prepare(sql).bind(day, id, plat, Number(first), Number(ok), ok ? s : 0, in_(-1, 1), in_(1, 2), in_(2, 4), in_(4, 8), Number(!ok));
  });
}
/** 訪客按讚／收回：成效的讚數跟著加減。 */
export const guestLikeStat = (db: D1Database, id: string, on: boolean): D1PreparedStatement =>
  db.prepare(`INSERT INTO reel_day (day, lesson_id, who, likes) VALUES (date('now', '+8 hours'), ?, 'guest', ?) ON CONFLICT(day, lesson_id, who) DO UPDATE SET likes = likes + excluded.likes`).bind(id, on ? 1 : -1);

const NO_KEY = "reel-tips-no";
const NO_DAYS = 30;
const loadNo = async (db: D1Database): Promise<Record<string, number>> => {
  const r = await db.prepare("SELECT v FROM space_settings WHERE k = ?").bind(NO_KEY).first<{ v: string }>();
  try {
    return Object.fromEntries(Object.entries(JSON.parse(r?.v ?? "{}") as Record<string, number>).filter(([, t]) => Date.now() - t < NO_DAYS * 86400_000));
  } catch {
    return {};
  }
};
/** 「先不要」：這個建議 30 天內不再出現。 */
export async function skipTip(db: D1Database, key: string): Promise<void> {
  const v = JSON.stringify({ ...(await loadNo(db)), [key]: Date.now() });
  await db.prepare("INSERT INTO space_settings (k, v) VALUES (?1, ?2) ON CONFLICT(k) DO UPDATE SET v = ?2").bind(NO_KEY, v).run();
}

export async function loadStats(db: D1Database, days: StatPeriod): Promise<Omit<ReelStats, "videos" | "doc" | "brands">> {
  await rollReels(db).catch((e) => console.error("reel roll", e instanceof Error ? e.message : "error"));
  const w = days ? `WHERE day > date('now', '+8 hours', '-${days} days')` : "";
  const [rows, daily, hours, starts, no, since] = await Promise.all([
    db.prepare(`SELECT lesson_id AS id, who, ${NUMS.map((k) => `SUM(${k}) AS ${k}`).join(", ")} FROM reel_day ${w} GROUP BY lesson_id, who`).all<ReelStats["rows"][number]>().then((r) => r.results),
    db.prepare(`SELECT day, who, SUM(shows) AS shows, SUM(skips) AS skips, SUM(fulls) AS fulls FROM reel_day ${w} GROUP BY day, who ORDER BY day`).all<ReelStats["daily"][number]>().then((r) => r.results),
    db.prepare(`SELECT hour, who, SUM(shows) AS shows FROM reel_hour ${w} GROUP BY hour, who`).all<ReelStats["hours"][number]>().then((r) => r.results),
    db.prepare(`SELECT lesson_id AS id, plat, first, SUM(n) AS n, SUM(secs) AS secs, SUM(b1) AS b1, SUM(b2) AS b2, SUM(b4) AS b4, SUM(b8) AS b8, SUM(fails) AS fails FROM reel_starts ${w} GROUP BY lesson_id, plat, first`).all<StartRow>().then((r) => r.results),
    loadNo(db),
    db.prepare("SELECT MIN(day) AS d FROM reel_day").first<{ d: string | null }>(),
  ]);
  return { days, rows, daily, hours, starts, no: Object.keys(no), since: since?.d ?? null };
}
