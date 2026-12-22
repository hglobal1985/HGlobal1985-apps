/** 功能開關的網址（杜杜龍 2026-12-13；邏輯在 core/feature-flags.ts）。讀自己的結果：任何人；管理整份清單：只有超級管理員（不開放分配）。 */
import { audit, fail, readJson, requireSuperAdmin } from "../api-core.ts";
import type { Handler } from "../api-core.ts";
import { FEATURE_FLAGS, type FeatureFlagRow } from "../contract.ts";
import { loadSkins, saveSkins } from "../core/skins.ts";
import { currentPreview } from "../preview.ts";
import { featuresFor, flagModes, forgetFlags, isFlagMode } from "../core/feature-flags.ts";

export const featureFlagRoutes: [string, RegExp, Handler][] = [
  ["GET", /^\/feature-flags$/, async (ctx) => {
    const [on, skins] = await Promise.all([featuresFor(ctx), loadSkins(ctx.db)]);
    return { on, skins };
  }],
  // 一鍵更換介面（杜杜龍 2026-12-22，docs/rules/ui-templates.md）：換模板或單一畫面的樣式，只影響長相、不動資料。
  [
    "PUT",
    /^\/admin\/ui-skins$/,
    async (ctx) => {
      const s = requireSuperAdmin(ctx);
      const skins = await saveSkins(ctx.db, await readJson(ctx.req));
      await audit(ctx.db, s.sub, "ui.skins", "setting", "ui", JSON.stringify(skins)).run();
      return { skins };
    },
  ],
  [
    "GET",
    /^\/admin\/feature-flags$/,
    async (ctx): Promise<FeatureFlagRow[]> => {
      requireSuperAdmin(ctx);
      const modes = await flagModes(ctx.db);
      return FEATURE_FLAGS.map((f) => ({ ...f, mode: modes.get(f.key)?.mode ?? "off", updatedAt: modes.get(f.key)?.at ?? null }));
    },
  ],
  // 目前的預覽版（設定 › 預覽版與功能開關 顯示用）。
  ["GET", /^\/admin\/preview-info$/, async (ctx) => (requireSuperAdmin(ctx), { preview: await currentPreview(ctx.env) })],
  [
    "PUT",
    /^\/admin\/feature-flags\/([a-z0-9_]{1,40})$/,
    async (ctx, [key]) => {
      const s = requireSuperAdmin(ctx);
      if (!FEATURE_FLAGS.some((f) => f.key === key)) fail(404, "not_found", "找不到這個功能開關");
      const { mode } = await readJson<{ mode?: unknown }>(ctx.req);
      if (!isFlagMode(mode)) fail(400, "invalid_mode", "開關狀態不正確");
      await ctx.db.batch([
        ctx.db.prepare("INSERT INTO feature_flags (key, mode, updated_by, updated_at) VALUES (?1, ?2, ?3, datetime('now')) ON CONFLICT(key) DO UPDATE SET mode = ?2, updated_by = ?3, updated_at = datetime('now')").bind(key, mode, s.sub),
        audit(ctx.db, s.sub, "feature.flag", "setting", key!, String(mode)),
      ]);
      forgetFlags();
      return { ok: true };
    },
  ],
];
