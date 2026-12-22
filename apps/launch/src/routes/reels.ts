/**
 * 首頁短影音的網址（杜杜龍 2026-12-21，規則見 docs/rules/reels-home.md；邏輯在 core/reels.ts）。
 * - GET  /reels/feed?cursor=：短影音動態牆（訪客也能看；不能試看的只給封面）。
 * - GET  /reels/item?id=教材&t=秒：分享連結打開的那一支（同一堂、同一段）。
 * - POST /reels/event：批次行為紀錄（{ events: [{ id, kind: impression|dwell|open, sec }] }；訪客不記錄）。
 * - POST /reels/like：教材按讚（{ id, on? }；要登入，按了就生效）。
 * - GET  /reels/picks：穿插四格「為你推薦」（系列、課程、我的最愛清單）。
 * - GET  /reels/edm-grid?center=：穿插四格「當月中心課表＋三張 EDM」（每張附中心名稱）。
 * - GET  /reels/captions?id=教材&s=起&e=訖：這一段的 CC 字幕（有時間軸才有；短影音強制顯示）。
 * - GET/PUT /admin/reels-settings：首頁短影音設定（超級管理員，或功能權限開放「首頁短影音設定」的人）。
 */
import type { Handler } from "../api-core.ts";
import { audit, fail, readJson, requireMember, type Ctx } from "../core/base.ts";
import { REEL_EVENT_KINDS, type ReelEventKind } from "../contract.ts";
import { loadReelsSettings, reelEdmGrid, reelCaptions, reelOne, reelPicks, reelsFeed, requireReel, saveReelsSettings } from "../core/reels.ts";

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
    /^\/reels\/event$/,
    async (ctx) => {
      if (!ctx.session) return { ok: true, saved: 0 };
      const b = await readJson<{ events?: unknown }>(ctx.req).catch(() => ({ events: [] }));
      const list = (Array.isArray(b.events) ? b.events : []).slice(0, EVENT_BATCH_MAX) as { id?: unknown; kind?: unknown; sec?: unknown }[];
      const rows = list
        .map((e) => ({ id: idOf(e?.id), kind: REEL_EVENT_KINDS.includes(e?.kind as ReelEventKind) ? (e.kind as ReelEventKind) : null, sec: Math.min(3600, Math.max(0, Number(e?.sec) || 0)) }))
        .filter((e) => e.id && e.kind);
      const sub = ctx.session.sub;
      for (let i = 0; i < rows.length; i += 50) await ctx.db.batch(rows.slice(i, i + 50).map((e) => ctx.db.prepare("INSERT INTO reel_events (sub, lesson_id, kind, sec) VALUES (?, ?, ?, ?)").bind(sub, e.id, e.kind, Math.round(e.sec * 10) / 10)));
      return { ok: true, saved: rows.length };
    },
  ],
  [
    "POST",
    /^\/reels\/like$/,
    async (ctx) => {
      const s = ctx.session ?? fail(401, "login_required", "登入後才能按讚");
      const b = await readJson<{ id?: unknown; on?: unknown }>(ctx.req);
      const id = idOf(b.id);
      await requireReel(ctx, id);
      const had = !!(await ctx.db.prepare("SELECT 1 AS ok FROM lesson_likes WHERE lesson_id = ? AND member_sub = ?").bind(id, s.sub).first());
      const want = typeof b.on === "boolean" ? b.on : !had;
      if (want !== had) {
        await ctx.db.batch([
          want ? ctx.db.prepare("INSERT OR IGNORE INTO lesson_likes (lesson_id, member_sub) VALUES (?, ?)").bind(id, s.sub) : ctx.db.prepare("DELETE FROM lesson_likes WHERE lesson_id = ? AND member_sub = ?").bind(id, s.sub),
          ctx.db.prepare("INSERT INTO reel_events (sub, lesson_id, kind) VALUES (?, ?, ?)").bind(s.sub, id, want ? "like" : "unlike"),
        ]);
      }
      const n = await ctx.db.prepare("SELECT COUNT(*) AS n FROM lesson_likes WHERE lesson_id = ?").bind(id).first<{ n: number }>();
      return { id, on: want, likes: n?.n ?? 0 };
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
