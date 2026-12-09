import { useSyncExternalStore } from "react";
import { api } from "@/api/client";
import type { PermPoint } from "@/lib/perm-point";
import { emptyPermRules, type MemberPerm, type PermAdminView, type PermPatch, type PermRules } from "./contract";

/**
 * 功能權限模組的畫面狀態（杜杜龍 2026-12-10）：全站只有一份，放在模組裡（上方工具列、頁面裡的共用元件、權限面板分屬不同的畫面區塊，靠它互通）。
 * - editing：正在編輯權限的頁面路由（同一時間只有一頁）；rules：整份規則（進入編輯模式時向伺服器讀，只有超級管理員讀得到）。
 * - mine／hidden：登入者自己的權限結果（GET /me 帶回來的 member.perm），決定哪些元素不畫。
 * - sheets：目前疊著的權限面板（只畫最上面那一個；關掉就回到下一個）。
 */
export type PermSheet =
  | { type: "page"; route: string }
  | { type: "points"; route: string; title: string; points: PermPoint[] }
  | { type: "point"; route: string; point: PermPoint }
  | { type: "ask"; route: string; point: PermPoint; run: (() => void) | undefined };
export type PermState = { editing: string | null; rules: PermRules; statsRoles: string[]; loading: boolean; error: string | null; mine: MemberPerm | null; hidden: Set<string>; sheets: PermSheet[] };

let st: PermState = { editing: null, rules: emptyPermRules(), statsRoles: [], loading: false, error: null, mine: null, hidden: new Set(), sheets: [] };
let ver = 0;
const subs = new Set<() => void>();
const set = (patch: Partial<PermState>) => {
  st = { ...st, ...patch };
  ver++;
  subs.forEach((f) => f());
};
export const permSubscribe = (cb: () => void) => {
  subs.add(cb);
  return () => void subs.delete(cb);
};
export const permVersion = () => ver;
export const permState = () => st;
export function usePermState(): PermState {
  useSyncExternalStore(permSubscribe, permVersion, () => 0);
  return st;
}

/** 登入者自己的權限結果（登入、重新整理會員資料時更新）。 */
export function setMine(mine: MemberPerm | null): void {
  // 內容沒變就不動（會員資料每次重新整理都是新物件，不要害所有元件白白重畫）。
  if ((!mine && !st.mine) || JSON.stringify(mine) === JSON.stringify(st.mine)) return;
  set({ mine, hidden: new Set(mine?.hidden ?? []) });
}

const take = (v: PermAdminView) => set({ rules: v.rules, statsRoles: v.statsRoles, loading: false, error: null });

/** 讀整份規則（只有超級管理員讀得到）。 */
export async function loadRules(): Promise<void> {
  set({ loading: true, error: null });
  try {
    take(await api<PermAdminView>("GET", "/admin/perms"));
  } catch (e) {
    set({ loading: false, error: e instanceof Error ? e.message : "讀取失敗" });
  }
}
/** 進入某一頁的權限編輯模式。 */
export function startEdit(route: string): void {
  set({ editing: route, sheets: [] });
  void loadRules();
}
export function stopEdit(): void {
  if (st.editing || st.sheets.length) set({ editing: null, sheets: [] });
}
export const openSheet = (s: PermSheet) => set({ sheets: [...st.sheets, s] });
/** 把最上面的面板換成另一個（例如「這是按鈕」→「設定誰看得到」）。 */
export const swapSheet = (s: PermSheet) => set({ sheets: [...st.sheets.slice(0, -1), s] });
export const closeSheet = () => set({ sheets: st.sheets.slice(0, -1) });
/** 存一筆修改（一次改一個點），成功後整份規則換成伺服器回來的。失敗會丟出錯誤給面板顯示。 */
export async function savePatch(patch: PermPatch): Promise<void> {
  take(await api<PermAdminView>("PUT", "/admin/perms", patch));
}
