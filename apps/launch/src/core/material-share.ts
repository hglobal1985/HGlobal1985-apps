/**
 * 「同一筆教材」的共用留言與讚（杜杜龍 2026-12-23，規則見 docs/rules/comments.md「以教材為單位」）。
 *
 * 計算單位＝每一筆教材，不是短影音的片段：同一筆教材不論短影音擷取哪一段，都是同一份留言、同一個讚數。
 * 同一支影片、同一段起訖秒數放在好幾個地方（例如同時放在「美護髮」和「雅姿」）＝同一筆；起訖秒數不同＝各自獨立。
 * 判斷靠 lessons.share_key（資料庫自己算的欄位，0332）：share_key 相同就是同一筆，改影片或秒數會自動跟著變。
 */
import type { D1Database } from "../d1.ts";
import { type Ctx, fail } from "./base.ts";
import { guestLikeStat } from "./reel-stats.ts";

/**
 * 一門課頁面上看得到的教材（?1＝課程編號）：自己的，加上「連結區塊」從別的清單帶進來的（範圍和 course-admin.ts 的 LINKED_ITEMS_SQL 相同）。
 * own＝1 是這門課自己的。
 */
export const COURSE_MATERIALS = `SELECT share_key, id, title, start_seconds, end_seconds, sharer, extra_sharers, 1 AS own FROM lessons WHERE course_id = ?1 AND kind <> 'section'
  UNION ALL
  SELECT x.share_key, x.id, x.title, x.start_seconds, x.end_seconds, x.sharer, x.extra_sharers, 0 AS own
  FROM lessons k JOIN lessons s ON s.id = k.link_block_id AND s.kind = 'section'
  JOIN lessons x ON x.course_id = s.course_id AND x.kind <> 'section' AND x.is_full = 0 AND x.position > s.position
    AND x.position < COALESCE((SELECT MIN(n.position) FROM lessons n WHERE n.course_id = s.course_id AND n.kind = 'section' AND n.position > s.position), 1000000000)
  WHERE k.course_id = ?1 AND k.link_block_id IS NOT NULL`;

/** ?2、?3…：接在 ?1 後面的一串參數。 */
const marksFrom = (n: number, from: number) => Array.from({ length: n }, (_, i) => `?${i + from}`).join(",");

// ---------- 讚 ----------
export type LikeStat = { n: number; mine: boolean };

/** scope＝要算哪些教材（子查詢，欄位要有 id、share_key；?1＝看的人）。一次算完，不是一筆一筆查。 */
async function likeStats(db: D1Database, me: string, scope: string, args: string[]): Promise<Map<string, LikeStat>> {
  const { results } = await db
    .prepare(
      `WITH a AS (${scope}), z AS (SELECT DISTINCT l.share_key AS k, l.id FROM a JOIN lessons l ON l.share_key = a.share_key),
       t AS (SELECT k, SUM(n) AS n, MAX(mine) AS mine FROM (
         SELECT z.k, COUNT(DISTINCT x.member_sub) AS n, MAX(x.member_sub = ?1) AS mine FROM z JOIN lesson_likes x ON x.lesson_id = z.id GROUP BY z.k
         UNION ALL SELECT z.k, SUM(g.n), 0 FROM z JOIN lesson_guest_likes g ON g.lesson_id = z.id GROUP BY z.k) GROUP BY k)
       SELECT DISTINCT a.id, t.n, t.mine FROM a JOIN t ON t.k = a.share_key WHERE t.n > 0`,
    )
    .bind(me, ...args)
    .all<{ id: string; n: number; mine: number }>();
  return new Map(results.map((r) => [r.id, { n: r.n, mine: r.mine === 1 }]));
}
/** 指定的幾支教材的讚數（會員＋訪客）與「我按過沒」。 */
export const likesOf = (db: D1Database, me: string, ids: string[]): Promise<Map<string, LikeStat>> =>
  ids.length ? likeStats(db, me, `SELECT id, share_key FROM lessons WHERE id IN (${marksFrom(ids.length, 2)})`, ids) : Promise.resolve(new Map());
/** 一門課（含連結區塊帶進來的）每一筆教材的讚數；沒有讚的不在裡面。 */
export const courseLikes = (db: D1Database, me: string, courseId: string): Promise<Map<string, LikeStat>> =>
  likeStats(db, me, `SELECT id, share_key FROM (${COURSE_MATERIALS.replaceAll("?1", "?2")})`, [courseId]);
