/**
 * 設定 › 重複影片（杜杜龍 2026-12-23：「下次遇到重複的，一樣上架，但是後台有一個管理頁面，讓我手動決定，是否要合併，要保留哪一邊，都讓我自己選」）。
 * 找重複在 core/yt-dedupe.ts；這裡是清單與「決定」：保留 A、保留 B（另一筆教材刪除），或兩支都保留（以後不再提醒這一對）。
 * 合併時跟著搬到保留那一筆的：留言、讚、會員清單裡的收藏、觀看進度、附件、短影音分享代碼；保留那一筆沒填的上台者與日期也補上。
 * 移除的那一支記在 video_dups（drop_video＋drop_course），同一門課的清單同步不會再把它匯入回來。
 */
import type { D1Database, D1PreparedStatement, Env } from "../d1.ts";
import type { VideoDup, VideoDupDone, VideoDupPage, VideoDupSide } from "../contract.ts";
import { gjThumbUrl, gjWatchUrl, isGjId } from "../contract/ganjing.ts";
import { fail } from "./base.ts";
import { deleteLessons } from "./lesson-delete.ts";
import { ytPoster } from "./reels.ts";
import { videoIdIn } from "./yt-dedupe.ts";

type Row = { id: string; lesson_a: string; lesson_b: string; why: VideoDup["why"]; status: string; note: string; created_at: string; decided_at: string | null };
type Side = { id: string; title: string; course_id: string; course: string; media_type: string; media_ref: string | null; link: string | null; sharer: string; event_date: string | null; comments: number; likes: number; extras: number };

/** 等決定的有幾對（兩筆教材都還在的才算）；「主動提醒」與清單同一個條件。 */
export const OPEN_DUPS = "FROM video_dups d JOIN lessons a ON a.id = d.lesson_a JOIN lessons b ON b.id = d.lesson_b WHERE d.status = 'open'";

async function sidesOf(db: D1Database, ids: string[]): Promise<Map<string, VideoDupSide>> {
  const { results } = await db
    .prepare(
      `SELECT l.id, l.title, l.course_id, c.title AS course, l.media_type, l.media_ref, l.sharer, l.event_date,
        (SELECT a.link_url FROM lesson_attachments a WHERE a.lesson_id = l.id AND a.kind = 'link' LIMIT 1) AS link,
        (SELECT COUNT(*) FROM course_comments m WHERE m.lesson_id = l.id) AS comments,
        (SELECT COUNT(*) FROM lesson_likes k WHERE k.lesson_id = l.id) + COALESCE((SELECT g.n FROM lesson_guest_likes g WHERE g.lesson_id = l.id), 0) AS likes,
        (SELECT COUNT(*) FROM lesson_extras e WHERE e.lesson_id = l.id) AS extras
       FROM lessons l JOIN courses c ON c.id = l.course_id WHERE l.id IN (SELECT value FROM json_each(?))`,
    )
    .bind(JSON.stringify(ids))
    .all<Side>();
  const videoOf = (r: Side) => (r.media_type === "demo" ? videoIdIn(r.link) : r.media_ref) ?? "";
  const videos = JSON.stringify([...new Set(results.map(videoOf))]);
  const [yt, gj] = await Promise.all([
    db.prepare("SELECT video_id AS id, title, seconds FROM yt_prints WHERE video_id IN (SELECT value FROM json_each(?))").bind(videos).all<{ id: string; title: string; seconds: number }>(),
    db.prepare("SELECT id, title, seconds FROM gj_videos WHERE id IN (SELECT value FROM json_each(?))").bind(videos).all<{ id: string; title: string; seconds: number }>(),
  ]);
  const info = new Map([...yt.results, ...gj.results].map((v) => [v.id, v]));
  return new Map(
    results.map((r): [string, VideoDupSide] => {
      const video = videoOf(r);
      const g = isGjId(video);
      return [
        r.id,
        {
          id: r.id, title: r.title, courseId: r.course_id, courseTitle: r.course, source: g ? "ganjing" : "youtube", video, videoTitle: info.get(video)?.title ?? "", seconds: Math.round(info.get(video)?.seconds ?? 0),
          cover: g ? gjThumbUrl(video) : ytPoster(video), watch: g ? gjWatchUrl(video) : `https://www.youtube.com/watch?v=${video}`, sharer: r.sharer, eventDate: r.event_date, comments: r.comments, likes: r.likes, extras: r.extras,
        },
      ];
    }),
  );
}

