/**
 * 佇列 learn-jobs 的背景工作入口（杜杜龍 2026-12-24 從 worker.ts 搬出來，接上「用量保全」）。
 *
 * 每一種工作開始前先問保全（core/guard.ts）：已暫停就不做，而且**不可以**把訊息退回佇列——
 * 佇列一收到就簽收、不自動重來（max_retries＝0），退回去訊息會直接消失。
 * 所以【規則】：要做的事一定先記在資料庫，佇列只是「叫醒」；恢復後由每 10 分鐘的排程（worker.ts 的 heavy）照資料庫重新叫起來。
 * 新增一種佇列工作：加在 HEAVY_JOBS，並在 back 寫清楚排程哪一件會補叫；群發聊天等不可以停的放在 worker.ts，不放這裡。
 */
import { guardPaused, inJob } from "./core/guard.ts";
import type { Env } from "./d1.ts";

export type JobBody = { type?: string; itemId?: string; by?: string; id?: number; after?: string | number; upto?: string | number; run?: string; n?: number };
type Heavy = {
  /** 日誌用的名字。 */
  name: string;
  run: (env: Env, b: JobBody) => Promise<unknown>;
  /** 恢復後由排程的哪一件補叫（資料庫裡的哪些資料還在等）。 */
  back: string;
  /** 被暫停擋下來時要收拾的（例如放掉「正在跑」的記號）。 */
  held?: (env: Env) => Promise<unknown>;
};

export const HEAVY_JOBS: Record<string, Heavy> = {
  // 教材逐字稿批次（杜杜龍 2026-12-17）
  "media-tr": { name: "media tr job", back: "media tr tick：media_tr 還是 queued／preparing／working", run: (env) => import("./core/media-tr.ts").then((x) => x.runMediaTr(env, env.DB, 660_000)) },
  // 課程逐字稿 Claude 二次校稿（杜杜龍 2026-12-22）
  "tr-review": { name: "tr review job", back: "media tr tick 裡的 tickReview：還有段落沒有 reviewed_at", run: (env) => Promise.all([import("./core/tr-review.ts"), import("./core/media-tr.ts")]).then(([x, m]) => x.runReview(env, env.DB, () => m.loadMediaTr(env.DB), 600_000)) },
  // 檔案下載：上傳後背景做第一頁封面（杜杜龍 2026-12-19）
  "doc-cover": { name: "doc cover job", back: "doc cover：file_blobs.cover_srv 還是 0 或 -1", run: (env) => import("./core/doc-cover.ts").then((x) => x.renderDocCovers(env, { limit: 30, budgetMs: 600_000 })) },
  // 課程編輯上傳的教材／附件：上傳完馬上收進「檔案下載」（杜杜龍 2026-12-19「我在課程頁傳了一堆影片附件，檔案下載頁面竟然都沒有出現」）
  "file-scan": { name: "file scan job", back: "file scan：file_scan 還沒有那一筆", run: (env) => import("./core/files-scan.ts").then((x) => x.runScan(env, env.DB, { sub: "system", name: "系統" }, { budgetMs: 600_000 })).then(() => import("./core/files.ts")).then((f) => f.syncCourseFileAud(env.DB)) },
  // 文件每一頁的文字與插圖讀字（杜杜龍 2026-12-19，core/doc-text.ts）
  "doc-text": { name: "doc text job", back: "doc text：locker_items.dtext 還是 0 或 -1、ocr_cache.status 還是空的", run: (env) => import("./core/doc-text.ts").then(async (x) => (await x.readDocPages(env, { limit: 6, budgetMs: 600_000 }), await x.readDocImages(env, { limit: 40, budgetMs: 200_000 }))) },
  // 檔案下載連結：先看內容再分類（杜杜龍 2026-12-19）
  "link-type": { name: "link type job", back: "link type：locker_items.link_chk 還是 0 或 -1", run: (env) => import("./core/link-type.ts").then((x) => x.classifyLinks(env, { limit: 20, budgetMs: 300_000 })) },
  // 雲頻道 AI 逐字稿：一次連續轉 10 分鐘、同時 3 個，沒轉完自己再排（杜杜龍 2026-12-20）
  "locker-tr": {
    name: "locker tr job", back: "locker transcribe：locker_transcripts 還是 queued／working",
    run: (env) => import("./core/locker-transcribe.ts").then((x) => x.runTranscriptJob(env, env.DB, 600_000)),
    held: (env) => import("./core/locker-transcribe.ts").then((x) => x.freeTranscriptJob(env.DB)),
  },
  // YouTube 自動取得聲音 → 轉逐字稿（杜杜龍 2026-12-17）：只送一次，所以排隊那一列（yt_audio_progress.job＝wait）由排程補叫
  "yt-audio": { name: "yt audio job", back: "yt audio wait：yt_audio_progress.job 還是 wait", run: async (env, b) => b.itemId && b.by && (await import("./core/locker-transcribe.ts").then((x) => x.runFetchJob(env, env.DB, b.itemId!, b.by!, 600_000))) },
};

/** 做一件佇列工作。回傳 held＝暫停中，這次沒有做，留在資料庫等恢復。 */
export async function runHeavyJob(env: Env, b: JobBody): Promise<"done" | "held" | "unknown"> {
  const job = Object.hasOwn(HEAVY_JOBS, b.type ?? "") ? HEAVY_JOBS[b.type!]! : null;
  if (!job) return "unknown";
  if (await guardPaused(env)) {
    console.log("usage guard", `已暫停，${job.name} 留著等恢復`);
    await job.held?.(env).catch(() => undefined);
    return "held";
  }
  await inJob(env, () => job.run(env, b)).catch((e) => console.error(job.name, e instanceof Error ? e.message : "error"));
  return "done";
}
