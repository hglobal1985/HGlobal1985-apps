import { isBigStatic, serveBigStatic } from "./big-static.ts";
import { isBuildFile, serveOldStatic } from "./old-static.ts";
import { backfillCourseUrls, backfillMatUrls } from "./core/course-admin.ts";
import { syncAutoShorts } from "./core/short-rules.ts";
import { revokeLegacyDriveLink } from "./material-files.ts";
import { pruneAuditLog, pruneNotifications } from "./audit-retention.ts";
import { ensureBrandCards } from "./brand-cards.ts";
import { migrateFilePhotos } from "./block-photos.ts";
import { runAiBatch } from "./ai-batch.ts";
import { runRecompress } from "./recompress.ts";
import { backfillYoutube } from "./youtube.ts";
import { refreshGj } from "./core/ganjing.ts";
import { processFirstSyncs, processImportJobs } from "./imports.ts";
import { processWeeklySyncs } from "./drive-sync.ts";
import { indexSearchVectors } from "./semantic-search.ts";
import { handleApi } from "./api.ts";
import { movedCodeTarget } from "./central.ts";
import type { Env } from "./d1.ts";
import { FRAME_CRON } from "./contract/media-misc.ts";
import { lockerShareCard } from "./core/locker-code.ts";
import { defaultShareMeta, resolveShareMeta, withShareMeta } from "./og.ts";
import { guidePage, wantsGuide } from "./open-guide.ts";
import { serveStatic, type StaticFiles } from "./site.ts";
import { notifyTick, NOTIFY_CRON } from "./notify-tick.ts";
import { setSharedKv } from "./ui-config.ts";
import { currentPreview, handlePreview, previewCookieOn } from "./preview.ts";
import { UPGRADING_MSG } from "./contract.ts";
import { runLaunchBackup } from "./weekly-backup.ts";

/**
 * learn.hglobal1985.com：/api/v2/* 為 API，其餘為 Expo Web 靜態檔（SPA）。
 * /privacy* 由獨立 Worker learn-legal 透過路由處理。
 */
