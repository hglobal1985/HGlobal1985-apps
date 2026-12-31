/**
 * 學習時數（POST /watch）：前台每分鐘、暫停和離開時回報「真的播過哪幾格」（packages/shared/src/watch/cells.ts）。
 * 格數不可能比經過的時間多：從拿到播放資料（憑據上的時間）或上次回報到現在，最多只收這麼多格新的。
 * 同一格只算一次，所以重看不會再加時數；但那一天照樣算有學習（連續天數）。
 * 完整版和分段是同一支影片：看了一種，另一種的進度跟著走（twins.ts），時數不重複加，看完的分段照樣算看完一堂。
 */
import { type WatchBack, type WatchSend, addCells, countCells, shareCells, twDay } from "../../shared.ts";
import type { Ctx } from "../../kernel/ctx.ts";
import { type Stmt, many, rows, run, st, write } from "../../kernel/db.ts";
import { checkBadges } from "../achieve/uses.ts";
import { secondsOf } from "../catalog/index.ts";
import type { Catalog, Course, Lesson } from "../catalog/types.ts";
import { readTicket } from "./info.ts";
import { twinsOf } from "./twins.ts";

/** 最快 2 倍速，再多留兩成；拿到資料到真的開始播、網路慢，另外多給一分半。 */
const FASTEST = 2.4;
const SLACK = 90;
/** 重看的時候，播滿幾秒才算那天有學習。 */
const REAL = 30;
const LONGEST = 8 * 3600;
const DAY = 86_400_000;

type Had = { play: string; cells: string; seconds: number; done: string | null; at: string };
type Item = { l: Lesson; on: Course; got: number; sent: WatchSend };
/** whole＝看到這麼多就算看完；完整版不算一堂，所以 done 一直是 false。shared＝從另一種算進來的，沒有直接打開。 */
type Next = { l: Lesson; on: Course; long: number; cells: string; pct: number; seconds: number; whole: boolean; done: boolean; fresh: boolean; more: boolean; pos: number | null; shared: boolean };

export async function saveWatch(c: Ctx): Promise<{ list: WatchBack[] }> {
  const me = c.me;
  const [cat, rules, items] = await Promise.all([c.catalog(), c.settings("learn"), itemsOf(c)]);
  if (!items.length) return { list: [] };
  const [had, total] = await many<[Had, { day: string }]>(
    c.watch,
    st(c.watch, "SELECT w.play_id AS play, w.cells, w.seconds, w.done_at AS done, w.last_at AS at FROM json_each(?) j CROSS JOIN watch w ON w.member_id = ? AND w.play_id = j.value", JSON.stringify([...new Set(items.flatMap((x) => [x.l.play, ...twinsOf(cat, x.l).map((t) => t.l.play)]))]), me.id),
    st(c.watch, "SELECT last_day AS day FROM learn_totals WHERE member_id = ?", me.id),
  );
  const old = new Map(had.map((r) => [r.play, r]));
  const list = withTwins(cat, items.map((x) => next(c, x, old.get(x.l.play), rules.donePct)), old, rules.donePct);
  const today = twDay(c.ms);
  const learned = list.some((x) => x.more) || items.reduce((n, x) => n + num(x.sent.sec, 0, 3600), 0) >= REAL;
  const started = [...new Set(list.filter((x) => x.pct >= rules.startPct).map((x) => x.on.id))];
  // 先算「多了幾秒、多看完幾支」再改每支的紀錄：同一個 batch 裡照順序做，兩支手機同時回報也不會重複加。
  await write(c.watch, [...(learned ? daily(c, list, today) : []), watched(c, list), started.length > 0 && begun(c, started)]);
  c.after(fillLong(c, items), "補上影片長度");
  if (list.some((x) => x.fresh) || (learned && total[0]?.day !== today)) c.after(checkBadges(c, me.id), "看有沒有新的徽章");
  const whole = await finished(c, cat, list);
  return { list: list.map((x) => ({ lesson: x.l.id, play: x.l.play, cells: x.cells, pct: x.pct, done: x.done || x.whole, fresh: x.fresh, course: x.fresh && whole.has(x.on.id), on: x.on.id })) };
}

