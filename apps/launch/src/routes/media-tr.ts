/** 行動大學 API 路由：教材逐字稿批次（杜杜龍 2026-12-17，後台「逐字稿批次」頁；規則見 docs/rules/media-transcribe.md）。只有杜杜龍（超級管理員）。 */
import type { Handler } from "../api-core.ts";
import { fail, readJson, requireSuperAdmin } from "../core/base.ts";
import { reviewInfo, reviewStep, setReviewView } from "../core/tr-review.ts";
import { bumpMediaTr, bumpScopeMediaTr, deleteMediaTr, enqueueMediaTr, lessonTranscript, loadMediaTr, mediaTrCourses, mediaTrCourseSources, mediaTrList, MEDIA_TR_LIST_GROUPS, type MediaTrListGroup, mediaTrOverview, mediaTrText, resumeMediaTr, saveMediaTr, stopMediaTr, kickMediaTr, type MediaTrScope } from "../core/media-tr.ts";

const SCOPES = ["course", "series", "center", "all", "src"];
function scopeOf(b: { scope?: unknown; id?: unknown }): MediaTrScope {
  const scope = typeof b.scope === "string" && SCOPES.includes(b.scope) ? (b.scope as MediaTrScope["scope"]) : fail(400, "bad_request", "沒有指定對象");
  const id = typeof b.id === "string" ? b.id.trim() : "";
  if (scope !== "all" && !id) fail(400, "bad_request", "沒有指定對象");
  return { scope, id };
}

export const mediaTrRoutes: [string, RegExp, Handler][] = [
  // 總覽：設定、全站進度、正在做的、失敗的、今天與本月用量（live＝頁面每 15 秒的更新，不重算全站總計）
  ["GET", /^\/admin\/media-tr$/, async (ctx) => (requireSuperAdmin(ctx), mediaTrOverview(ctx.env, ctx.db, new URL(ctx.req.url).searchParams.get("live") === "1"))],
  // 每個教材的進度查詢（分類：已完成／進行中／還沒做／異常／沒有字幕時間軸；可搜尋課程、章節名稱）
  [
    "GET",
    /^\/admin\/media-tr\/list$/,
    async (ctx) => {
      requireSuperAdmin(ctx);
      const p = new URL(ctx.req.url).searchParams;
      const g = p.get("group") ?? "all";
      return mediaTrList(ctx.db, { group: (MEDIA_TR_LIST_GROUPS as readonly string[]).includes(g) ? (g as MediaTrListGroup) : "all", q: (p.get("q") ?? "").slice(0, 80), offset: Number(p.get("offset")) || 0 });
    },
  ],
  // 全部課程的統計（頁面依系列、中心加總）
  ["GET", /^\/admin\/media-tr\/courses$/, async (ctx) => (requireSuperAdmin(ctx), { courses: await mediaTrCourses(ctx.db) })],
  // 一堂課程底下每個聲音來源的狀況
  ["GET", /^\/admin\/media-tr\/courses\/([\w-]+)$/, async (ctx, [id]) => (requireSuperAdmin(ctx), { sources: await mediaTrCourseSources(ctx.db, id!) })],
  // 開始做（redo＝已完成的也清掉重做）
  [
    "POST",
    /^\/admin\/media-tr\/start$/,
    async (ctx) => {
      const s = requireSuperAdmin(ctx);
      const b = await readJson<{ scope?: unknown; id?: unknown; redo?: unknown; prio?: unknown }>(ctx.req);
      const r = await enqueueMediaTr(ctx.env, ctx.db, scopeOf(b), s.sub, { redo: b.redo === true });
      // prio＝整組優先轉（排在最前面）
      if (b.prio === true) (await bumpScopeMediaTr(ctx.db, scopeOf(b)), await kickMediaTr(ctx.env));
      return r;
    },
  ],
  // 停止還沒做完的
  ["POST", /^\/admin\/media-tr\/stop$/, async (ctx) => (requireSuperAdmin(ctx), { stopped: await stopMediaTr(ctx.db, scopeOf(await readJson(ctx.req))) })],
  // 優先做這一個
  [
    "POST",
    /^\/admin\/media-tr\/bump$/,
    async (ctx) => {
      requireSuperAdmin(ctx);
      const b = await readJson<{ src?: unknown }>(ctx.req);
      if (typeof b.src !== "string") fail(400, "bad_request", "沒有指定對象");
      await bumpMediaTr(ctx.db, b.src as string);
      await kickMediaTr(ctx.env);
      return { ok: true };
    },
  ],
  // 把「等明天」的馬上叫回來
  ["POST", /^\/admin\/media-tr\/resume$/, async (ctx) => (requireSuperAdmin(ctx), await resumeMediaTr(ctx.env, ctx.db), { ok: true })],
  // 設定
  [
    "PUT",
    /^\/admin\/media-tr\/settings$/,
    async (ctx) => {
      requireSuperAdmin(ctx);
      const before = await loadMediaTr(ctx.db);
      const st = await saveMediaTr(ctx.db, await readJson(ctx.req));
      // 打開總開關、調高預算或免費額度的比例：把暫停的叫回來
      if (st.running && (!before.running || st.monthlyUsd > before.monthlyUsd || st.freeShare > before.freeShare)) await resumeMediaTr(ctx.env, ctx.db);
      return { settings: st };
    },
  ],
  // 看逐字稿：src＝整個來源；lesson＝某個章節自己的那一段
  [
    "GET",
    /^\/admin\/media-tr\/text$/,
    async (ctx) => {
      requireSuperAdmin(ctx);
      const q = new URL(ctx.req.url).searchParams;
      const t = q.get("lesson") ? await lessonTranscript(ctx.db, q.get("lesson")!) : await mediaTrText(ctx.db, q.get("src") ?? "");
      if (!t) return fail(404, "not_found", "還沒有逐字稿");
      return q.get("lesson") ? t : { ...t, review: await reviewInfo(ctx.db, t.src) };
    },
  ],
  // Claude 二次校稿：校下一批（約 8 分鐘的內容），畫面會一直叫到 left＝0
  [
    "POST",
    /^\/admin\/media-tr\/review$/,
    async (ctx) => {
      requireSuperAdmin(ctx);
      const b = await readJson<{ src?: unknown }>(ctx.req);
      if (typeof b.src !== "string") fail(400, "bad_request", "沒有指定對象");
      return reviewStep(ctx.env, ctx.db, b.src as string, await loadMediaTr(ctx.db));
    },
  ],
  // 切換顯示原始聽稿／校稿版
  [
    "POST",
    /^\/admin\/media-tr\/review-view$/,
    async (ctx) => {
      requireSuperAdmin(ctx);
      const b = await readJson<{ src?: unknown; raw?: unknown }>(ctx.req);
      if (typeof b.src !== "string") fail(400, "bad_request", "沒有指定對象");
      await setReviewView(ctx.db, b.src as string, b.raw === true);
      return { ok: true };
    },
  ],
  // 永久刪掉一個來源的逐字稿
  [
    "POST",
    /^\/admin\/media-tr\/delete$/,
    async (ctx) => {
      requireSuperAdmin(ctx);
      const b = await readJson<{ src?: unknown }>(ctx.req);
      if (typeof b.src !== "string") fail(400, "bad_request", "沒有指定對象");
      await deleteMediaTr(ctx.env, ctx.db, b.src as string);
      return { ok: true };
    },
  ],
];
