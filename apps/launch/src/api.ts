/**
 * 行動大學 API 進入點（杜杜龍 2026-11-27 拆檔）：共用核心在 api-core.ts、各功能網址在 routes/*.ts，這裡只組合總路由表與處理請求。
 * 多個 AI 同時開發時各改各的功能檔，比較不會撞在同一個檔案。新增網址：加進對應的 routes 檔；新功能可以新增一個 routes 檔再加進下面的清單。
 */
export * from "./api-core.ts";
import type { Handler } from "./api-core.ts";
import { flushPushes } from "./push.ts";
import { UPGRADING_MSG } from "./contract.ts";
import { runInRequest, takeCentralTimings } from "./central.ts";
import { KeysUnavailable } from "../../../packages/server-shared/src/central-verify.ts";
import { requestNeed, type Need } from "./core/request-need.ts";
import type { Env } from "./d1.ts";
import { type Ctx, HttpError, fail, json, loadSession, permGate, platformOf, touchCourse } from "./api-core.ts";
import { systemRoutes } from "./routes/system.ts";
import { myRoutes } from "./routes/my.ts";
import { notifyRoutes } from "./routes/notify.ts";
import { coursesRoutes } from "./routes/courses.ts";
import { commentRoutes } from "./routes/comments.ts";
import { ordersRoutes } from "./routes/orders.ts";
import { assistRoutes } from "./routes/assist.ts";
import { centersRoutes } from "./routes/centers.ts";
import { mediaRoutes } from "./routes/media.ts";
import { recipesRoutes } from "./routes/recipes.ts";
import { sharersRoutes } from "./routes/sharers.ts";
import { peopleBookRoutes } from "./routes/people-book.ts";
import { syncRoutes } from "./routes/sync.ts";
import { adminCoursesRoutes } from "./routes/admin-courses.ts";
import { adminRoutes } from "./routes/admin.ts";
import { permRoutes } from "./routes/perm.ts";
import { lockerRoutes } from "./routes/locker.ts";
import { mediaTrRoutes } from "./routes/media-tr.ts";
import { ownerWatchRoutes } from "./routes/owner-watch.ts";
import { aiQuotaRoutes } from "./routes/ai-quota.ts";
import { glossaryRoutes } from "./routes/glossary.ts";
import { trEditRoutes } from "./routes/tr-edits.ts";
import { chatRoutes } from "./routes/chat.ts";
import { lockerCommentRoutes } from "./routes/locker-comments.ts";
import { lockerBatchRoutes } from "./routes/locker-batch.ts";
import { channelRoutes } from "./routes/channel.ts";
import { filesRoutes } from "./routes/files.ts";
import { storageRoutes } from "./routes/storage.ts";
import { viewAsRoutes } from "./routes/view-as.ts";
import { featureFlagRoutes } from "./routes/feature-flags.ts";
import { lineBindRoutes } from "./routes/line-binds.ts";
import { sourceLabRoutes } from "./routes/source-lab.ts";
import { parkingListRoutes } from "./routes/parking-lists.ts";
import { spaceRoutes } from "./routes/space.ts";
import { reelRecRoutes } from "./routes/reel-rec.ts";
import { reelSayRoutes } from "./routes/reel-say.ts";
import { reelsRoutes } from "./routes/reels.ts";
import { VIEW_AS_HEADER, VIEW_AS_READONLY, viewAsSession } from "./core/view-as.ts";

// 總路由表：依序比對，第一個符合的處理（各功能檔之間的網址不會重疊）。
const routes: [string, RegExp, Handler][] = [...systemRoutes, ...notifyRoutes, ...myRoutes, ...coursesRoutes, ...commentRoutes, ...ordersRoutes, ...assistRoutes, ...centersRoutes, ...mediaRoutes, ...recipesRoutes, ...sharersRoutes, ...peopleBookRoutes, ...syncRoutes, ...adminCoursesRoutes, ...adminRoutes, ...permRoutes, ...trEditRoutes, ...chatRoutes, ...lockerRoutes, ...lockerBatchRoutes, ...lockerCommentRoutes, ...channelRoutes, ...filesRoutes, ...storageRoutes, ...viewAsRoutes, ...featureFlagRoutes, ...lineBindRoutes, ...parkingListRoutes, ...sourceLabRoutes, ...ownerWatchRoutes, ...aiQuotaRoutes, ...mediaTrRoutes, ...glossaryRoutes, ...spaceRoutes, ...reelsRoutes, ...reelRecRoutes, ...reelSayRoutes];


const LOCAL_ORIGIN = /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/;

/** 處理 /api/v2/*；其他路徑交給靜態網站。 */

