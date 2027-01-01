/** 主辦單位的選單：一個系統一組，名稱寫「系統>中心」。系列和課程的編輯用同一份。 */
import { type HostUnit, hostLabel } from "@shared/where.ts";

export const hostOptions = (units: readonly HostUnit[]): { key: string; label: string; group?: string; sub?: string }[] =>
  units.map((u) => ({ key: u.id, label: hostLabel(u), ...(u.group ? { group: u.group } : {}), ...(u.whole ? { sub: "整個系統，不指定中心" } : {}) }));
export const hostSay = (units: readonly HostUnit[], h: { unit: string | null; name: string }): string => {
  const u = units.find((x) => x.id === h.unit);
  return u ? hostLabel(u) : h.name;
};
