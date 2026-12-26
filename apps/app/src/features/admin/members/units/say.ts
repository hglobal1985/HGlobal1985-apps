/** 一個中心或系統下面那一行寫什麼（純計算）。 */
import type { UnitView } from "@shared/id-api.ts";

export function lineOf(u: UnitView, all: readonly UnitView[]): string {
  const up = u.kind === "center" || u.kind === "group" ? all.find((x) => x.id === u.parent) : undefined;
  return [
    u.kind === "hq" ? "總部" : u.kind === "group" ? "小組" : u.hglobal ? "算寰宇" : "", up && up.kind === "system" && !up.hglobal ? up.name : "", `${u.members} 位會員`,
    u.staff ? `${u.staff} 位有職務` : "", u.names.length ? `也寫成 ${u.names.slice(0, 3).join("、")}` : "",
  ].filter(Boolean).join("・");
}
