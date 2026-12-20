/**
 * 檔案總管：誰是管理員（杜杜龍 2026-12-19）。
 * 超級管理員一律是；其他人要由超級管理員在「功能權限設定」把「檔案總管管理」（admin/files）開放成「可以用」。
 * 管理員可以上傳、改名、改品牌與誰看得到、換新版、丟回收桶、還原；一般會員只能看「自己看得到」的檔案。
 * 這個檔案不可以 import core/locker.ts（locker.ts 算權限時要用到這裡）。
 */
import { permPageOf } from "../contract/perm.ts";
import type { Ctx } from "./base.ts";
import { permLevelFor } from "./perm.ts";

export const FM_PERM_ROUTE = "admin/files";
const memo = new WeakMap<Ctx, Promise<boolean>>();
export function isFileManager(ctx: Ctx): Promise<boolean> {
  const hit = memo.get(ctx);
  if (hit) return hit;
  const p = (async () => {
    const s = ctx.session;
    if (!s) return false;
    if (s.roles.includes("super_admin")) return true;
    const page = permPageOf(FM_PERM_ROUTE);
    return !!page && (await permLevelFor(ctx, s, page).catch(() => undefined)) === "edit";
  })();
  memo.set(ctx, p);
  return p;
}
