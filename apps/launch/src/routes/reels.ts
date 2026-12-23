/**
 * 首頁短影音的網址（杜杜龍 2026-12-21，規則見 docs/rules/reels-home.md；邏輯在 core/reels.ts）。
 * - GET  /reels/feed?cursor=：短影音動態牆（訪客也能看；不能試看的只給封面）。
 * - GET  /reels/item?id=教材&t=秒-密碼：分享連結打開的那一支（同一堂、同一段）；密碼不對回 403、沒有密碼＝當天那一段（core/reel-pass.ts）。
 * - GET  /reels/share-path?id=教材：分享路徑 /reel/課程網址/教材永久編號（秒數和密碼由畫面接在後面 ?at=秒-密碼；core/reel-codes.ts）。
 * - GET  /reels/frame?id=教材&at=秒-密碼：短影音分享的 LINE 預覽圖（這一段影片的畫面）。
 * - GET  /reels/by-no?course=課程&no=編號：課程＋教材永久編號 → { id }。
 * - GET  /reels/code/代碼：早上預覽版的舊代碼 → { id, at }（只查不再產生）。
 * - POST /reels/event：批次行為紀錄（{ events: [{ id, kind: impression|dwell|open|view|start, sec }] }；start＝等幾秒才開始播，會員訪客都只加總、不記是誰；訪客的 view 算觀看次數，dwell／open 只加進成效總數、不記是誰）。
 * - POST /reels/like：教材按讚（{ id, on? }；按了就生效）。訪客也可以（只累計人數，要帶 on）。
 * - GET  /reels/picks：穿插四格「為你推薦」（系列、課程、我的最愛清單）。
 * - GET  /reels/edm-grid：穿插四格「當月課表（隨機兩個中心上下並排）＋三張 EDM」（每張附中心名稱）。
 * - GET  /reels/captions?id=教材&at=秒-密碼：這一段的 CC 字幕（有時間軸才有；短影音強制顯示）。
 * - GET/PUT /admin/reels-tune：短影音播放頻率（四大專區→系列→課程→區塊的倍數，樹狀清單附影片數與預估佔比）。
 * - GET/PUT /admin/reels-settings：首頁短影音設定（超級管理員，或功能權限開放「首頁短影音設定」的人）。
 */
import type { Handler } from "../api-core.ts";
import { audit, fail, readJson, requireMember, type Ctx } from "../core/base.ts";
import { clipAt, REEL_EVENT_KINDS, type ReelEventKind } from "../contract.ts";
import { saveReelTune } from "../core/reels-tune.ts";
import { reelByCode, reelByNo, reelSharePath } from "../core/reel-codes.ts";
import { checkReelAt, reelPass, type ClipLesson } from "../core/reel-pass.ts";
import { setLike } from "../core/material-share.ts";
import { ensureReelFrame, waitReelFrame } from "../core/reel-frames.ts";
import { lessonImageUrl } from "../og.ts";
import { guestStats, platOf, startStats } from "../core/reel-stats.ts";
import { countReelViews, ipOf, reelsTuneTree, loadReelsSettings, reelEdmGrid, reelCaptions, reelOne, reelPicks, reelsFeed, saveReelsSettings } from "../core/reels.ts";

const EVENT_BATCH_MAX = 100;
const idOf = (v: unknown): string => (typeof v === "string" && /^[\w-]{1,60}$/.test(v) ? v : "");

function requireSettingsUser(ctx: Ctx) {
  const s = requireMember(ctx);
  if (!s.roles.includes("super_admin") && !ctx.permGrant) fail(403, "forbidden", "只有超級管理員可以使用");
  return s;
}

/** 送來的編號裡真的有這支影片的（訪客沒有登入，不能什麼都收）。 */
const realLessons = async (db: Ctx["db"], ids: string[]): Promise<Set<string>> => {
  const uniq = [...new Set(ids)].slice(0, EVENT_BATCH_MAX);
  return new Set((await db.prepare(`SELECT id FROM lessons WHERE id IN (${uniq.map(() => "?").join(",")})`).bind(...uniq).all<{ id: string }>()).results.map((r) => r.id));
};

