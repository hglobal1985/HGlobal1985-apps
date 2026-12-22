/**
 * 首頁短影音的網址（杜杜龍 2026-12-21，規則見 docs/rules/reels-home.md；邏輯在 core/reels.ts）。
 * - GET  /reels/feed?cursor=：短影音動態牆（訪客也能看；不能試看的只給封面）。
 * - GET  /reels/item?id=教材&t=秒：分享連結打開的那一支（同一堂、同一段）。
 * - POST /reels/code {id, at}：分享短網址代碼（/reel/代碼；同一堂＋同一個開始秒數永遠同一個，core/reel-codes.ts）。
 * - GET  /reels/code/代碼：短網址代碼 → { id, at }。
 * - POST /reels/event：批次行為紀錄（{ events: [{ id, kind: impression|dwell|open|view, sec }] }；訪客只算 view＝觀看次數，其他不記錄）。
 * - POST /reels/like：教材按讚（{ id, on? }；按了就生效）。訪客也可以（只累計人數，要帶 on）。
 * - GET  /reels/picks：穿插四格「為你推薦」（系列、課程、我的最愛清單）。
 * - GET  /reels/edm-grid?center=：穿插四格「當月中心課表＋三張 EDM」（每張附中心名稱）。
 * - GET  /reels/captions?id=教材&s=起&e=訖：這一段的 CC 字幕（有時間軸才有；短影音強制顯示）。
 * - GET/PUT /admin/reels-tune：短影音播放頻率（四大專區→系列→課程→區塊的倍數，樹狀清單附影片數與預估佔比）。
 * - GET/PUT /admin/reels-settings：首頁短影音設定（超級管理員，或功能權限開放「首頁短影音設定」的人）。
 */
import type { Handler } from "../api-core.ts";
import { audit, fail, readJson, requireMember, type Ctx } from "../core/base.ts";
import { REEL_EVENT_KINDS, type ReelEventKind } from "../contract.ts";
import { saveReelTune } from "../core/reels-tune.ts";
import { reelByCode, reelCodeFor } from "../core/reel-codes.ts";
import { countReelViews, reelsTuneTree, loadReelsSettings, reelEdmGrid, reelCaptions, reelLikeCount, reelOne, reelPicks, reelsFeed, requireReel, saveReelsSettings } from "../core/reels.ts";

const EVENT_BATCH_MAX = 100;
const idOf = (v: unknown): string => (typeof v === "string" && /^[\w-]{1,60}$/.test(v) ? v : "");

function requireSettingsUser(ctx: Ctx) {
  const s = requireMember(ctx);
  if (!s.roles.includes("super_admin") && !ctx.permGrant) fail(403, "forbidden", "只有超級管理員可以使用");
  return s;
}

