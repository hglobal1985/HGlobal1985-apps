/**
 * 設定 › 寰宇判斷名單（杜杜龍 2026-12-16，只有超級管理員、只能看＋立刻重查）：
 * 中央回答的「是不是寰宇」（member_hglobal）逐位列出，以及相簿「人物封面照」裡被放進「非寰宇」資料夾的人。規則見 docs/rules/covers-media.md。
 */
import { requireSuperAdmin } from "../api-core.ts";
import type { Handler } from "../api-core.ts";
import type { HglobalListResponse } from "../contract.ts";
import { NON_HG_CACHE, refreshAllHglobal } from "../core/member-hglobal.ts";
import { personAlbum } from "../core/sharers.ts";
import type { Ctx } from "../core/base.ts";

async function list(ctx: Ctx): Promise<HglobalListResponse> {
  const [rows, links, init, raw, people] = await Promise.all([
    ctx.db.prepare("SELECT h.member_sub, h.hglobal, h.identity, h.checked_at, p.name FROM member_hglobal h LEFT JOIN member_profiles p ON p.sub = h.member_sub").all<{ member_sub: string; hglobal: number | null; identity: string | null; checked_at: string; name: string | null }>(),
    ctx.db.prepare("SELECT name_key, member_sub, sharer_name FROM sharer_links").all<{ name_key: string; member_sub: string; sharer_name: string }>(),
    ctx.db.prepare("SELECT value FROM ui_settings WHERE key = 'hglobal_initial'").first<{ value: string }>().catch(() => null),
    ctx.env.SHARED?.get(NON_HG_CACHE).catch(() => null),
    personAlbum(ctx.db),
  ]);
  let cache: { at?: number; keys?: string[] } = {};
  try {
    cache = raw ? JSON.parse(raw) : {};
  } catch {
    cache = {};
  }
  const nonHg = new Set(Array.isArray(cache.keys) ? cache.keys : []);
  const linkBySub = new Map<string, { names: string[]; keys: string[] }>();
  const linkedKeys = new Set<string>();
  for (const l of links.results) {
    const e = linkBySub.get(l.member_sub) ?? { names: [], keys: [] };
    e.names.push(l.sharer_name);
    e.keys.push(l.name_key);
    linkBySub.set(l.member_sub, e);
    linkedKeys.add(l.name_key);
  }
  const members = rows.results.map((r) => {
    const l = linkBySub.get(r.member_sub);
    return {
      memberSub: r.member_sub,
      name: r.name || l?.names[0] || "",
      sharerNames: l?.names ?? [],
      hglobal: r.hglobal === null ? null : r.hglobal === 1,
      identity: r.identity,
      checkedAt: r.checked_at,
      inAlbum: !!l?.keys.some((k) => people.has(k)),
    };
  });
  const order = (v: boolean | null) => (v === false ? 0 : v === null ? 1 : 2);
  members.sort((a, b) => order(a.hglobal) - order(b.hglobal) || a.name.localeCompare(b.name, "zh-Hant"));
  let initial: HglobalListResponse["initial"] = null;
  try {
    initial = init ? JSON.parse(init.value) : null;
  } catch {
    initial = null;
  }
  return {
    members,
    albumNonHg: [...nonHg].map((k) => ({ key: k, name: people.get(k)?.name ?? k, member: linkedKeys.has(k) })),
    albumAt: typeof cache.at === "number" && cache.at ? new Date(cache.at).toISOString() : null,
    initial,
  };
}

export const hglobalRoutes: [string, RegExp, Handler][] = [
  ["GET", /^\/admin\/hglobal$/, async (ctx) => (requireSuperAdmin(ctx), list(ctx))],
  [
    "POST",
    /^\/admin\/hglobal\/refresh$/,
    async (ctx) => {
      requireSuperAdmin(ctx);
      await refreshAllHglobal(ctx.db, ctx.env);
      return list(ctx);
    },
  ],
];