type Exec = { waitUntil(p: Promise<unknown>): void };
/** 整個請求包在 runInRequest 裡：背景工作一律交給「這個請求自己的」waitUntil，不同人的請求不會互相影響（串接指令 2026-12-23.1）。 */
export const handleApi = (req: Request, env: Env, exec?: Exec): Promise<Response> => runInRequest(exec ? (p) => exec.waitUntil(p) : null, () => handleRequest(req, env, exec));

/** 會員中心暫時沒有回答、這件事又一定要確認身分：請他稍後再試（App 會照這個秒數自動再送一次）。 */
const identityBusy = () => {
  const r = json({ error: { code: "identity_busy", message: UPGRADING_MSG } }, 503);
  r.headers.set("retry-after", "2");
  return r;
};

async function handleRequest(req: Request, env: Env, exec?: Exec): Promise<Response> {
  const url = new URL(req.url);
  const origin = req.headers.get("origin");
  const cors: Record<string, string> =
    origin && LOCAL_ORIGIN.test(origin)
      ? {
          "access-control-allow-origin": origin,
          "access-control-allow-headers": "authorization, content-type, x-client-platform",
          "access-control-allow-methods": "GET, POST, PUT, PATCH, DELETE, OPTIONS",
          vary: "origin",
        }
      : {};
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
  // 儲存櫃檔案網址也接受 HEAD（微軟線上檢視器讀檔前會先用 HEAD 問一次，以前回 405 它就顯示「File not found」；杜杜龍 2026-12-17）：
  // 當成只要第一個位元組的 GET 處理，回同樣的標頭、不回內容。
  if (req.method === "HEAD" && url.pathname === "/api/v2/locker/raw") {
    const h = new Headers(req.headers);
    h.set("range", "bytes=0-0");
    const r = await handleApi(new Request(req.url, { method: "GET", headers: h }), env, exec);
    const out = new Headers(r.headers);
    const total = /\/(\d+)$/.exec(out.get("content-range") ?? "")?.[1];
    if (total) out.set("content-length", total);
    out.delete("content-range");
    void r.body?.cancel();
    return new Response(null, { status: r.status === 206 ? 200 : r.status, headers: out });
  }
  const path = url.pathname.replace(/^\/api\/v2/, "") || "/";
  const started = Date.now();
  let res: Response;
  let who: Ctx["session"] = null; // 處理到一半才發現會員中心沒有回答（例如問獎銜資格時）也會記在上面（unsure）
  try {
    const route = routes.find(([m, re]) => m === req.method && re.test(path));
    if (!route) {
      if (routes.some(([, re]) => re.test(path))) fail(405, "method_not_allowed", "不支援這個操作");
      fail(404, "not_found", "找不到這個 API");
    }
    const [, re, handler] = route!;
    const need = requestNeed(req.method, path);
    const ctx = await context(req, env, url, need);
    who = ctx.session;
    // 寫入、管理動作與管理資料：會員中心這次沒有回答就先不做，不可以拿記得的職務放行，也不可以回「沒有權限」（串接指令 2026-12-23.1）。
    if (who?.unsure && (need === "act" || need === "manage")) throw new HttpError(503, "identity_busy", UPGRADING_MSG);
    if (exec) ctx.defer = (p) => exec.waitUntil(p);
    // 功能權限模組（core/perm.ts）：設定功能頁的網址先過權限關卡（沒有任何設定、或是超級管理員＝什麼都不做）。
    await permGate(ctx, req.method, path);
    const out = await handler(ctx, [...re.exec(path)!].slice(1));
    if (ctx.touched && ctx.session && !ctx.session.viewAs) await touchCourse(env.DB, ctx.touched, ctx.session).run().catch(() => undefined);
    res = out instanceof Response ? out : json(out);
  } catch (e) {
    // 會員中心沒有回答時的「沒有權限」「找不到」都不可以當真（杜杜龍 2026-12-23：是管理員卻跳出「需要課程管理權限」）：改回「請稍後再試」，App 收到會自動再送一次。
    // 會員中心的公鑰抓不到（KeysUnavailable）也一樣：不知道是誰，不是沒登入。
    if (e instanceof KeysUnavailable || (e instanceof HttpError && (e.code === "identity_busy" || (who?.unsure && (e.status === 403 || e.status === 404))))) res = identityBusy();
    else if (e instanceof HttpError) res = json({ error: { code: e.code, message: e.message } }, e.status);
    else {
      // 錯誤訊息要寫成文字放第一行（2026-12-14 健康檢查：資料庫錯誤只記到呼叫堆疊、看不到原因，例如教材排序失敗查不出是哪個限制）。
      const why = e instanceof Error ? `${e.name}: ${e.message}${e.cause ? ` (cause: ${String((e.cause as Error)?.message ?? e.cause)})` : ""}` : String(e);
      console.error(`api error ${req.method} ${path} ${why}`, e);
      res = json({ error: { code: "internal", message: UPGRADING_MSG } }, 500);
    }
  }
  // 會員中心有一項沒有回答、這次的內容可能比他應有的少（例如少了管理按鈕）：請 App 隔 2 秒自動再問一次。
  if (who?.partial && req.method === "GET" && res.status < 400) res.headers.set("x-identity-unsure", "2");
  for (const [k, v] of Object.entries(cors)) res.headers.set(k, v);
  // 伺服器處理時間（含向會員中心查詢），方便在瀏覽器開發者工具的 Network → Timing 看哪一步慢。
  const centralTiming = takeCentralTimings(/^Bearer (\S+)$/.exec(req.headers.get("authorization") ?? "")?.[1]);
  res.headers.set("server-timing", `app;dur=${Date.now() - started}${centralTiming ? `, ${centralTiming}` : ""}`);
  // 有寫入動作時，馬上把新產生的站內通知推播到手機（背景處理，失敗不影響回應；沒推到的由每分鐘的排程補）。Email 一律由每分鐘的排程寄（notify-tick.ts）：先等 10 分鐘，看過就不寄。
  // 純統計／已讀回報的 POST（使用統計、瀏覽次數、標已讀、前台錯誤回報）不會產生通知，不必每次多查幾趟資料庫（杜杜龍 2026-12-08 健康檢查：3 天約 3000 次）。
  const mayNotify = req.method !== "GET" && res.status < 400 && !NO_NOTICE_WRITE.test(path);
  if (mayNotify && env.VAPID_PRIVATE_JWK) {
    const job = flushPushes(env).catch((e) => console.error("flush pushes", e instanceof Error ? e.message : "error"));
    if (exec) exec.waitUntil(job);
    else await job;
  }
  return res;
}

