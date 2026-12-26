/** 三件小事的每一件，用一句話說清楚「給誰看、什麼時候出現」。 */
import { KIND_LABEL, ROLE_LABEL } from "@shared/member.ts";
import { dayText } from "@shared/time.ts";
import type { Task, TaskOptions, TaskWhen, TaskWho } from "@shared/walk/task.ts";

export const WEEK = ["日", "一", "二", "三", "四", "五", "六"];
export function whoSay(w: TaskWho, o: Pick<TaskOptions, "ranks" | "units">): string {
  const rank = (code: string) => o.ranks.find((r) => r.code === code)?.name ?? code;
  const parts = [w.kinds.length && w.kinds.length < 3 ? w.kinds.map((k) => KIND_LABEL[k]).join("、") : ""];
  if (w.min && w.max) parts.push(w.min === w.max ? rank(w.min) : `${rank(w.min)}到${rank(w.max)}`);
  else if (w.min) parts.push(`${rank(w.min)}以上`);
  else if (w.max) parts.push(`${rank(w.max)}以下`);
  if (w.units.length) parts.push(w.units.length > 2 ? `${w.units.length} 個中心` : w.units.map((u) => o.units.find((x) => x.id === u)?.name ?? "（已停用的中心）").join("、"));
  if (w.roles.length) parts.push(w.roles.map((r) => ROLE_LABEL[r]).join("、"));
  return parts.filter(Boolean).join("・") || "每一位會員";
}
export function whenSay(w: TaskWhen): string {
  if (w.on === "week") return w.days.length && w.days.length < 7 ? `每星期${w.days.map((d) => WEEK[d]).join("、")}` : "每天";
  if (w.on === "event") return w.before ? `活動前 ${w.before} 天` : "活動當天";
  if (w.on === "range") return w.from && w.to ? `${dayText(w.from)}～${dayText(w.to)}` : w.from ? `${dayText(w.from)} 開始` : w.to ? `到 ${dayText(w.to)}` : "每天";
  return "每天";
}
export const taskSay = (t: Task, o: Pick<TaskOptions, "ranks" | "units">): string => [whoSay(t.who, o), whenSay(t.when), t.pin ? "固定出現" : ""].filter(Boolean).join("・");