export async function listVideoDups(db: D1Database): Promise<VideoDupPage> {
  const [open, done] = await Promise.all([
    db.prepare(`SELECT d.* ${OPEN_DUPS} ORDER BY d.created_at DESC, d.id LIMIT 200`).all<Row>(),
    db.prepare("SELECT * FROM video_dups WHERE status <> 'open' ORDER BY decided_at DESC LIMIT 100").all<Row>(),
  ]);
  const sides = await sidesOf(db, open.results.flatMap((r) => [r.lesson_a, r.lesson_b]));
  return {
    open: open.results.flatMap((r): VideoDup[] => {
      const [a, b] = [sides.get(r.lesson_a), sides.get(r.lesson_b)];
      return a && b ? [{ id: r.id, why: r.why, a, b, at: r.created_at }] : [];
    }),
    done: done.results.map((r): VideoDupDone => ({ id: r.id, status: r.status as VideoDupDone["status"], note: r.note, at: r.decided_at ?? r.created_at })),
  };
}

const sourceName = (s: VideoDupSide) => (s.source === "ganjing" ? "乾淨世界" : "YouTube");

/** 把 drop 這一筆教材的互動紀錄搬到 keep（全部放同一批，要嘛全搬、要嘛都不搬）。 */
function moveStatements(db: D1Database, keep: VideoDupSide, drop: VideoDupSide): D1PreparedStatement[] {
  const q = (sql: string) => db.prepare(sql).bind(keep.id, drop.id);
  const qc = (sql: string) => db.prepare(sql).bind(keep.id, drop.id, keep.courseId);
  return [
    // 置頂留言一筆教材最多一則：保留那一筆已經有置頂，搬過來的就取消置頂
    q("UPDATE course_comments SET pinned_at = NULL, pinned_by = NULL WHERE lesson_id = ?2 AND pinned_at IS NOT NULL AND EXISTS (SELECT 1 FROM course_comments k WHERE k.lesson_id = ?1 AND k.pinned_at IS NOT NULL)"),
    qc("UPDATE course_comments SET lesson_id = ?1, course_id = ?3 WHERE lesson_id = ?2"),
    q("UPDATE OR IGNORE lesson_likes SET lesson_id = ?1 WHERE lesson_id = ?2"),
    q("INSERT INTO lesson_guest_likes (lesson_id, n) SELECT ?1, g.n FROM lesson_guest_likes g WHERE g.lesson_id = ?2 AND g.n > 0 ON CONFLICT(lesson_id) DO UPDATE SET n = n + excluded.n"),
    db.prepare("DELETE FROM lesson_likes WHERE lesson_id = ?").bind(drop.id),
    db.prepare("DELETE FROM lesson_guest_likes WHERE lesson_id = ?").bind(drop.id),
    qc("UPDATE OR IGNORE my_list_items SET ref = ?1, ref2 = ?3 WHERE kind = 'lesson' AND ref = ?2"),
    db.prepare("DELETE FROM my_list_items WHERE kind = 'lesson' AND ref = ?").bind(drop.id),
    qc("INSERT OR IGNORE INTO lesson_progress (member_sub, lesson_id, course_id, completed_at) SELECT p.member_sub, ?1, ?3, p.completed_at FROM lesson_progress p WHERE p.lesson_id = ?2"),
    qc("INSERT INTO lesson_watch (member_sub, lesson_id, course_id, ratio, position_sec, updated_at) SELECT w.member_sub, ?1, ?3, w.ratio, w.position_sec, w.updated_at FROM lesson_watch w WHERE w.lesson_id = ?2 ON CONFLICT(member_sub, lesson_id) DO UPDATE SET ratio = excluded.ratio, position_sec = excluded.position_sec, updated_at = excluded.updated_at WHERE excluded.ratio > lesson_watch.ratio"),
    qc("UPDATE lesson_extras SET lesson_id = ?1, course_id = ?3, position = position + 100 WHERE lesson_id = ?2"),
    q("UPDATE OR IGNORE reel_codes SET lesson_id = ?1 WHERE lesson_id = ?2"),
    // 保留那一筆沒填的，用移除那一筆的補上
    q("UPDATE lessons SET sharer = d.sharer, sharer_title = d.sharer_title, sharer_rank = d.sharer_rank, sharer_role = d.sharer_role, extra_sharers = d.extra_sharers FROM (SELECT * FROM lessons WHERE id = ?2) AS d WHERE lessons.id = ?1 AND lessons.sharer = '' AND d.sharer <> ''"),
    q("UPDATE lessons SET event_date = (SELECT d.event_date FROM lessons d WHERE d.id = ?2) WHERE id = ?1 AND event_date IS NULL"),
  ];
}

