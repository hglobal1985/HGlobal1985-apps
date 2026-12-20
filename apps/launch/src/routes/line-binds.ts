/**
 * 設定 › LINE 綁定狀況（杜杜龍 2026-12-15，只有超級管理員、只能看）：每位會員綁了哪個 LINE 帳號、什麼時候綁的、用 LINE 存了幾個檔案。
 * 起因：王老師的 LINE 被另一個帳號無聲改綁，後台沒有地方看得到。規則見 docs/rules/line-locker.md。
 */
import { requireSuperAdmin } from "../api-core.ts";
import { unbindLines } from "../core/line-unbind.ts";
import { audit } from "../core/base.ts";
import type { Handler } from "../api-core.ts";
import type { LineBindRow } from "../contract.ts";
import { founderSubs } from "../core/founder.ts";
import { FOUNDER_LOCKER_LEVEL, LOCKER_LEVEL_LABEL } from "../contract/locker.ts";

export const lineBindRoutes: [string, RegExp, Handler][] = [
  [
    "GET",
    /^\/admin\/line-binds$/,
    async (ctx): Promise<{ binds: LineBindRow[]; unbound: { memberSub: string; memberName: string }[] }> => {
      requireSuperAdmin(ctx);
      const [binds, unbound, founders] = await Promise.all([
        ctx.db
          .prepare(
            `SELECT b.member_sub, b.line_name, b.bound_at, p.name, p.number_own,
               (SELECT COUNT(*) FROM locker_items i WHERE i.source = 'line' AND i.created_by = b.member_sub) AS items,
               (SELECT MAX(i.created_at) FROM locker_items i WHERE i.source = 'line' AND i.created_by = b.member_sub) AS last_at
             FROM line_binds b LEFT JOIN member_profiles p ON p.sub = b.member_sub ORDER BY b.bound_at DESC LIMIT 500`,
          )
          .all<{ member_sub: string; line_name: string; bound_at: string; name: string | null; number_own: number | null; items: number; last_at: string | null }>(),
        // 有儲存櫃但還沒綁定 LINE 的會員。
        ctx.db.prepare("SELECT l.owner_sub, l.owner_name FROM lockers l WHERE NOT EXISTS (SELECT 1 FROM line_binds b WHERE b.member_sub = l.owner_sub) ORDER BY l.created_at DESC LIMIT 500").all<{ owner_sub: string; owner_name: string }>(),
        founderSubs(ctx.db),
      ]);
      return {
        binds: binds.results.map((r) => ({ memberSub: r.member_sub, memberName: r.name || "（查不到名字）", lineName: r.line_name, boundAt: r.bound_at, numberOwn: r.number_own === 1, founder: founders.has(r.member_sub), items: r.items, lastAt: r.last_at })),
        unbound: unbound.results.map((r) => ({ memberSub: r.owner_sub, memberName: r.owner_name || "（查不到名字）" })),
      };
    },
  ],
  [
    "DELETE",
    /^\/admin\/line-binds\/([0-9a-zA-Z_-]{8,80})$/,
    // 超級管理員代替會員解除 LINE 綁定（杜杜龍 2026-12-20）；創辦人的綁定永久不可改。
    async (ctx, m): Promise<{ ok: true; count: number }> => {
      const s = requireSuperAdmin(ctx);
      const sub = m[1]!;
      const { count, job } = await unbindLines(ctx.env, ctx.db, sub, s.sub);
      await audit(ctx.db, s.sub, "line.unbind", "member", sub, `代為解除 ${count} 個 LINE 綁定`).run().catch(() => undefined);
      if (ctx.defer) ctx.defer(job);
      else await job;
      return { ok: true, count };
    },
  ],
  [
    "GET",
    /^\/admin\/locker-exceptions$/,
    // 設定 › 儲存櫃權限例外（杜杜龍 2026-12-16，只能看、不能改）：創辦人從 LINE 傳來的一律不問，固定「寰宇白金以上」。
    async (ctx): Promise<{ rows: { memberSub: string; memberName: string; level: string; levelTitle: string; levelSub: string; rule: string }[] }> => {
      requireSuperAdmin(ctx);
      const subs = [...(await founderSubs(ctx.db))];
      const names = new Map<string, string>();
      for (const sub of subs) {
        const r = await ctx.db.prepare("SELECT COALESCE(p.name, l.owner_name) AS n FROM (SELECT ? AS s) x LEFT JOIN member_profiles p ON p.sub = x.s LEFT JOIN lockers l ON l.owner_sub = x.s").bind(sub).first<{ n: string | null }>();
        names.set(sub, r?.n || "（查不到名字）");
      }
      const lv = LOCKER_LEVEL_LABEL[FOUNDER_LOCKER_LEVEL];
      return { rows: subs.map((sub) => ({ memberSub: sub, memberName: names.get(sub)!, level: FOUNDER_LOCKER_LEVEL, levelTitle: lv.title, levelSub: lv.sub, rule: "寰宇創辦人：LINE 傳來的一律不問，直接存進儲存櫃" })) };
    },
  ],
];
