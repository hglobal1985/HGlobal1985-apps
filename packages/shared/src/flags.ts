/**
 * 功能開關：還想先試的功能先開給自己，沒問題再開給全部的人，不好用隨時關掉（後台「開關和數字」）。
 * 伺服器和畫面讀同一份：伺服器 `flagOn(await c.settings("flags"), "代碼", c.viewer)`，畫面 `useFlag("代碼")`（@kit/session）。
 * 加一個新的：這裡加一行（還沒動過時是哪一種），名稱和說明寫在 switches.ts；確定不會再反悔了，就連同判斷一起拿掉。
 */
import { isSuper, type Viewer } from "./member.ts";

/** off＝關著、me＝只有超級管理員、all＝全部的人。 */
export type FlagMode = "off" | "me" | "all";
const DEF = {
  /** 手機 App 裡不寫金額。 */
  noPrice: "all",
  /** 短影音比例「說一句話就能改」。 */
  say: "all",
  /** 首頁「快要開始的活動」那一排：現在用不到，先關著（杜杜龍 2026-12-27：「此功能關閉，但不要移除」）。 */
  homeSoon: "off",
} satisfies Record<string, FlagMode>;
export type FlagKey = keyof typeof DEF;
export type FlagSet = Record<FlagKey, FlagMode>;
export const FLAG_KEYS = Object.keys(DEF) as FlagKey[];

export function cleanFlags(v: unknown): FlagSet {
  const s = (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
  return Object.fromEntries(FLAG_KEYS.map((k) => [k, s[k] === "off" || s[k] === "me" || s[k] === "all" ? s[k] : DEF[k]])) as FlagSet;
}
export function flagOn(set: FlagSet | undefined, key: FlagKey, v: Viewer | null | undefined): boolean {
  const mode: FlagMode = set?.[key] ?? DEF[key];
  return mode === "all" || (mode === "me" && isSuper(v));
}
