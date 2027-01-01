/** 後台「YouTube 聲音」：服務現在能不能用、最近試的結果、存了多少聲音檔、測試一支。 */
import { type SpeechRow, type YtBoard, sayError, videoLink } from "../../shared.ts";
import type { Ctx } from "../../kernel/ctx.ts";
import { row, rows, run } from "../../kernel/db.ts";
import { fail } from "../../kernel/http.ts";
import { type Job, type JobOut, enqueue } from "../../kernel/jobs.ts";
import { uploadedBy } from "../files/upload.ts";
import { rowsBySrc } from "./admin.ts";
import { lessonsBySrc } from "./src.ts";
import { queueSpeech } from "./work.ts";
import { holding, pullBoard } from "./pulls.ts";
import { keepUploaded, testWay } from "./youtube.ts";

type Log = { id: number; video: string; way: string; ok: number; note: string; ms: number; bytes: number; at: string };
export async function ytBoard(c: Ctx): Promise<YtBoard> {
  const [{ pull, bad, ways }, tries, kept, small, cat] = await Promise.all([
    // 剛開始拿、還沒有結果的不列（上面寫著正在拿哪一支）；過了一刻鐘還沒有結果＝拿到一半斷掉了，照列。
    pullBoard(c), rows<Log>(c.db, "SELECT id, video, way, ok, note, ms, bytes, at FROM yt_audio_log WHERE ms > 0 OR at < ? ORDER BY id DESC LIMIT 40", new Date(c.ms - 16 * 60_000).toISOString()),
    row<{ n: number; bytes: number }>(c.db, "SELECT COUNT(*) AS n, COALESCE(SUM(bytes), 0) AS bytes FROM yt_audio"),
    row<{ n: number; bytes: number }>(c.db, "SELECT COUNT(*) AS n, COALESCE(SUM(bytes), 0) AS bytes FROM yt_small"), c.catalog(),
  ]);
  const by = lessonsBySrc(cat);
  const [n, bytes] = [kept?.n ?? 0, kept?.bytes ?? 0];
  return {
    pull, bad, ways,
    tries: tries.map((r) => ({ id: String(r.id), video: r.video, title: by.get(`yt:${r.video}`)?.[0]?.title ?? "", way: r.way, ok: r.ok === 1, note: sayError(r.note), seconds: Math.round(r.ms / 1000), bytes: r.bytes, at: r.at })),
    kept: { n, bytes, allBytes: n ? Math.round(bytes + (bytes / n) * (pull.all - pull.have)) : 0, small: small?.n ?? 0, smallBytes: small?.bytes ?? 0 },
  };
}
/** 拿一支影片真的試一次（在背景做，長影片要好幾分鐘）：結果出現在「最近試的」。 */
export async function ytTest(c: Ctx): Promise<{ ok: true }> {
  const b = await c.body<{ url?: unknown }>();
  const v = videoLink(String(b.url ?? "").trim());
  if (v?.type !== "youtube") return fail(400, "url", "請貼一支 YouTube 影片的網址");
  await enqueue(c, { kind: "speech.yttest", key: "speech.yttest", payload: { video: v.ref } });
  return { ok: true };
}
export async function runTest(j: Job, p: { video: string }): Promise<JobOut> {
  const r = await holding(j, p.video, () => testWay(j, "rapid", p.video, Date.now() + j.left() - 20_000));
  return { note: r?.note ?? "背景正在拿這一支，等它拿完再試" };
}
/** 拿不到聲音的影片：總部自己選原始影片，只上傳聲音，接著馬上轉。 */
export async function giveSound(c: Ctx): Promise<{ row: SpeechRow }> {
  const { src, hash } = await c.body<{ src?: unknown; hash?: unknown }>();
  if (typeof src !== "string" || !src.startsWith("yt:") || typeof hash !== "string") return fail(400, "bad", "沒有收到是哪一支影片");
  const key = (await uploadedBy(c, c.me.id, [hash])).get(hash)?.key;
  if (!key) return fail(400, "file", "找不到剛剛上傳的聲音，請再選一次影片");
  try {
    await keepUploaded(c, src.slice(3), key);
  } catch (e) {
    return fail(400, "sound", e instanceof Error ? e.message : "這個檔案讀不出聲音");
  }
  // 以前沒做成的次數不算：這次有聲音了。
  await run(c.db, "UPDATE transcripts SET state = 'stopped' WHERE src = ? AND state = 'failed'", src);
  await queueSpeech(c, [src], { lane: "batch", by: c.me.id, first: true });
  return { row: (await rowsBySrc(c, [src]))[0]! };
}
