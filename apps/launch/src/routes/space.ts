/**
 * 同頻空間的網址（杜杜龍 2026-12-21，規則見 docs/rules/same-space.md；邏輯在 core/space.ts）。
 * - GET  /space/feed?tab=&cursor=：動態牆（訪客也能看「所有人」等級的內容）。
 * - GET  /space/count：看得到幾則（課程首頁色帶數量）。
 * - POST /space/event：批次行為紀錄（{ events: [{ id, kind, sec }] }；訪客不記錄）。
 * - POST /space/like、/space/save、/space/hide：按讚（沿用檔案頁同一個讚）、收藏、不感興趣；要登入，按了就生效。
 * - GET/PUT /admin/space-settings：演算法設定（超級管理員，或功能權限開放「同頻空間演算法」的人）。
 */
import type { Handler } from "../api-core.ts";
import { audit, fail, readJson, requireMember, type Ctx } from "../core/base.ts";
import { isSpaceTab, SPACE_EVENT_KINDS, type SpaceEventKind } from "../contract.ts";
import { loadSpaceSettings, requireSpaceItem, saveSpaceSettings, spaceFeed, visibleSpaceItems } from "../core/space.ts";

const EVENT_BATCH_MAX = 100;
const idOf = (v: unknown): string => (typeof v === "string" && /^[\w-]{1,60}$/.test(v) ? v : "");

function requireSettingsUser(ctx: Ctx) {
  const s = requireMember(ctx);
  // ctx.permGrant：功能權限模組把這一頁開放給這個人（core/perm.ts）。
  if (!s.roles.includes("super_admin") && !ctx.permGrant) fail(403, "forbidden", "只有超級管理員可以使用");
  return s;
}

async function toggle(ctx: Ctx, table: "space_saves" | "space_hides", on: SpaceEventKind, off: SpaceEventKind | null) {
  const s = requireMember(ctx);
  const b = await readJson<{ id?: unknown; on?: unknown }>(ctx.req);
  const it = await requireSpaceItem(ctx, idOf(b.id));
  const had = !!(await ctx.db.prepare(`SELECT 1 AS ok FROM ${table} WHERE sub = ? AND item_id = ?`).bind(s.sub, it.id).first());
  const want = typeof b.on === "boolean" ? b.on : !had;
  if (want && !had) await ctx.db.prepare(`INSERT OR IGNORE INTO ${table} (sub, item_id) VALUES (?, ?)`).bind(s.sub, it.id).run();
  if (!want && had) await ctx.db.prepare(`DELETE FROM ${table} WHERE sub = ? AND item_id = ?`).bind(s.sub, it.id).run();
  if (want !== had && (want || off)) await ctx.db.prepare("INSERT INTO space_events (sub, item_id, kind) VALUES (?, ?, ?)").bind(s.sub, it.id, want ? on : off).run();
  return { id: it.id, on: want };
}

export const spaceRoutes: [string, RegExp, Handler][] = [
  [
    "GET",
    /^\/space\/feed$/,
    async (ctx) => {
      const tab = ctx.url.searchParams.get("tab") ?? "all";
      return spaceFeed(ctx, isSpaceTab(tab) ? tab : "all", (ctx.url.searchParams.get("cursor") ?? "").slice(0, 40));
    },
  ],
  // 色帶數量用的輕量網址：只算看得到幾則，不排序、不簽網址。
  ["GET", /^\/space\/count$/, async (ctx) => ({ total: (await visibleSpaceItems(ctx)).rows.length })],
  [
    "POST",
    /^\/space\/event$/,
    async (ctx) => {
      if (!ctx.session) return { ok: true, saved: 0 }; // 訪客不記錄
      const b = await readJson<{ events?: unknown }>(ctx.req).catch(() => ({ events: [] }));
      const list = (Array.isArray(b.events) ? b.events : []).slice(0, EVENT_BATCH_MAX) as { id?: unknown; kind?: unknown; sec?: unknown }[];
      const rows = list
        .map((e) => ({ id: idOf(e?.id), kind: SPACE_EVENT_KINDS.includes(e?.kind as SpaceEventKind) ? (e.kind as SpaceEventKind) : null, sec: Math.min(3600, Math.max(0, Number(e?.sec) || 0)) }))
        .filter((e) => e.id && (e.kind === "impression" || e.kind === "dwell" || e.kind === "open")); // 讚、收藏、不感興趣走各自的網址
      const sub = ctx.session.sub;
      for (let i = 0; i < rows.length; i += 50) await ctx.db.batch(rows.slice(i, i + 50).map((e) => ctx.db.prepare("INSERT INTO space_events (sub, item_id, kind, sec) VALUES (?, ?, ?, ?)").bind(sub, e.id, e.kind, Math.round(e.sec * 10) / 10)));
      return { ok: true, saved: rows.length };
    },
  ],
  [
    "POST",
    /^\/space\/like$/,
    async (ctx) => {
      const s = ctx.session ?? fail(401, "login_required", "登入後才能按讚");
      const b = await readJson<{ id?: unknown; on?: unknown }>(ctx.req);
      const it = await requireSpaceItem(ctx, idOf(b.id));
      const had = !!(await ctx.db.prepare("SELECT 1 AS ok FROM locker_item_likes WHERE item_id = ? AND member_sub = ?").bind(it.id, s.sub).first());
      const want = typeof b.on === "boolean" ? b.on : !had;
      if (want !== had) {
        await ctx.db.batch([
          want ? ctx.db.prepare("INSERT OR IGNORE INTO locker_item_likes (item_id, member_sub) VALUES (?, ?)").bind(it.id, s.sub) : ctx.db.prepare("DELETE FROM locker_item_likes WHERE item_id = ? AND member_sub = ?").bind(it.id, s.sub),
          ctx.db.prepare("INSERT INTO space_events (sub, item_id, kind) VALUES (?, ?, ?)").bind(s.sub, it.id, want ? "like" : "unlike"),
        ]);
      }
      const n = await ctx.db.prepare("SELECT (SELECT COUNT(*) FROM locker_item_likes WHERE item_id = ?1) + COALESCE((SELECT guest_likes FROM locker_items WHERE id = ?1), 0) AS n").bind(it.id).first<{ n: number }>();
      return { id: it.id, on: want, likes: n?.n ?? 0 };
    },
  ],
  ["POST", /^\/space\/save$/, async (ctx) => toggle(ctx, "space_saves", "save", "unsave")],
  ["POST", /^\/space\/hide$/, async (ctx) => toggle(ctx, "space_hides", "hide", null)],
  ["GET", /^\/admin\/space-settings$/, async (ctx) => (requireSettingsUser(ctx), { settings: await loadSpaceSettings(ctx.db) })],
  [
    "PUT",
    /^\/admin\/space-settings$/,
    async (ctx) => {
      const s = requireSettingsUser(ctx);
      const b = await readJson<{ settings?: unknown }>(ctx.req);
      const settings = await saveSpaceSettings(ctx.db, b.settings ?? b);
      await audit(ctx.db, s.sub, "space.settings", "setting", "space", JSON.stringify(settings).slice(0, 500)).run();
      return { settings };
    },
  ],
];