/** 決定一對重複影片。keep：a／b＝保留那一邊、刪除另一邊；both＝兩支都保留；undo＝把「兩支都保留」改回等決定。 */
export async function decideVideoDup(env: Env, db: D1Database, by: string, id: string, keep: unknown): Promise<{ ok: true; note: string }> {
  const row = await db.prepare("SELECT * FROM video_dups WHERE id = ?").bind(id).first<Row>();
  if (!row) return fail(404, "not_found", "找不到這一對影片，可能已經處理過了");
  if (keep === "undo") {
    if (row.status !== "both") return fail(409, "decided", "這一對已經合併，不能復原");
    await db.prepare("UPDATE video_dups SET status = 'open', note = '', decided_at = NULL, decided_by = '' WHERE id = ?").bind(id).run();
    return { ok: true, note: "" };
  }
  if (keep !== "a" && keep !== "b" && keep !== "both") return fail(400, "bad_request", "請選擇要保留哪一邊");
  if (row.status !== "open") return fail(409, "decided", "這一對已經決定過了");
  const sides = await sidesOf(db, [row.lesson_a, row.lesson_b]);
  const [a, b] = [sides.get(row.lesson_a), sides.get(row.lesson_b)];
  if (!a || !b) return fail(409, "gone", "其中一支教材已經被刪除，不用再決定了");
  const now = new Date().toISOString();
  if (keep === "both") {
    const note = `「${a.courseTitle}」${a.title}（${sourceName(a)}）和「${b.courseTitle}」${b.title}（${sourceName(b)}）兩支都保留`;
    await db.prepare("UPDATE video_dups SET status = 'both', note = ?, decided_at = ?, decided_by = ? WHERE id = ? AND status = 'open'").bind(note, now, by, id).run();
    return { ok: true, note };
  }
  const [k, d] = keep === "a" ? [a, b] : [b, a];
  const note = `保留「${k.courseTitle}」${k.title}（${sourceName(k)}），移除「${d.courseTitle}」${d.title}（${sourceName(d)}）`;
  // 先佔位（連按兩次、兩個人同時按都只會做一次），再搬資料、刪教材
  const got = await db.prepare("UPDATE video_dups SET status = 'merged', keep_id = ?, drop_video = ?, drop_course = ?, note = ?, decided_at = ?, decided_by = ? WHERE id = ? AND status = 'open' RETURNING id").bind(k.id, d.video, d.courseId, note, now, by, id).first();
  if (!got) return fail(409, "decided", "這一對已經決定過了");
  try {
    await db.batch(moveStatements(db, k, d));
    await deleteLessons(env, db, [d.id], d.courseId, by);
  } catch (e) {
    await db.prepare("UPDATE video_dups SET status = 'open', keep_id = '', drop_video = '', drop_course = '', note = '', decided_at = NULL, decided_by = '' WHERE id = ?").bind(id).run();
    throw e;
  }
  await db.prepare("DELETE FROM video_dups WHERE status = 'open' AND (lesson_a = ?1 OR lesson_b = ?1)").bind(d.id).run();
  return { ok: true, note };
}