/** 只記錄統計或已讀、不會產生新通知的寫入網址（寫入後不必補推播）。新增「會發通知」的功能不要放進來。 */
const NO_NOTICE_WRITE = /^\/(usage(\/owner)?|me\/device|course-views|series-views|center-views|client-errors|notifications\/([^/]+\/read|read-many|read-all)|my-lists\/view\/.*|cover-media\/[^/]+\/view|invite\/visit|chat\/.*|push\/.*|mail\/.*)$/;

/** 不需要登入身分的公開路徑：不必為它們向會員中心查詢（金句、設定每次都會打）。 */
// 杜杜龍 2026-12-04 健康檢查：下列公開資料（畫面設定、獎銜、品牌、分類、系列與中心封面、搜尋設定…）完全不看登入身分，
// 以前每次都先向會員中心確認身分（冷啟動時要多等 0.1～1 秒）；現在直接查資料。新增這類公開 GET 時，確認處理函式沒用到 ctx.session 再加進來。
const NO_SESSION = /^\/api\/v2\/(quotes\/random|config|version|client-errors|central\/webhook|internal\/(?:notices|people)|media\/(pub|img|file|audio|dl)|ui-config|ranks|series-settings|series-art|brands|categories|search-settings|search-synonyms|short-links(?:\/[A-Za-z0-9-]+){0,2}|center-art|mail\/(?:unsub|go)|push\/(?:key|renew))(\?|$)/;

async function context(req: Request, env: Env, url: URL, need: Need): Promise<Ctx> {
  const me = req.method === "GET" && url.pathname === "/api/v2/me";
  const light = /^\/api\/v2\/me\/(central-profile|vocab)$/.test(url.pathname);
  const session = NO_SESSION.test(url.pathname) ? null : await loadSession(env, req, { need, light, warmAmway: me, fresh: me && url.searchParams.get("fresh") === "1" });
  // 檢視身份（core/view-as.ts）：超級管理員帶 x-view-as 時，換成那位會員的身份；只能讀。挑會員的名單網址（/view-as/…）用本人身份。
  const target = req.headers.get(VIEW_AS_HEADER);
  // 例外（杜杜龍 2026-12-15）：檢視身份時點名字「幫他改基本資料」（/assist/member/被檢視者）用超級管理員本人身份讀寫，權限仍由會員中心判斷。
  const selfEdit = !!target && url.pathname === `/api/v2/assist/member/${encodeURIComponent(target)}`;
  if (target && session && !url.pathname.startsWith("/api/v2/view-as/") && !selfEdit) {
    if (req.method !== "GET") fail(403, "view_as_readonly", VIEW_AS_READONLY);
    return { env, db: env.DB, req, url, platform: platformOf(req), session: await viewAsSession(env, session, target) };
  }
  return { env, db: env.DB, req, url, platform: platformOf(req), session };
}