export function createWorker(staticFiles: StaticFiles) {
  return {
    async fetch(req: Request, env: Env, exec?: { waitUntil(p: Promise<unknown>): void }): Promise<Response> {
      setSharedKv(env.SHARED); // 兩個 App 共用的設定（上傳壓縮；ui-config.ts）
      const url = new URL(req.url);
      if (url.pathname === "/api/v2" || url.pathname.startsWith("/api/v2/")) {
        // 預覽版換版的空檔（杜杜龍 2026-12-13 陳禎芬職稱遺失）：預覽版剛部署、分流規則還沒指到新版本的幾秒內，
        // 預覽模式的請求會掉到正式版；正式版看不懂預覽版新加的欄位，存檔會漏掉資料。這時寫入一律擋下、請他稍後再試。
        if (req.method !== "GET" && req.method !== "HEAD" && env.PREVIEW !== "1" && previewCookieOn(req) && (await currentPreview(env))) {
          return new Response(JSON.stringify({ error: { code: "preview_switching", message: UPGRADING_MSG } }), { status: 503, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" } });
        }
        return handleApi(req, env, exec);
      }
      if (url.pathname.startsWith("/api/")) return new Response("Not found", { status: 404 });
      // 預覽版入口／出口與自動跟上最新預覽版（preview.ts，杜杜龍 2026-12-13）。
      const pv = await handlePreview(req, env, url).catch(() => null);
      if (pv) return pv;
      // 網址結尾多了「/」（例如 /TW9475831/）：轉到沒有斜線的同一頁，不要顯示 Not found（杜杜龍 2026-12-12）。
      if (req.method === "GET" && url.pathname.length > 1 && url.pathname.endsWith("/")) return new Response(null, { status: 308, headers: { location: `${url.pathname.replace(/\/+$/, "") || "/"}${url.search}` } });
      // 會員改過國碼或會員編號：舊的公開網址代碼（/TW1234567、/TW1234567/line）永久轉到新代碼（串接指令 2026-12-09.5，檢查清單 57）。
      const old = req.method === "GET" ? /^\/([A-Za-z]{2}\d{3,20})(\/line(?:\/[^?]*)?)?\/?$/i.exec(url.pathname) : null; // /LINE＝Line儲存櫃（夫妻的 -1／-2 網址不轉）
      if (old) {
        const to = await movedCodeTarget(env.CENTRAL_SERVICE_SECRET, old[1]!).catch(() => null);
        if (to) return new Response(null, { status: 308, headers: { location: `/${to}${old[2] ?? ""}${url.search}`, "cache-control": "no-store" } });
      }
      // 加入主畫面用的 manifest 帶一次性登入通行證（串接指令 2026-12-15.4，檢查清單 83；前台 features/login/install-manifest.tsx）：
      // /manifest.webmanifest?t=通行證 → start_url 改成 /?t=通行證，主畫面 App 第一次打開時兌換成登入。通行證不寫日誌、不快取。
      const tcode = url.pathname === "/manifest.webmanifest" ? url.searchParams.get("t") : null;
      if (tcode && /^[\w.-]{8,200}$/.test(tcode)) {
        const base = serveStatic(new Request(new URL("/manifest.webmanifest", url.origin), req), staticFiles);
        const m = (await base.json().catch(() => null)) as Record<string, unknown> | null;
        if (m) return new Response(JSON.stringify({ ...m, start_url: `/?t=${encodeURIComponent(tcode)}` }), { headers: { "content-type": "application/manifest+json; charset=utf-8", "cache-control": "no-store" } });
      }
      if (url.pathname === "/office/cover") return import("./core/doc-cover.ts").then((m) => m.coverPage()); // 雲端瀏覽器畫第一頁封面用（core/doc-cover.ts）
      if (isBigStatic(url.pathname)) return serveBigStatic(req, env, url.pathname);
      let res = serveStatic(req, staticFiles);
      // 這一版沒有的程式檔：可能是手機裡還開著更新前的畫面，從保留的前幾版裡找（old-static.ts，杜杜龍 2026-12-23）。
      if (res.status === 404 && isBuildFile(url.pathname)) res = (await serveOldStatic(req, env, url.pathname).catch(() => null)) ?? res;
      // 分享預覽（LINE 等不會執行 JavaScript）：所有會被分享的網址形狀（短網址、課程專屬網址、中心／分類／系列／課程／章節）都由 resolveShareMeta 統一帶入標題與圖；找不到（首頁、草稿課程…）就用 defaultShareMeta：「寰宇行動大學 🎓」＋隨機學習金句（杜杜龍 2026-12-08 全站統一）。
      if (req.method === "GET" && res.status === 200 && (res.headers.get("content-type") ?? "").includes("text/html")) {
        const found = await resolveShareMeta(env.DB, url, env).catch(() => null);
        const base = found ?? (await defaultShareMeta(env.DB, url).catch(() => null));
        // Line儲存櫃網址（/TW9475831/LINE）：標題＝會員暱稱、縮圖＝會員大頭照（杜杜龍 2026-12-12）。
        const lockerCard = await lockerShareCard(env, env.DB, url.pathname, url.origin).catch(() => null);
        const meta = base && lockerCard ? { ...base, title: lockerCard.title, ...(lockerCard.description ? { description: lockerCard.description } : {}), ...(lockerCard.image ? { image: lockerCard.image } : {}) } : base;
        if (meta) {
          const headers = new Headers(res.headers);
          headers.delete("content-length");
          if (found || lockerCard) headers.set("cache-control", "no-cache"); // 預設卡維持原本的快取標頭
          res = new Response(withShareMeta(await res.text(), meta), { status: 200, headers });
        }
        // LINE 等 App 的內建瀏覽器：只送「花園大門」引導頁，不送整個 App（杜杜龍 2026-12-23，open-guide.ts）。分享預覽的標題與圖片照樣保留。
        if (wantsGuide(req, url)) {
          const page = guidePage(await res.clone().text(), staticFiles);
          if (page) {
            const headers = new Headers(res.headers);
            headers.delete("content-length");
            headers.set("cache-control", "no-store");
            res = new Response(page, { status: 200, headers });
          }
        }
      }
      res.headers.set("x-content-type-options", "nosniff");
      res.headers.set("referrer-policy", "strict-origin-when-cross-origin");
      res.headers.set("x-frame-options", "DENY");
      return res;
    },
    /** 背景工作（佇列 learn-jobs，一次一件、最長可以跑 15 分鐘）：目前只有「YouTube 自動取得聲音 → 轉逐字稿」。 */
    async queue(batch: { messages: { body: unknown; ack(): void }[] }, env: Env): Promise<void> {
      setSharedKv(env.SHARED);
      for (const m of batch.messages) {
        m.ack(); // 不自動重來：失敗的原因會留在進度列，由上傳者自己再按一次
        const b = (m.body ?? {}) as { type?: string; itemId?: string; by?: string; id?: number; after?: string | number; upto?: string | number; run?: string; n?: number };
        // 秘書群發（杜杜龍 2026-12-18）：一次送 10 分鐘，沒送完就再排一次接著送。
        // 群發（杜杜龍 2026-12-22 新架構）：chat-bc＝預約的時間到了，讓它生效並開始推播；chat-bc-push＝推播其中一頁（最多 100 位）。
        if (b.type === "chat-bc" && b.id && env.CHAT) await Promise.all([import("./core/chat-broadcast.ts"), import("./core/chat-broadcast-env.ts")]).then(([x, e]) => x.goLive(e.bcDeps(env), b.id!)).catch((e) => console.error("chat broadcast job", e instanceof Error ? e.message : "error"));
        if (b.type === "chat-bc-push" && b.id && env.CHAT) await Promise.all([import("./core/chat-broadcast.ts"), import("./core/chat-broadcast-env.ts")]).then(([x, e]) => x.pushPage(e.bcDeps(env), { type: "chat-bc-push", id: b.id!, after: String(b.after ?? ""), upto: String(b.upto ?? "") })).catch((e) => console.error("chat broadcast push", e instanceof Error ? e.message : "error"));
        // 收回群發：從一頁會員聊天室裡刪掉（杜杜龍 2026-12-22：收回要馬上從每個人的聊天室消失）
        if (b.type === "chat-bc-erase" && b.id && env.CHAT) await Promise.all([import("./core/chat-broadcast.ts"), import("./core/chat-broadcast-env.ts")]).then(([x, e]) => x.erasePage(e.bcDeps(env), { type: "chat-bc-erase", id: b.id!, after: Number(b.after) || 0, upto: Number(b.upto) || 0, run: b.run ?? "", n: b.n ?? 0 })).catch((e) => console.error("chat broadcast erase", e instanceof Error ? e.message : "error"));
        if (b.type === "media-tr") await import("./core/media-tr.ts").then((x) => x.runMediaTr(env, env.DB, 660_000)).catch((e) => console.error("media tr job", e instanceof Error ? e.message : "error")); // 教材逐字稿批次（杜杜龍 2026-12-17）
        if (b.type === "tr-review") await Promise.all([import("./core/tr-review.ts"), import("./core/media-tr.ts")]).then(([x, m]) => x.runReview(env, env.DB, () => m.loadMediaTr(env.DB), 600_000)).catch((e) => console.error("tr review job", e instanceof Error ? e.message : "error")); // 課程逐字稿 Claude 二次校稿（杜杜龍 2026-12-22）
        if (b.type === "doc-cover") await import("./core/doc-cover.ts").then((x) => x.renderDocCovers(env, { limit: 30, budgetMs: 600_000 })).catch((e) => console.error("doc cover job", e instanceof Error ? e.message : "error")); // 檔案下載：上傳後背景做第一頁封面（杜杜龍 2026-12-19）
        // 課程編輯上傳的教材／附件：上傳完馬上收進「檔案下載」（杜杜龍 2026-12-19「我在課程頁傳了一堆影片附件，檔案下載頁面竟然都沒有出現」）
        if (b.type === "file-scan") await import("./core/files-scan.ts").then((x) => x.runScan(env, env.DB, { sub: "system", name: "系統" }, { budgetMs: 600_000 }).then(() => import("./core/files.ts")).then((f) => f.syncCourseFileAud(env.DB))).catch((e) => console.error("file scan job", e instanceof Error ? e.message : "error"));
        // 文件每一頁的文字與插圖讀字（杜杜龍 2026-12-19，core/doc-text.ts）
        if (b.type === "doc-text") await import("./core/doc-text.ts").then(async (x) => (await x.readDocPages(env, { limit: 6, budgetMs: 600_000 }), await x.readDocImages(env, { limit: 40, budgetMs: 200_000 }))).catch((e) => console.error("doc text job", e instanceof Error ? e.message : "error"));
        if (b.type === "link-type") await import("./core/link-type.ts").then((x) => x.classifyLinks(env, { limit: 20, budgetMs: 300_000 })).catch((e) => console.error("link type job", e instanceof Error ? e.message : "error")); // 檔案下載連結：先看內容再分類（杜杜龍 2026-12-19）
        if (b.type === "sph" && b.itemId) await import("./core/locker-grab.ts").then((x) => x.runGrab(env, env.DB, b.itemId!)).catch((e) => console.error("sph job", e instanceof Error ? e.message : "error")); // 雲頻道的視頻號連結：下載成影片（杜杜龍 2026-12-22）
        if (b.type === "locker-tr") await import("./core/locker-transcribe.ts").then((x) => x.runTranscriptJob(env, env.DB, 600_000)).catch((e) => console.error("locker tr job", e instanceof Error ? e.message : "error")); // 雲頻道 AI 逐字稿：一次連續轉 10 分鐘、同時 3 個，沒轉完自己再排（杜杜龍 2026-12-20）
        if (b.type === "yt-audio" && b.itemId && b.by) await import("./core/locker-transcribe.ts").then((x) => x.runFetchJob(env, env.DB, b.itemId!, b.by!, 600_000)).catch((e) => console.error("yt audio job", e instanceof Error ? e.message : "error"));
      }
    },
    /** 排程（每 10 分鐘）：開課前一天提醒（台灣時間 20:00 後）、補推還沒推播的通知。 */
    async scheduled(event: unknown, env: Env, exec?: { waitUntil(p: Promise<unknown>): void }): Promise<void> {
      setSharedKv(env.SHARED);
      // 通知專用的每分鐘排程（杜杜龍 2026-12-23）：和下面那一長串整理工作完全分開。以前推播排在最後面，前面有一件做太久，通知就晚到或沒送。
      if ((event as { cron?: string } | null)?.cron === NOTIFY_CRON) {
        const tick = notifyTick(env);
        if (exec) exec.waitUntil(tick);
        else await tick;
        return;
      }
      const job = (async () => {
        await revokeLegacyDriveLink(env.DB).catch((e) => console.error("legacy drive cleanup", e instanceof Error ? e.message : "error")); // 舊的「杜杜龍雲端硬碟上傳」授權：撤銷並刪除（杜杜龍 2026-11-18 取消該功能）
        await backfillCourseUrls(env.DB).catch((e) => console.error("course urls", e instanceof Error ? e.message : "error")); // 舊羅馬拼音網址轉數字、補流水號（杜杜龍 2026-12-07）
        await backfillMatUrls(env.DB).catch((e) => console.error("mat urls", e instanceof Error ? e.message : "error")); // 清單卡自動補「卡片名稱縮寫」（杜杜龍 2026-12-07）
        await import("./core/sharers.ts").then((m) => m.fillLessonRanksOnce(env)).catch((e) => console.error("lesson ranks once", e instanceof Error ? e.message : "error")); // 舊教材沒填獎銜的：一次寫入分享者現在的獎銜當起點（杜杜龍 2026-12-11，做過就不再做）
        await import("./core/base.ts").then((m) => m.refreshProfileNames(env)).catch((e) => console.error("profile names", e instanceof Error ? e.message : "error")); // 本站記的會員名稱＝會員中心的本名，每天核對一次（杜杜龍 2026-12-12 全站只用本名）
        await import("./core/member-hglobal.ts").then((m) => m.dailyHglobal(env)).catch((e) => console.error("hglobal daily", e instanceof Error ? e.message : "error")); // 是不是寰宇：每天凌晨台北 03:00 整批重查全部會員（串接指令 2026-12-16.1，每批 100 人）
        await import("./core/member-merge.ts").then((m) => m.catchUpMerges(env)).catch((e) => console.error("member merges", e instanceof Error ? e.message : "error")); // 帳號合併：每小時向中央補抓漏接的，並把最近 3 天的再搬一次（串接指令 2026-12-20.1）
        await import("./core/owner-watch.ts").then((m) => m.hourlyWatch(env)).catch((e) => console.error("owner watch", e instanceof Error ? e.message : "error")); // 主動提醒：重複影片、額度、異常，每小時檢查一次（杜杜龍 2026-12-23）
        if (env.CHAT) await Promise.all([import("./core/chat-broadcast.ts"), import("./core/chat-broadcast-env.ts")]).then(([m, e]) => m.tickBroadcasts(e.bcDeps(env))).catch((e) => console.error("chat broadcast tick", e instanceof Error ? e.message : "error")); // 秘書群發：佇列沒接著送的，排程補送一段（杜杜龍 2026-12-18）
        if (env.CHAT) await Promise.all([import("./core/chat-uplinks.ts"), import("./central-lookups.ts")]).then(([m, c]) => m.sweepUplines(env.CHAT!, env.DB, (subs) => c.lookupUplines(env.CENTRAL_SERVICE_SECRET, subs))).catch((e) => console.error("chat uplines sweep", e instanceof Error ? e.message : "error")); // 上手名字 → 聊天上線／下線（杜杜龍 2026-12-18）
        await import("./line.ts").then(async (m) => (await m.processLineInbox(env, env.DB, { budgetSec: 120 }), await m.holdLineInbox(env, env.DB, 60), await m.cleanLineInbox(env.DB, env))).catch((e) => console.error("line inbox", e instanceof Error ? e.message : "error")); // Line儲存櫃：LINE 傳來還沒存好的檔案（背景沒存完、LINE 還在轉檔）由排程補存；收件匣保留 30 天（杜杜龍 2026-12-11）
        await import("./routes/channel.ts").then((m) => m.notifyChannels(env.DB)).catch((e) => console.error("channel notify", e instanceof Error ? e.message : "error")); // 頻道訂閱：作者有新內容時站內通知訂閱者（杜杜龍 2026-12-17）
        await import("./core/files.ts").then(async (m) => (await m.notifyBrands(env.DB), await m.purgeExpiredTrash(env, env.DB), await import("./core/file-stats.ts").then(async (x) => (await x.trimStatDays(env.DB))))).catch((e) => console.error("files tick", e instanceof Error ? e.message : "error")); // 檔案總管：品牌訂閱通知、回收桶過期清除（杜杜龍 2026-12-19）
        await import("./line-actions.ts").then((m) => m.cleanLineActions(env, env.DB)).catch((e) => console.error("line actions", e instanceof Error ? e.message : "error")); // LINE「收回」期限過了：清掉被換掉的舊課表圖（杜杜龍 2026-12-16）
        await import("./line-menu.ts").then((m) => m.ensureRichMenu(env, env.DB, async (path) => { const r = serveStatic(new Request(`https://learn.hglobal1985.com${path}`), staticFiles); return r.ok && (r.headers.get("content-type") ?? "").startsWith("image/") ? r.arrayBuffer() : null; })).catch((e) => console.error("line menu", e instanceof Error ? e.message : "error")); // LINE 聊天室下方選單（杜杜龍 2026-12-16，免費）：版本換了才重新設定
        await import("./core/locker.ts").then((m) => m.backfillLockerThumbs(env)).catch((e) => console.error("locker thumbs", e instanceof Error ? e.message : "error")); // Line儲存櫃舊照片補做小縮圖（杜杜龍 2026-12-15 儲存櫃讀取太慢；補完就沒有工作）
        await import("./core/mp4-duration.ts").then((m) => m.backfillLockerDurations(env)).catch((e) => console.error("locker duration", e instanceof Error ? e.message : "error")); // 儲存櫃舊影片、音檔補上長度（杜杜龍 2026-12-16；補完就沒有工作）
        await import("./core/locker-migrate.ts").then((m) => m.migrateLockerBlobs(env, env.DB, { limit: 20, budgetMs: 60_000 })).catch((e) => console.error("locker migrate", e instanceof Error ? e.message : "error")); // 雲頻道舊檔搬進底層檔案庫（杜杜龍 2026-12-20 檔案儲存統一；搬完就沒有工作）
        // 封面、EDM、相簿、課表：同內容只存一份（每天台灣凌晨 4 點那一輪整理一次）＋圖片回收桶滿 30 天的真的刪（杜杜龍 2026-12-20 檔案儲存統一）
        await import("./core/image-store.ts").then(async (m) => (await m.purgeImageTrash(env, env.DB), new Date().getUTCHours() === 20 && new Date().getUTCMinutes() < 10 ? await m.dedupeImages(env, env.DB, { budgetMs: 120_000 }) : null)).catch((e) => console.error("image store", e instanceof Error ? e.message : "error"));
        await import("./core/locker-grab.ts").then((m) => m.tickGrab(env)).catch((e) => console.error("sph tick", e instanceof Error ? e.message : "error")); // 視頻號連結下載成影片：漏接的重新叫一次（杜杜龍 2026-12-22）
        await import("./core/link-preview.ts").then(async (m) => (await m.backfillLinkPreviews(env), await m.backfillLinkShots(env))).catch((e) => console.error("link preview", e instanceof Error ? e.message : "error")); // 儲存櫃連結補抓預覽圖與站內播放資訊（杜杜龍 2026-12-18）
        await import("./core/locker-transcribe.ts").then((m) => (m.kickTranscriptJob(env, env.DB).catch(() => false), m.processTranscripts(env, env.DB, { budgetMs: 20_000, slow: true }))).catch((e) => console.error("locker transcribe", e instanceof Error ? e.message : "error")); // Line儲存櫃 AI 逐字稿：接著轉排隊中的（杜杜龍 2026-12-16）
        await import("./core/media-tr.ts").then((m) => m.tickMediaTr(env, env.DB)).catch((e) => console.error("media tr tick", e instanceof Error ? e.message : "error")); // 教材逐字稿批次：隔天把額度用完的叫回來、沒人在做就再叫一次（杜杜龍 2026-12-17）
        await import("./core/reel-stats.ts").then((m) => m.rollReels(env.DB)).catch((e) => console.error("reel roll", e instanceof Error ? e.message : "error")); // 短影音成效：把新的滑動紀錄加進每天的統計（杜杜龍 2026-12-22）
        await import("./core/reel-keywords.ts").then((m) => m.runKeywords(env, env.DB, 60_000)).then((r) => r.stop && console.warn("reel keywords", r.stop)).catch((e) => console.error("reel keywords", e instanceof Error ? e.message : "error")); // 短影音關鍵字：先用標題、逐字稿好了再重抓（杜杜龍 2026-12-22；做完就沒有工作）
        await import("./core/locker-transcribe.ts").then((m) => m.backfillSummaries(env, env.DB)).catch((e) => console.error("locker summary", e instanceof Error ? e.message : "error")); // 已完成的逐字稿補寫 200 字摘要（杜杜龍 2026-12-17）
        await processImportJobs(env).catch((e) => console.error("import jobs", e instanceof Error ? e.message : "error"));
        await processFirstSyncs(env).catch((e) => console.error("first syncs", e instanceof Error ? e.message : "error"));
        await import("./schedule-reminders.ts").then((m) => m.scheduleReminders(env)).catch((e) => console.error("schedule reminders", e instanceof Error ? e.message : "error")); // 課表上傳提醒（杜杜龍 2026-12-08）
        await processWeeklySyncs(env).catch((e) => console.error("weekly syncs", e instanceof Error ? e.message : "error")); // 每週自動同步 YouTube 清單與雲端資料夾（杜杜龍 2026-11-26）
        await ensureBrandCards(env).catch((e) => console.error("brand cards", e instanceof Error ? e.message : "error"));
        await migrateFilePhotos(env).catch((e) => console.error("block photos", e instanceof Error ? e.message : "error")); // 區塊裡以教材檔案上傳的圖片 → 相簿（杜杜龍 2026-11-24）
        await runRecompress(env, env.DB).catch((e) => console.error("recompress", e instanceof Error ? e.message : "error")); // 舊照片重新壓縮（杜杜龍 2026-11-25，設定頁按「開始」才會跑）
        await import("./schedule-convert.ts").then((m) => m.convertSchedules(env)).catch((e) => console.error("schedule convert", e instanceof Error ? e.message : "error")); // 舊的 JPEG／PNG 課表自動轉成相簿存檔格式（杜杜龍 2026-12-09）
        await import("./ai-models.ts").then((m) => m.probeClaudeDaily(env, env.DB)).catch((e) => console.error("claude probe", e instanceof Error ? e.message : "error")); // Claude 額度用完被自動切回 Cloudflare 的：每天試一次，恢復就自動切回 Claude（杜杜龍 2026-12-16）
        await runAiBatch(env, env.DB).catch((e) => console.error("ai batch", e instanceof Error ? e.message : "error")); // AI 辨識批次排程：EDM 文字、相簿照片 OCR、場景（杜杜龍 2026-11-25）
        await refreshGj(env.DB).catch((e) => console.error("ganjing refresh", e instanceof Error ? e.message : "error"));
        await backfillYoutube(env).catch((e) => console.error("youtube backfill", e instanceof Error ? e.message : "error"));
        await syncAutoShorts(env.DB).catch((e) => console.error("auto shorts", e instanceof Error ? e.message : "error")); // 新匯入／補到片長的影片自動判斷短片（杜杜龍 2026-12-07，手動改過的不動）
        await indexSearchVectors(env).catch((e) => console.error("search vectors", e instanceof Error ? e.message : "error"));
        await pruneAuditLog(env.DB).catch((e) => console.error("audit prune", e instanceof Error ? e.message : "error")); // 稽核紀錄保存 3 個月；付費相關與留言永久保留（杜杜龍 2026-11-27）
        await runLaunchBackup(env, new Date()).catch((e) => console.error("weekly backup", e instanceof Error ? e.message : "error")); // 每週備份永久資料到 R2（生態系統功能 4，杜杜龍 2026-11-27；中央設定的星期、台北 03:00）
        await pruneNotifications(env.DB).catch((e) => console.error("notice prune", e instanceof Error ? e.message : "error")); // 站內通知保存 90 天、「新的待辦」推播列 7 天（杜杜龍 2026-12-06 通知重新規劃）
        await import("./core/link-type.ts").then((m) => m.classifyLinks(env, { limit: 8, budgetMs: 60_000 })).catch((e) => console.error("link type", e instanceof Error ? e.message : "error")); // 檔案下載連結：社群網址看是不是影片、Canva 用雲端瀏覽器看類型（杜杜龍 2026-12-19）
        await import("./core/files-scan.ts").then((m) => m.runScan(env, env.DB, { sub: "system", name: "系統" }, { budgetMs: 60_000 }).then(() => import("./core/files.ts")).then((f) => f.syncCourseFileAud(env.DB))).catch((e) => console.error("file scan", e instanceof Error ? e.message : "error")); // 課程上傳的教材／附件自動收進檔案下載（佇列沒做到的補上，杜杜龍 2026-12-19）
        await import("./core/doc-text.ts").then(async (m) => (await m.readDocPages(env, { limit: 2, budgetMs: 120_000 }), await m.readDocImages(env, { limit: 8, budgetMs: 60_000 }))).catch((e) => console.error("doc text", e instanceof Error ? e.message : "error")); // 文件每一頁的文字＋插圖讀字（杜杜龍 2026-12-19）
        await import("./core/doc-cover.ts").then((m) => m.renderDocCovers(env, { limit: 6, budgetMs: 90_000 })).catch((e) => console.error("doc cover", e instanceof Error ? e.message : "error")); // 檔案下載：PowerPoint／Word／PDF 第一頁封面（佇列沒做到的、舊檔，每次最多 6 份；杜杜龍 2026-12-19）
        await import("./lesson-frames.ts").then((m) => m.refreshFrames(env, { limit: FRAME_CRON.perRun, retry: true, budgetMs: FRAME_CRON.budgetMin * 60 * 1000, stopOnFail: true })).catch((e) => console.error("lesson frames", e instanceof Error ? e.message : "error")); // 影片固定縮圖：每支 YouTube／Mux 影片抓你指定的那一格，沒指定就抓「開始時間＋20 秒」（杜杜龍 2026-12-10 三個順位）；最慢的工作放最後、最多 6 分鐘，不拖到其他工作
        await import("./core/cover-pick.ts").then((m) => m.runCoverAi(env)).catch((e) => console.error("cover ai", e instanceof Error ? e.message : "error")); // AI 挑封面：每支影片抽格、AI 評分、留 5 張候選、第 1 名當封面（杜杜龍 2026-12-21；設定 › AI 挑封面 調每輪幾支、每天上限、最多花幾分鐘）
      })();
      if (exec) exec.waitUntil(job);
      else await job;
    },
  };
}

