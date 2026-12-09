import type { Member } from "@/api/client";
import { permPageOf, type PermLevel } from "../../../../launch/src/contract/perm.ts";

/**
 * 功能權限模組（杜杜龍 2026-12-10）：前端判斷「這個人能不能用這個設定功能頁」的唯一入口。
 * builtin＝這一頁原本內建的規則（例如「是不是超級管理員」）；超級管理員分配的權限（member.perm，後端 GET /me 算好帶回來）疊在它上面：
 * 關閉 → 一律不能用；開放型頁面被設成只能看／可以用 → 可以用；限制型頁面 → 仍要先符合內建規則。沒有設定＝照內建規則。
 * **設定功能頁的身分判斷一律用它**（不要再直接寫 `titles.includes("超級管理員")`）；伺服器每個請求仍會再檢查一次。
 */
export function pageLevel(member: Member | null | undefined, route: string): PermLevel | undefined {
  const page = permPageOf(route);
  // 鎖住的頁面（備份還原、職務指派…）永遠照內建規則，不看分配的權限。
  return page && page.kind !== "locked" ? member?.perm?.pages[page.route] : undefined;
}
export function canUsePage(member: Member | null | undefined, route: string, builtin: boolean): boolean {
  const lv = pageLevel(member, route);
  if (!lv) return builtin;
  if (lv === "none") return false;
  return permPageOf(route)!.kind === "open" ? true : builtin;
}
/** 最常見的情況：這一頁內建只有超級管理員能用。 */
export const canUseSuperPage = (member: Member | null | undefined, route: string): boolean => canUsePage(member, route, !!member?.titles.includes("超級管理員"));
