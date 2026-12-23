/**
 * 非寰宇可用內容（杜杜龍 2026-12-16）：訪客與不是寰宇夥伴的會員，只能播放／下載／放大看
 * 「主辦單位、專區、系列」符合設定（設定 › 非寰宇可瀏覽內容）的課程；其餘內容看得到標題與課程頁，但一律鎖住並寫原因。
 * 規則在獎銜、報名之上（可以看的內容仍照課程自己的獎銜與報名規則）。超級管理員、寰宇夥伴、課程管理者、本人分享的課不受限。
 */
import { type ContentGate, GATE_GUEST_TEXT, GATE_MEMBER_TEXT, UPGRADING_MSG, zoneOf } from "../contract.ts";
import { loadConfig } from "../ui-config.ts";
import type { Ctx, Session } from "./base.ts";

export type GateRow = { host_unit?: string | null; zone?: string | null; is_list?: number | null; series?: string | null };
const norm = (x: string) => x.normalize("NFKC").replace(/\s+/g, "").toLowerCase();
const parts = (v: string | null | undefined) => (v ?? "").split(/[、,，;；\n]+/).map(norm).filter(Boolean);

/** 這門課在不在「非寰宇也能用」的範圍內。 */
export function gateAllows(row: GateRow, g: ContentGate): boolean {
  if (!g.on) return true;
  const hosts = new Set(g.hosts.map(norm));
  if (parts(row.host_unit).some((h) => hosts.has(h))) return true;
  if (g.zones.includes(zoneOf(row.zone, row.is_list === 1))) return true;
  const series = new Set(g.series.map(norm));
  return !!row.series && series.has(norm(row.series));
}
/** 這個人受不受限制：訪客、或登入但不是寰宇夥伴（超級管理員除外）。 */
export const gated = (s: Session | null): boolean => !s || (!s.hglobal && s.role !== "admin");
/** 鎖住時給畫面的原因（一行）。會員中心沒有回答、還不知道他是不是寰宇夥伴時，不可以說他不是。 */
export const gateText = (s: Session | null): string => (s ? (s.blank ? UPGRADING_MSG : GATE_MEMBER_TEXT) : GATE_GUEST_TEXT);
/** 非寰宇鎖住的原因；不受限回 null。exempt＝管理者、本人分享等例外。 */
export function gateLinesOf(s: Session | null, row: GateRow, g: ContentGate | undefined, exempt = false): string[] | null {
  if (!g || exempt || !gated(s) || gateAllows(row, g)) return null;
  return [gateText(s)];
}
/** 讀設定並放在 ctx 上（同一個請求只讀一次；summarize 是同步的，要先放好）。 */
export async function loadGate(ctx: Ctx): Promise<ContentGate> {
  if (!ctx.gate) ctx.gate = (await loadConfig(ctx.db)).app.contentGate;
  return ctx.gate;
}
