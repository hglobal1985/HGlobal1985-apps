import type { D1Database, Env } from "../d1.ts";
import type { TrAudioFile, TrAudioStats } from "../contract/transcribe.ts";
import { YT_KEEP_PREFIX } from "./locker-transcribe.ts";

/**
 * 逐字稿音檔容量統計（杜杜龍 2026-12-17，後台「逐字稿音檔容量」頁）。只讀不改。
 * - 永久保存：從 YouTube 取得的聲音檔（yt_audio_files，雲端路徑 yt-audio/，永遠不刪）。
 * - 暫存：儲存櫃上傳的聲音段（locker_transcript_audio）與批次下載的暫存（雲端路徑 tr-media/），轉完就刪，正常接近 0。
 * - 直接上傳的音檔教材、儲存櫃影片本身不算在這裡（那是教材／檔案本身，在「儲存空間管理」看）。
 */
async function listPrefix(bucket: NonNullable<Env["MEDIA"]>, prefix: string): Promise<{ count: number; bytes: number; truncated: boolean }> {
  let count = 0;
  let bytes = 0;
  let cursor: string | undefined;
  for (let page = 0; page < 10; page++) {
    const r = await bucket.list({ prefix, cursor, limit: 1000 });
    for (const o of r.objects) {
      count++;
      bytes += o.size;
    }
    if (!r.truncated) return { count, bytes, truncated: false };
    cursor = r.cursor;
  }
  return { count, bytes, truncated: true };
}

export async function trAudioStats(env: Env, db: D1Database): Promise<TrAudioStats> {
  const [files, parts, kept, batch] = await Promise.all([
    db
      .prepare(
        `SELECT f.video_id, f.bytes, f.seconds, f.created_at, f.used_at,
           COALESCE((SELECT parts_total FROM media_tr m WHERE m.src = 'youtube:' || f.video_id), 0) AS minutes,
           COALESCE((SELECT l.title || char(9) || c.title FROM lessons l JOIN courses c ON c.id = l.course_id WHERE l.media_type = 'youtube' AND l.media_ref = f.video_id LIMIT 1), '') AS lesson,
           COALESCE((SELECT i.name FROM locker_items i WHERE i.kind = 'link' AND instr(i.url, f.video_id) > 0 LIMIT 1), '') AS locker
         FROM yt_audio_files f ORDER BY f.bytes DESC LIMIT 500`,
      )
      .all<{ video_id: string; bytes: number; seconds: number; created_at: string; used_at: string; minutes: number; lesson: string; locker: string }>(),
    db.prepare("SELECT COUNT(*) AS n, COALESCE(SUM(bytes), 0) AS b FROM locker_transcript_audio").first<{ n: number; b: number }>(),
    env.MEDIA ? listPrefix(env.MEDIA, YT_KEEP_PREFIX).catch(() => null) : null,
    env.MEDIA ? listPrefix(env.MEDIA, "tr-media/").catch(() => null) : null,
  ]);
  const list: TrAudioFile[] = files.results.map((r) => {
    const [title = "", course = ""] = r.lesson.split("\t");
    return { videoId: r.video_id, bytes: r.bytes, seconds: r.seconds || r.minutes * 60, createdAt: r.created_at, usedAt: r.used_at, title: title || r.locker, where: title ? course : r.locker ? "Line儲存櫃" : "" };
  });
  const months = new Map<string, { count: number; bytes: number }>();
  for (const f of list) {
    const m = f.createdAt.slice(0, 7) || "不明";
    const x = months.get(m) ?? { count: 0, bytes: 0 };
    x.count++;
    x.bytes += f.bytes;
    months.set(m, x);
  }
  const jobs = await db
    .prepare(
      `SELECT t.item_id, t.status, t.parts_total, t.note, t.tries, t.updated_at, COALESCE(i.name, '') AS name, COALESCE((SELECT k.owner_name FROM lockers k WHERE k.owner_sub = t.owner_sub), '') AS owner,
         (SELECT COUNT(*) FROM locker_transcript_parts p WHERE p.item_id = t.item_id) AS done
       FROM locker_transcripts t LEFT JOIN locker_items i ON i.id = t.item_id
       WHERE t.enabled = 1 ORDER BY CASE WHEN t.status = 'done' THEN 1 ELSE 0 END, t.updated_at DESC LIMIT 300`,
    )
    .all<{ item_id: string; status: string; parts_total: number; note: string; tries: number; updated_at: string; name: string; owner: string; done: number }>()
    .catch(() => ({ results: [] }));
  // 儲存櫃逐字稿總計（杜杜龍 2026-12-17「查看 LINE 儲存櫃的逐字稿統計和清單」）：清單列出全部（最多 300 筆，沒完成的排前面）。
  const sum = { done: 0, running: 0, failed: 0, minutes: 0 };
  for (const r of jobs.results) {
    if (r.status === "done") sum.done++;
    else if (r.status === "failed" || r.status === "paused") sum.failed++;
    else sum.running++;
    sum.minutes += r.done;
  }
  return {
    jobSum: sum,
    jobs: jobs.results.map((r) => ({ itemId: r.item_id, name: r.name, owner: r.owner, status: r.status, done: r.done, total: r.parts_total, note: r.note, tries: r.tries, updatedAt: r.updated_at })),
    kept: { count: list.length, bytes: list.reduce((a, f) => a + f.bytes, 0), seconds: list.reduce((a, f) => a + f.seconds, 0), files: list, byMonth: [...months].map(([month, v]) => ({ month, ...v })).sort((a, b) => a.month.localeCompare(b.month)) },
    temp: { partCount: parts?.n ?? 0, partBytes: parts?.b ?? 0, batchCount: batch?.count ?? 0, batchBytes: batch?.bytes ?? 0 },
    r2: kept ? { keptCount: kept.count, keptBytes: kept.bytes, truncated: kept.truncated } : null,
    price: { freeGb: 10, usdPerGb: 0.015 },
  };
}