export const reelsRoutes: [string, RegExp, Handler][] = [
  ["GET", /^\/reels\/feed$/, async (ctx) => reelsFeed(ctx, (ctx.url.searchParams.get("cursor") ?? "").slice(0, 40))],
  [
    "GET",
    /^\/reels\/item$/,
    async (ctx) => {
      const t = ctx.url.searchParams.get("t");
      return reelOne(ctx, idOf(ctx.url.searchParams.get("id")), t == null || t === "" ? null : Number(t));
    },
  ],
  [
    "POST",
    /^\/reels\/code$/,
    async (ctx) => {
      const b = await readJson<{ id?: unknown; at?: unknown }>(ctx.req);
      const id = idOf(b.id);
      const at = Math.max(0, Math.min(86400, Math.floor(Number(b.at) || 0)));
      if (!id) fail(400, "bad_request", "缺少教材");
      // 只有首頁短影音會出現的教材才能產生（四大專區、已上架、不是私密連結；和試看同一個範圍）。
      const ok = await ctx.db
        .prepare(
          `SELECT 1 AS ok FROM lessons l JOIN courses c ON c.id = l.course_id
           WHERE l.id = ? AND c.status = 'published' AND c.view_scope NOT LIKE 'link_%' AND l.media_type IN ('youtube', 'mux')`,
        )
        .bind(id)
        .first();
      if (!ok) fail(404, "not_found", "找不到這支影片");
      return { code: await reelCodeFor(ctx.db, id, at) };
    },
  ],
  [
    "GET",
    /^\/reels\/code\/([a-z0-9]{3,12})$/,
    async (ctx, m) => (await reelByCode(ctx.db, m[0]!)) ?? fail(404, "not_found", "這個短影音連結已失效"),
  ],
  [
    "POST",
    /^\/reels\/event$/,
    async (ctx) => {
      const b = await readJson<{ events?: unknown }>(ctx.req).catch(() => ({ events: [] }));
      const list = (Array.isArray(b.events) ? b.events : []).slice(0, EVENT_BATCH_MAX) as { id?: unknown; kind?: unknown; sec?: unknown }[];
      const all = list
        .map((e) => ({ id: idOf(e?.id), kind: REEL_EVENT_KINDS.includes(e?.kind as ReelEventKind) ? (e.kind as ReelEventKind) : null, sec: Math.min(3600, Math.max(0, Number(e?.sec) || 0)) }))
        .filter((e) => e.id && e.kind);
      // 觀看次數（播放滿 3 秒；訪客也算）：加到課程點閱數，不寫進行為紀錄。
      const viewed = await countReelViews(ctx.db, all.filter((e) => e.kind === "view").map((e) => e.id));
      if (!ctx.session) return { ok: true, saved: 0, viewed };
      const rows = all.filter((e) => e.kind !== "view");
      const sub = ctx.session.sub;
      for (let i = 0; i < rows.length; i += 50) await ctx.db.batch(rows.slice(i, i + 50).map((e) => ctx.db.prepare("INSERT INTO reel_events (sub, lesson_id, kind, sec) VALUES (?, ?, ?, ?)").bind(sub, e.id, e.kind, Math.round(e.sec * 10) / 10)));
      return { ok: true, saved: rows.length, viewed };
    },
  ],
  [
    "POST",
    /^\/reels\/like$/,
    async (ctx) => {
      const b = await readJson<{ id?: unknown; on?: unknown }>(ctx.req);
      const id = idOf(b.id);
      await requireReel(ctx, id);
      const s = ctx.session;
      if (!s) {
        // 訪客也可以按讚（杜杜龍 2026-12-22，同 Line儲存櫃的訪客讚）：只累計人數，不記是誰、不記裝置；
        // 「我按過了」記在訪客自己的瀏覽器，畫面帶 on（true＝按讚、false＝收回）。一次只加或減 1，數字不低於 0。
        if (typeof b.on !== "boolean") fail(400, "bad_request", "缺少 on");
        await ctx.db
          .prepare(b.on ? "INSERT INTO lesson_guest_likes (lesson_id, n) VALUES (?1, 1) ON CONFLICT(lesson_id) DO UPDATE SET n = n + 1" : "UPDATE lesson_guest_likes SET n = MAX(0, n - 1) WHERE lesson_id = ?1")
          .bind(id)
          .run();
        return { id, on: b.on, likes: await reelLikeCount(ctx.db, id) };
      }
      const had = !!(await ctx.db.prepare("SELECT 1 AS ok FROM lesson_likes WHERE lesson_id = ? AND member_sub = ?").bind(id, s.sub).first());
      const want = typeof b.on === "boolean" ? b.on : !had;
      if (want !== had) {
        await ctx.db.batch([
          want ? ctx.db.prepare("INSERT OR IGNORE INTO lesson_likes (lesson_id, member_sub) VALUES (?, ?)").bind(id, s.sub) : ctx.db.prepare("DELETE FROM lesson_likes WHERE lesson_id = ? AND member_sub = ?").bind(id, s.sub),
          ctx.db.prepare("INSERT INTO reel_events (sub, lesson_id, kind) VALUES (?, ?, ?)").bind(s.sub, id, want ? "like" : "unlike"),
        ]);
      }
      return { id, on: want, likes: await reelLikeCount(ctx.db, id) };
    },
  ],
  [
    "GET",
    /^\/reels\/captions$/,
    async (ctx) => {
      const q = ctx.url.searchParams;
      const from = Math.max(0, Number(q.get("s")) || 0);
      const to = Math.max(from + 1, Math.min(from + 600, Number(q.get("e")) || from + 60));
      return reelCaptions(ctx, idOf(q.get("id")), from, to);
    },
  ],
  ["GET", /^\/reels\/picks$/, async (ctx) => ({ items: await reelPicks(ctx) })],
  ["GET", /^\/reels\/edm-grid$/, async (ctx) => ({ items: await reelEdmGrid(ctx, (ctx.url.searchParams.get("center") ?? "").trim().slice(0, 60)) })],
  ["GET", /^\/admin\/reels-tune$/, async (ctx) => (requireSettingsUser(ctx), { tree: await reelsTuneTree(ctx) })],
  [
    "PUT",
    /^\/admin\/reels-tune$/,
    async (ctx) => {
      const s = requireSettingsUser(ctx);
      const b = await readJson<{ weights?: unknown }>(ctx.req);
      const sets = await saveReelTune(ctx.db, b.weights);
      await audit(ctx.db, s.sub, "reels.tune", "setting", "reels", JSON.stringify(sets).slice(0, 500)).run();
      return { tree: await reelsTuneTree(ctx) };
    },
  ],
  ["GET", /^\/admin\/reels-settings$/, async (ctx) => (requireSettingsUser(ctx), { settings: await loadReelsSettings(ctx.db) })],
  [
    "PUT",
    /^\/admin\/reels-settings$/,
    async (ctx) => {
      const s = requireSettingsUser(ctx);
      const b = await readJson<{ settings?: unknown }>(ctx.req);
      const settings = await saveReelsSettings(ctx.db, b.settings ?? b);
      await audit(ctx.db, s.sub, "reels.settings", "setting", "reels", JSON.stringify(settings).slice(0, 500)).run();
      return { settings };
    },
  ],
];