/** 預覽圖要用的開始秒數：密碼對（或當天那一段）才給，和影片、字幕同一組密碼（杜杜龍 2026-12-23）。 */
async function frameAt(ctx: Ctx, id: string, at: string | null): Promise<{ start: number | null; clipSec: number }> {
  const { clipSec } = await loadReelsSettings(ctx.db);
  const l = id && at ? await ctx.db.prepare("SELECT id, start_seconds, end_seconds, COALESCE(duration_minutes, 0) AS duration_minutes FROM lessons WHERE id = ?").bind(id).first<ClipLesson>() : null;
  const got = l ? await checkReelAt(ctx.env, ipOf(ctx), l, at, clipSec) : null;
  return { start: got?.ok ? got.start : null, clipSec };
}

export const reelsRoutes: [string, RegExp, Handler][] = [
  ["GET", /^\/reels\/feed$/, async (ctx) => reelsFeed(ctx, (ctx.url.searchParams.get("cursor") ?? "").slice(0, 40))],
  [
    "GET",
    /^\/reels\/item$/,
    async (ctx) => {
      return reelOne(ctx, idOf(ctx.url.searchParams.get("id")), ctx.url.searchParams.get("t"));
    },
  ],
  [
    "GET",
    /^\/reels\/share-path$/,
    async (ctx) => {
      const id = idOf(ctx.url.searchParams.get("id"));
      const path = id ? await reelSharePath(ctx.db, id) : null;
      // 打開分享面板的同時就先擷取預覽圖（at＝這一段的開始、sec＝按分享時正在播的那一秒），等貼到 LINE 時圖已經好了（杜杜龍 2026-12-22）。
      const q = ctx.url.searchParams;
      if (path && q.get("at") && ctx.defer) {
        const run = async () => {
          const { start, clipSec } = await frameAt(ctx, id, q.get("at"));
          if (start != null) await ensureReelFrame(ctx.env, id, start, q.get("sec") ? Number(q.get("sec")) : null, clipSec);
        };
        ctx.defer(run().catch(() => undefined));
      }
      return path ? { path } : fail(404, "not_found", "找不到這支影片");
    },
  ],
  [
    // 短影音分享的 LINE 預覽圖（杜杜龍 2026-12-22，core/reel-frames.ts）：還沒好就等一下，真的沒有就轉到教材原本的封面。
    "GET",
    /^\/reels\/frame$/,
    async (ctx) => {
      const id = idOf(ctx.url.searchParams.get("id"));
      const { start, clipSec } = await frameAt(ctx, id, ctx.url.searchParams.get("at")); // 密碼不對、沒有密碼＝教材原本的封面
      const key = start != null ? await waitReelFrame(ctx.env, id, start, clipSec, ctx.defer) : null;
      const obj = key && ctx.env.MEDIA ? await ctx.env.MEDIA.get(key) : null;
      if (obj) return new Response(obj.body, { headers: { "content-type": obj.httpMetadata?.contentType ?? "image/jpeg", "cache-control": "public, max-age=2592000", "x-content-type-options": "nosniff" } });
      return new Response(null, { status: 302, headers: { location: await lessonImageUrl(ctx.db, ctx.url.origin, id), "cache-control": "no-store" } });
    },
  ],
  [
    "GET",
    /^\/reels\/by-no$/,
    async (ctx) => {
      const q = ctx.url.searchParams;
      const course = idOf(q.get("course"));
      const no = Number(q.get("no"));
      const id = course && Number.isInteger(no) && no > 0 ? await reelByNo(ctx.db, course, no) : null;
      return id ? { id } : fail(404, "not_found", "這支影片已經刪除或移除");
    },
  ],
  [
    "GET",
    /^\/reels\/code\/([a-z0-9]{3,12})$/,
    async (ctx, m) => {
      const r = (await reelByCode(ctx.db, m[0]!)) ?? fail(404, "not_found", "這個短影音連結已失效");
      return { id: r.id, at: clipAt({ clipStart: r.at, pass: await reelPass(ctx.env, r.id, r.at) }) };
    },
  ],
  [
    "POST",
    /^\/reels\/event$/,
    async (ctx) => {
      const b = await readJson<{ events?: unknown }>(ctx.req).catch(() => ({ events: [] }));
      const list = (Array.isArray(b.events) ? b.events : []).slice(0, EVENT_BATCH_MAX) as { id?: unknown; kind?: unknown; sec?: unknown; clip?: unknown; plat?: unknown; first?: unknown; ok?: unknown }[];
      const all = list
        .map((e) => ({ id: idOf(e?.id), kind: REEL_EVENT_KINDS.includes(e?.kind as ReelEventKind) ? (e.kind as ReelEventKind) : null, sec: Math.min(3600, Math.max(0, Number(e?.sec) || 0)), clip: Math.min(600, Math.max(0, Number(e?.clip) || 0)), plat: platOf(e?.plat), first: e?.first === true, ok: e?.ok !== false }))
        .filter((e) => e.id && e.kind);
      // 觀看次數（播放滿 3 秒；訪客也算）：加到課程點閱數，不寫進行為紀錄。
      const viewed = await countReelViews(ctx.db, all.filter((e) => e.kind === "view").map((e) => e.id));
      const starts = all.filter((e) => e.kind === "start");
      if (starts.length) {
        const real = await realLessons(ctx.db, starts.map((e) => e.id));
        const stmts = startStats(ctx.db, starts.filter((e) => real.has(e.id)));
        if (stmts.length) await ctx.db.batch(stmts);
      }
      if (!ctx.session) {
        // 訪客：不留逐筆紀錄，只把停留、看完整版加進成效的總數（不記是誰；杜杜龍 2026-12-22）。只收真的有的影片。
        const guest = all.filter((e) => e.kind === "dwell" || e.kind === "open");
        if (guest.length) {
          const real = await realLessons(ctx.db, guest.map((e) => e.id));
          const stmts = guestStats(ctx.db, guest.filter((e) => real.has(e.id)) as { id: string; kind: string; sec: number; clip: number }[], (await loadReelsSettings(ctx.db)).clipSec);
          if (stmts.length) await ctx.db.batch(stmts);
        }
        return { ok: true, saved: 0, viewed };
      }
      const rows = all.filter((e) => e.kind !== "view" && e.kind !== "start");
      const sub = ctx.session.sub;
      for (let i = 0; i < rows.length; i += 50) await ctx.db.batch(rows.slice(i, i + 50).map((e) => ctx.db.prepare("INSERT INTO reel_events (sub, lesson_id, kind, sec, clip) VALUES (?, ?, ?, ?, ?)").bind(sub, e.id, e.kind, Math.round(e.sec * 10) / 10, Math.round(e.clip * 10) / 10)));
      return { ok: true, saved: rows.length, viewed };
    },
  ],
  [
    "POST",
    /^\/reels\/like$/,
    async (ctx) => {
      const b = await readJson<{ id?: unknown; on?: unknown }>(ctx.req);
      // 和課程頁的讚是同一個（杜杜龍 2026-12-23）；訪客也可以按（杜杜龍 2026-12-22）：只累計人數，不記是誰。
      return setLike(ctx, idOf(b.id), typeof b.on === "boolean" ? b.on : null, true);
    },
  ],
  [
    "GET",
    /^\/reels\/captions$/,
    async (ctx) => {
      const q = ctx.url.searchParams;
      return reelCaptions(ctx, idOf(q.get("id")), q.get("at") ?? q.get("s")); // s＝還開著的舊畫面（沒有密碼：只有當天那一段有字幕）
    },
  ],
  ["GET", /^\/reels\/picks$/, async (ctx) => ({ items: await reelPicks(ctx) })],
  ["GET", /^\/reels\/edm-grid$/, async (ctx) => ({ items: await reelEdmGrid(ctx) })],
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
