/**
 * 停車場清單（杜杜龍 2026-12-16）：設定 › 停車場清單（超級管理員）建立／修改清單；中心「編輯 › 基本資料 › 停車資訊」選清單帶入。
 * 讀：GET /parking-lists（能管理中心的人在編輯面板要用，登入會員就能讀；內容只是停車場名稱與地圖網址）。
 * 寫：PUT /admin/parking-lists {lists:[{id?, name, entries:[{name,url}]}]}，整份取代；用到的中心自動更新、分鐘保留；被刪掉的清單，中心保留現有停車資訊、改成自己編輯。
 */
import { audit, fail, readJson, requireMember, requireSuperAdmin } from "../api-core.ts";
import type { Handler } from "../api-core.ts";
import { PARKING_LIST_MAX, applyList, cleanEntry, parkingLists } from "../core/parking-lists.ts";

export const parkingListRoutes: [string, RegExp, Handler][] = [
  [
    "GET",
    /^\/parking-lists$/,
    async (ctx) => {
      requireMember(ctx);
      return { lists: await parkingLists(ctx.db) };
    },
  ],
  [
    "PUT",
    /^\/admin\/parking-lists$/,
    async (ctx) => {
      const s = requireSuperAdmin(ctx);
      const body = await readJson<{ lists?: unknown }>(ctx.req);
      const raw = Array.isArray(body.lists) ? body.lists.slice(0, 50) : fail(400, "bad_request", "格式不對");
      const lists = raw.map((l, i) => {
        const o = (l ?? {}) as { id?: unknown; name?: unknown; entries?: unknown };
        const name = (typeof o.name === "string" ? o.name : "").trim().slice(0, 40);
        if (!name) fail(400, "bad_request", `第 ${i + 1} 份清單還沒有名稱`);
        const entries = (Array.isArray(o.entries) ? o.entries : []).map(cleanEntry).filter(Boolean).slice(0, PARKING_LIST_MAX);
        const id = typeof o.id === "string" && /^pk_[\w-]{4,40}$/.test(o.id) ? o.id : `pk_${crypto.randomUUID().slice(0, 12)}`;
        return { id, name, entries, sort: i };
      });
      if (new Set(lists.map((l) => l.name)).size !== lists.length) fail(400, "bad_request", "清單名稱不能重複");
      const keep = new Set(lists.map((l) => l.id));
      const used = (await ctx.db.prepare("SELECT center_key, parking, parking_list FROM center_info WHERE parking_list <> ''").all<{ center_key: string; parking: string; parking_list: string }>()).results;
      const byId = new Map(lists.map((l) => [l.id, l]));
      const stmts = [
        ctx.db.prepare(`DELETE FROM parking_lists${lists.length ? ` WHERE id NOT IN (${lists.map(() => "?").join(",")})` : ""}`).bind(...lists.map((l) => l.id)),
        ...lists.map((l) =>
          ctx.db
            .prepare("INSERT INTO parking_lists (id, name, entries, sort) VALUES (?, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET name = excluded.name, entries = excluded.entries, sort = excluded.sort, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')")
            .bind(l.id, l.name, l.entries.join("\n"), l.sort),
        ),
        // 用這份清單的中心：名稱與網址跟著清單，分鐘保留；清單被刪掉的中心改成自己編輯（停車資訊不動）。
        ...used.map((u) => {
          const l = byId.get(u.parking_list);
          return l
            ? ctx.db.prepare("UPDATE center_info SET parking = ?, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE center_key = ?").bind(applyList(l.entries, u.parking), u.center_key)
            : ctx.db.prepare("UPDATE center_info SET parking_list = '' WHERE center_key = ?").bind(u.center_key);
        }),
        audit(ctx.db, s.sub, "parking_lists.save", "parking_lists", "all", lists.map((l) => `${l.name}(${l.entries.length})`).join("、")),
      ];
      await ctx.db.batch(stmts);
      return { ok: true, lists: await parkingLists(ctx.db), updated: used.filter((u) => keep.has(u.parking_list)).length };
    },
  ],
];
