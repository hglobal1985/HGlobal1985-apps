/** 行動大學 API 路由：AI 每日用量上限（杜杜龍 2026-12-24；規則見 docs/rules/ai-center.md「每日用量上限」）。全部只有杜杜龍（超級管理員）能用。 */
import type { Handler } from "../api-core.ts";
import { AI_CAP_DEFAULT, capExtraUsd } from "../contract/ai-quota.ts";
import { approveGrant, changeCap, GRANT_FILES_MAX, quotaView, quoteGrant, stopGrant } from "../core/ai-quota.ts";
import type { GuardStatus } from "../contract/guard.ts";
import { audit, fail, readJson, requireSuperAdmin } from "../core/base.ts";
import { guardPaused } from "../core/guard.ts";
import { wakeQuotaWaiting } from "../core/locker-transcribe.ts";
import { resumeMediaTr } from "../core/media-tr.ts";

export const aiQuotaRoutes: [string, RegExp, Handler][] = [
  // 用量保全（杜杜龍 2026-12-24）：後台「已自動暫停」橫幅。整個 API 只有這一個網址會去問保全，而且只有杜杜龍的後台會用到。
  ["GET", /^\/admin\/guard$/, async (ctx): Promise<GuardStatus> => (requireSuperAdmin(ctx), { paused: await guardPaused(ctx.env) })],
  // 小區塊：今天用了多少、上限、排隊幾支、這個月多花多少（畫面最少隔 15 秒問一次，在背景時不問）
  ["GET", /^\/admin\/ai-quota$/, async (ctx) => (requireSuperAdmin(ctx), quotaView(ctx.db))],
  // 改每日上限：畫面先列出「原本 → 改成」，按「確認修改」才送來
  [
    "PUT",
    /^\/admin\/ai-quota\/cap$/,
    async (ctx) => {
      const s = requireSuperAdmin(ctx);
      const r = await changeCap(ctx.db, await readJson(ctx.req));
      await audit(ctx.db, s.sub, "ai_quota.cap", "ui_settings", "ai_quota", `${r.from} → ${r.to}${r.to > AI_CAP_DEFAULT ? `（每天最多多花 US$${capExtraUsd(r.to).toFixed(2)}）` : ""}`).run();
      // 調高了：正在等明天的馬上接著做
      if (r.to > r.from) await Promise.all([resumeMediaTr(ctx.env, ctx.db), wakeQuotaWaiting(ctx.db)]);
      return quotaView(ctx.db);
    },
  ],
  // 需付費①：報價（幾支、總長度、最高金額）。srcs＝指定檔案；first＝排隊最前面的幾支
  [
    "POST",
    /^\/admin\/ai-quota\/quote$/,
    async (ctx) => {
      const s = requireSuperAdmin(ctx);
      const b = await readJson<{ srcs?: unknown; first?: unknown }>(ctx.req);
      const srcs = Array.isArray(b.srcs) ? b.srcs.filter((x): x is string => typeof x === "string").slice(0, GRANT_FILES_MAX) : undefined;
      if (!srcs?.length && !(typeof b.first === "number" && b.first >= 1)) fail(400, "bad_request", "沒有指定要做哪幾支");
      return quoteGrant(ctx.db, s.sub, srcs?.length ? { srcs } : { first: b.first as number });
    },
  ],
  // 需付費②：同意（帶著報價編號與同一個金額；伺服器核對過才生效）
  [
    "POST",
    /^\/admin\/ai-quota\/approve$/,
    async (ctx) => {
      const s = requireSuperAdmin(ctx);
      const b = await readJson<{ id?: unknown; usd?: unknown }>(ctx.req);
      const r = await approveGrant(ctx.env, ctx.db, s.sub, b);
      await audit(ctx.db, s.sub, "ai_quota.pay", "ai_grants", String(b.id), `${r.files} 支，最多 US$${Number(b.usd).toFixed(2)}`).run();
      return quotaView(ctx.db);
    },
  ],
  // 提早結束付費：沒做完的回去排隊等免費額度
  [
    "POST",
    /^\/admin\/ai-quota\/stop$/,
    async (ctx) => {
      const s = requireSuperAdmin(ctx);
      const b = await readJson<{ id?: unknown }>(ctx.req);
      if (typeof b.id === "string" && (await stopGrant(ctx.db, b.id))) await audit(ctx.db, s.sub, "ai_quota.stop", "ai_grants", b.id).run();
      return quotaView(ctx.db);
    },
  ],
];