const num = (v: unknown, min: number, max: number): number => (typeof v === "number" && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : min);
/** 憑據對的才收；同一支影片送了好幾筆只留最後一筆（前台會先合併好）。 */
async function itemsOf(c: Ctx): Promise<Item[]> {
  const cat = await c.catalog();
  const { list } = await c.body<{ list?: WatchSend[] }>();
  const out = new Map<string, Item>();
  for (const sent of Array.isArray(list) ? list.slice(0, 20) : []) {
    const l = cat.lessons.get(String(sent?.lesson ?? ""));
    const got = l ? await readTicket(c.env, c.me.id, l.play, sent.key, c.ms) : null;
    if (!l || got === null || longOf(l, sent) <= 0) continue;
    const on = cat.courses.get(sent.on ?? "");
    out.set(l.play, { l, got, sent, on: on && (on.items.includes(l) || on.full.includes(l)) ? on : l.course });
  }
  return [...out.values()];
}
/** 這一段多長：伺服器知道的為準；還不知道長度的影片先用前台量到的。 */
const longOf = (l: Lesson, sent: WatchSend): number => exactOf(l) || (num(sent.long, 0, LONGEST) >= 5 ? num(sent.long, 0, LONGEST) : secondsOf(l));
/** 真的量過的長度；只有人填的「幾分鐘」不夠準，不拿來對應完整版和分段（0＝還不知道，先不算）。 */
const exactOf = (l: Lesson): number => Math.max(0, (l.end ?? l.media?.seconds ?? 0) - (l.start ?? 0));

function next(c: Ctx, x: Item, had: Had | undefined, donePct: number): Next {
  const long = longOf(x.l, x.sent);
  const since = Math.max(x.got, had ? Date.parse(had.at) : 0);
  const room = Math.ceil((((c.ms - since) / 1000) * FASTEST + SLACK) / (long / 100)) + 1;
  const cells = addCells(had?.cells ?? "", String(x.sent.cells ?? ""), Math.max(0, room));
  return { ...rated(x.l, had, cells, long, donePct), on: x.on, pos: Math.round(num(x.sent.pos, 0, LONGEST * 3) * 10) / 10, shared: false };
}
/** 看過這幾格＝幾成、幾秒、看完了沒。 */
function rated(l: Lesson, had: Had | undefined, cells: string, long: number, donePct: number): Omit<Next, "on" | "pos" | "shared"> {
  const pct = countCells(cells);
  const whole = pct >= donePct;
  const done = !!had?.done || (l.counts && whole);
  return { l, long, cells, pct, seconds: Math.max(had?.seconds ?? 0, Math.round((pct * long) / 100)), whole, done, fresh: done && !had?.done, more: pct > countCells(had?.cells ?? "") };
}
/** 看完整版，分段跟著算；看分段，完整版跟著算。只多打勾，不會變少；沒有變的不寫。 */
function withTwins(cat: Catalog, sent: readonly Next[], old: ReadonlyMap<string, Had>, donePct: number): Next[] {
  const out = new Map(sent.map((x) => [x.l.play, x]));
  for (const x of sent)
    for (const t of twinsOf(cat, x.l)) {
      const at = out.get(t.l.play);
      const had = old.get(t.l.play);
      const long = at?.long ?? exactOf(t.l);
      const before = at?.cells ?? had?.cells ?? "";
      const cells = addCells(before, shareCells({ start: x.l.start ?? 0, long: x.long, cells: x.cells }, { start: t.l.start ?? 0, long }));
      if (countCells(cells) === countCells(before)) continue;
      out.set(t.l.play, { ...rated(t.l, had, cells, long, donePct), on: at?.on ?? t.on, pos: at?.pos ?? null, shared: at?.shared ?? true });
    }
  return [...out.values()];
}

const packed = (list: readonly Next[]): string => JSON.stringify(list.map((x) => ({ p: x.l.play, l: x.l.id, c: x.on.id, cells: x.cells, pct: x.pct, pos: x.pos, s: x.seconds, d: x.done ? 1 : 0, t: x.shared ? 1 : 0 })));
/** 這次比資料庫裡現在的多幾秒、多看完幾支。從另一種算進來的（t）不加秒數：同一段影片只算一次。 */
const MORE = `SELECT COALESCE(SUM(CASE WHEN json_extract(j.value, '$.t') = 1 THEN 0 ELSE MAX(0, json_extract(j.value, '$.s') - COALESCE(w.seconds, 0)) END), 0) AS s, COALESCE(SUM(json_extract(j.value, '$.d') = 1 AND w.done_at IS NULL), 0) AS n
  FROM json_each(?1) j LEFT JOIN watch w ON w.member_id = ?2 AND w.play_id = json_extract(j.value, '$.p')`;