/** 全站每一筆教材的讚數（短影音推薦排序用）。 */
export async function allLikes(db: D1Database): Promise<Map<string, number>> {
  const { results } = await db
    .prepare(
      `SELECT z.id, t.n FROM (SELECT l.share_key AS k, SUM(x.n) AS n FROM (SELECT lesson_id, COUNT(*) AS n FROM lesson_likes GROUP BY lesson_id UNION ALL SELECT lesson_id, n FROM lesson_guest_likes WHERE n > 0) x
         JOIN lessons l ON l.id = x.lesson_id GROUP BY l.share_key) t JOIN lessons z ON z.share_key = t.k`,
    )
    .all<{ id: string; n: number }>();
  return new Map(results.map((r) => [r.id, r.n]));
}

export type LikeResult = { id: string; on: boolean; likes: number; /** 同一筆教材的所有編號（同一支影片放在好幾個地方）：畫面上每一處一起更新。 */ ids: string[] };
/**
 * 按讚／收回（課程頁、短影音共用）。on 不給＝切換（只有會員可以；訪客一定要給）。
 * 會員在同一筆教材最多一個讚（在哪裡按都一樣，在哪裡都收得回）；訪客只累計人數、不記是誰，「我按過了」記在他自己的瀏覽器。
 * reel＝在短影音按的：另外記進短影音成效；課程頁按的不算進短影音成效。
 */
export async function setLike(ctx: Ctx, id: string, on: boolean | null, reel: boolean): Promise<LikeResult> {
  const db = ctx.db;
  const me = ctx.session?.sub ?? "";
  const { results: same } = await db
    .prepare(
      `SELECT z.id, EXISTS (SELECT 1 FROM lesson_likes k WHERE k.lesson_id = z.id AND k.member_sub = ?2) AS mine, COALESCE((SELECT g.n FROM lesson_guest_likes g WHERE g.lesson_id = z.id), 0) AS guests
       FROM lessons a JOIN courses c ON c.id = a.course_id JOIN lessons z ON z.share_key = a.share_key
       WHERE a.id = ?1 AND a.kind <> 'section' AND (c.status <> 'draft' OR ?3 = 'admin') ORDER BY z.id <> ?1, z.id`,
    )
    .bind(id, me, ctx.session?.role ?? "guest")
    .all<{ id: string; mine: number; guests: number }>();
  if (!same.length) return fail(404, "not_found", "找不到這個教材，可能已經下架或刪除");
  const ids = same.map((x) => x.id);
  const had = same.some((x) => x.mine === 1);
  const want = on ?? (me ? !had : fail(400, "bad_request", "缺少 on"));
  const stmts = [];
  if (!me) {
    const at = want ? id : same.find((x) => x.guests > 0)?.id; // 收回：扣在真的有讚的那一筆，數字不會變成負的
    if (want) stmts.push(db.prepare("INSERT INTO lesson_guest_likes (lesson_id, n) VALUES (?1, 1) ON CONFLICT(lesson_id) DO UPDATE SET n = n + 1").bind(id));
    else if (at) stmts.push(db.prepare("UPDATE lesson_guest_likes SET n = MAX(0, n - 1) WHERE lesson_id = ?1").bind(at));
    if (reel) stmts.push(guestLikeStat(db, id, want));
  } else if (want !== had) {
    stmts.push(want ? db.prepare("INSERT OR IGNORE INTO lesson_likes (lesson_id, member_sub) VALUES (?, ?)").bind(id, me) : db.prepare("DELETE FROM lesson_likes WHERE member_sub = ? AND lesson_id IN (SELECT value FROM json_each(?))").bind(me, JSON.stringify(ids)));
    if (reel) stmts.push(db.prepare("INSERT INTO reel_events (sub, lesson_id, kind) VALUES (?, ?, ?)").bind(me, id, want ? "like" : "unlike"));
  }
  if (stmts.length) await db.batch(stmts);
  return { id, on: want, likes: (await likesOf(db, me, [id])).get(id)?.n ?? 0, ids };
}

// ---------- 留言數 ----------
/** 指定的幾支教材各有幾則留言（同一筆教材共用；短影音右側的數字）。 */
export async function commentCounts(db: D1Database, ids: string[]): Promise<Map<string, number>> {
  if (!ids.length) return new Map();
  const { results } = await db
    .prepare(`SELECT a.id, COUNT(*) AS n FROM lessons a JOIN lessons z ON z.share_key = a.share_key JOIN course_comments c ON c.lesson_id = z.id AND c.status = 'visible' WHERE a.id IN (${marksFrom(ids.length, 1)}) GROUP BY a.id`)
    .bind(...ids)
    .all<{ id: string; n: number }>();
  return new Map(results.map((r) => [r.id, r.n]));
}
