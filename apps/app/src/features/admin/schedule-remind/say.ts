/** 課表提醒的說法和月份的計算（純計算，測試在 tests/admin-talk.test.ts）。 */
import type { ScheduleRemind } from "@shared/talk.ts";

/** 24 小時制的幾點 → 「早上 9 點」。 */
export const hourSay = (h: number): string => `${h < 5 ? "凌晨" : h < 12 ? "早上" : h === 12 ? "中午" : h < 18 ? "下午" : "晚上"} ${h % 12 || 12} 點`;
export const remindSay = (v: ScheduleRemind): string =>
  v.on
    ? `每個月 ${v.startDay} 號${hourSay(v.hour)}，提醒還沒上傳${v.target === "next" ? "下個月" : "這個月"}課表的中心${v.everyDays ? `；之後每 ${v.everyDays} 天再提醒一次，到上傳為止。` : "，一個月只提醒一次。"}`
    : "關著的時候不會自己提醒。";
export const shiftMonth = (ym: string, by: number): string => {
  const n = Number(ym.slice(0, 4)) * 12 + Number(ym.slice(5)) - 1 + by;
  return `${Math.floor(n / 12)}-${String((n % 12) + 1).padStart(2, "0")}`;
};
