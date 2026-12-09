/**
 * 功能權限模組的網址（杜杜龍 2026-12-10；規則與把關在 core/perm.ts、資料格式在 contract/perm.ts）。
 * 只有超級管理員可以讀寫整份規則（這兩個網址不登記在任何頁面底下，永遠不會被開放給別人）；其他人只從 GET /me 拿到「自己的結果」。
 */
import { applyPermPatch, audit, loadPermRules, readJson, requireSuperAdmin, savePermRules } from "../api-core.ts";
import type { Handler } from "../api-core.ts";
import type { PermAdminView, PermPatch } from "../contract.ts";
import { loadConfig } from "../ui-config.ts";

export const permRoutes: [string, RegExp, Handler][] = [
  [
    "GET",
    /^\/admin\/perms$/,
    async (ctx): Promise<PermAdminView> => {
      requireSuperAdmin(ctx);
      return { rules: await loadPermRules(ctx.db), statsRoles: (await loadConfig(ctx.db)).statsRoles };
    },
  ],
  [
    "PUT",
    /^\/admin\/perms$/,
    async (ctx): Promise<PermAdminView> => {
      const s = requireSuperAdmin(ctx);
      const patch = await readJson<PermPatch>(ctx.req);
      const { statsRoles } = await loadConfig(ctx.db);
      const next = applyPermPatch(await loadPermRules(ctx.db), patch, statsRoles);
      await savePermRules(ctx.db, next);
      const what = "reset" in patch ? "reset" : "page" in patch ? `page:${patch.page}` : `hide:${String(patch.hide).slice(0, 160)}`;
      const detail = "reset" in patch ? "" : JSON.stringify("page" in patch ? patch.set : patch.who).slice(0, 900);
      await audit(ctx.db, s.sub, "perm.update", "setting", what.slice(0, 200), detail).run();
      return { rules: next, statsRoles };
    },
  ],
];