function daily(c: Ctx, list: readonly Next[], today: string): Stmt[] {
  const [data, me] = [packed(list), c.me.id];
  const streak = "CASE last_day WHEN ?3 THEN streak WHEN ?4 THEN streak + 1 ELSE 1 END";
  return [
    st(c.watch, `INSERT INTO watch_days (day, member_id, unit_id, seconds, lessons) SELECT ?3, ?2, ?4, d.s, d.n FROM (${MORE}) d WHERE true
      ON CONFLICT(day, member_id) DO UPDATE SET seconds = seconds + excluded.seconds, lessons = lessons + excluded.lessons`, data, me, today, c.me.center?.id ?? ""),
    st(c.watch, `INSERT INTO learn_totals (member_id, seconds, lessons, days, streak, best_streak, last_day) SELECT ?2, d.s, d.n, 1, 1, 1, ?3 FROM (${MORE}) d WHERE true
      ON CONFLICT(member_id) DO UPDATE SET seconds = seconds + excluded.seconds, lessons = lessons + excluded.lessons, days = days + (last_day <> ?3),
        streak = ${streak}, best_streak = MAX(best_streak, ${streak}), last_day = ?3`, data, me, today, twDay(c.ms - DAY)),
  ];
}
const watched = (c: Ctx, list: readonly Next[]): Stmt =>
  st(
    c.watch,
    `INSERT INTO watch (member_id, play_id, lesson_id, course_id, cells, pct, pos_sec, seconds, shared, done_at, first_at, last_at)
     SELECT ?2, json_extract(value, '$.p'), json_extract(value, '$.l'), json_extract(value, '$.c'), json_extract(value, '$.cells'), json_extract(value, '$.pct'), json_extract(value, '$.pos'), json_extract(value, '$.s'), json_extract(value, '$.t'),
       CASE WHEN json_extract(value, '$.d') = 1 THEN ?3 END, ?3, ?3 FROM json_each(?1) WHERE true
     ON CONFLICT(member_id, play_id) DO UPDATE SET shared = MIN(shared, excluded.shared), ${["lesson_id", "course_id", "pos_sec", "last_at"].map((k) => `${k} = CASE WHEN excluded.shared = 1 THEN ${k} ELSE excluded.${k} END`).join(", ")},
       cells = CASE WHEN excluded.pct >= pct THEN excluded.cells ELSE cells END, pct = MAX(pct, excluded.pct), seconds = MAX(seconds, excluded.seconds), done_at = COALESCE(done_at, excluded.done_at)`,
    packed(list), c.me.id, c.now,
  );
/** 開始學這門課；之前從「學習中」拿掉的，又看了就再出現。 */
const begun = (c: Ctx, courses: readonly string[]): Stmt =>
  st(
    c.watch,
    `INSERT INTO course_state (member_id, course_id, opened_at, started_at) SELECT ?1, value, ?2, ?2 FROM json_each(?3) WHERE true
     ON CONFLICT(member_id, course_id) DO UPDATE SET started_at = COALESCE(started_at, excluded.started_at), hidden = 0`,
    c.me.id, c.now, JSON.stringify(courses),
  );

/** 剛看完的那一支，是不是整門課的最後一支。 */
async function finished(c: Ctx, cat: Catalog, list: readonly Next[]): Promise<Set<string>> {
  const ids = [...new Set(list.filter((x) => x.fresh).map((x) => x.on.id))];
  const plays = new Map(ids.map((id) => [id, new Set(cat.courses.get(id)!.learn.map((l) => l.play))]));
  if (!ids.length) return new Set();
  const all = JSON.stringify([...new Set([...plays.values()].flatMap((s) => [...s]))]);
  const done = new Set((await rows<{ id: string }>(c.watch, "SELECT w.play_id AS id FROM json_each(?) j CROSS JOIN watch w ON w.member_id = ? AND w.play_id = j.value WHERE w.done_at IS NOT NULL", all, c.me.id)).map((r) => r.id));
  return new Set(ids.filter((id) => plays.get(id)!.size > 0 && [...plays.get(id)!].every((p) => done.has(p))));
}
/** 以前沒有記長度的影片、聲音，第一次有人播的時候補上（清單上才寫得出「90 分鐘」）。 */
async function fillLong(c: Ctx, list: readonly Item[]): Promise<void> {
  for (const { l, sent } of list) {
    const seconds = Math.round((l.start ?? 0) + num(sent.long, 0, LONGEST));
    if (l.media && !l.media.seconds && l.end === null && seconds >= 5) await run(c.db, "UPDATE media SET seconds = ? WHERE id = ? AND seconds = 0", seconds, l.media.id);
  }
}
