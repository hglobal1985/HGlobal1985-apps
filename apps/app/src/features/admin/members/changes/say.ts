/** 紀錄上的字（純計算）。 */
import type { Change } from "@shared/id-api.ts";
import { twDay } from "@shared/time.ts";

/** 改到誰：一兩位寫名字，再多寫幾位。 */
export function whoSay(x: Pick<Change, "members" | "people">): string {
  const names = x.members.slice(0, 2).map((m) => m.name).join("、");
  return x.people > 2 ? `${names}等 ${x.people} 位` : names;
}
/** 退回以後說一聲：後來又改過的會留著，不蓋掉。 */
export const backSay = (r: { back: number; kept: number }): string => (r.kept ? `退回了，有 ${r.kept} 項後來又改過，留著新的` : r.back ? "退回了" : "後來都改過了，沒有東西要退回");

/** 照日期分段：每一天前面多一列日期。 */
export function byDay<T extends { at: string; batch: string }>(items: readonly T[]): { key: string; day?: string; row?: T }[] {
  return items.flatMap((r, i) => {
    const day = twDay(Date.parse(r.at));
    const same = i > 0 && twDay(Date.parse(items[i - 1]!.at)) === day;
    return [...(same ? [] : [{ key: `d${day}`, day }]), { key: r.batch, row: r }];
  });
}
