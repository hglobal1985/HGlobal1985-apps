import type { NoticeMail, NoticePush } from "../notice-types/def.ts";
import { setting, shape } from "./def.ts";

const obj = (v: unknown): Record<string, unknown> => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
/** 每一種通知各選一種：只留認得的值。 */
const picks = <T extends string>(v: unknown, ok: readonly T[]): Record<string, T> => Object.fromEntries(Object.entries(obj(v)).filter((x): x is [string, T] => /^[a-z_]{2,40}$/.test(x[0]) && (ok as readonly unknown[]).includes(x[1])));

/** 通知怎麼響、要不要寄信、什麼時候不打擾（後台「溝通 › 通知」）。時間都是台灣的幾點。 */
export type NoticeRules = {
  /** 只存和預設不一樣的種類（預設寫在 notice-types/）。 */
  push: Record<string, NoticePush>;
  mail: Record<string, NoticeMail>;
  /** 一般的通知幾點起不響、幾點恢復；兩個一樣＝整天都可以響。 */
  quietFrom: number;
  quietTo: number;
  /** 重要的通知幾點起不響（到 quietTo 為止）。 */
  nightFrom: number;
  /** 每天早上幾點半：待辦提醒、每天一封的信。 */
  digestHour: number;
  /** 待辦放超過一天沒處理，要不要提醒。 */
  todo: boolean;
  /** 每月學習報告：幾號幾點開始寄。 */
  monthly: { on: boolean; day: number; hour: number };
};
const RULES: NoticeRules = { push: {}, mail: {}, quietFrom: 20, quietTo: 8, nightFrom: 22, digestHour: 9, todo: true, monthly: { on: true, day: 1, hour: 10 } };
const rules = shape({ ...RULES, push: null, mail: null, monthly: null }, { quietFrom: [0, 23], quietTo: [0, 23], nightFrom: [0, 23], digestHour: [6, 20] });
const monthly = shape(RULES.monthly, { day: [1, 28], hour: [9, 20] });

/** 課表還沒上傳時的提醒（後台「中心與活動 › 課表」）。 */
export type ScheduleRemind = { on: boolean; /** 催哪個月的課表：this＝這個月、next＝下個月。 */ target: "this" | "next"; startDay: number; /** 之後每隔幾天再提醒一次，直到上傳（0＝只提醒一次）。 */ everyDays: number; hour: number };
const REMIND: ScheduleRemind = { on: false, target: "this", startDay: 1, everyDays: 3, hour: 10 };
const remind = shape({ on: REMIND.on, startDay: REMIND.startDay, everyDays: REMIND.everyDays, hour: REMIND.hour }, { startDay: [1, 28], everyDays: [0, 31], hour: [8, 20] });

/** 聊天（後台「溝通 › 聊天」）。 */
export type ChatRules = { /** 這幾個中心的會員，「中心」那一顆膠囊一開始就顯示「會後會」（單位編號）。 */ amgUnits: string[] };

/** 「talk」這一區的設定（誰負責見 docs/new/07-分工.md）。 */
export const talkSettings = {
  chat: setting<ChatRules>({ amgUnits: [] }, (v) => ({ amgUnits: Array.isArray(obj(v).amgUnits) ? [...new Set((obj(v).amgUnits as unknown[]).filter((x): x is string => typeof x === "string" && x.length <= 64))].slice(0, 200) : [] })),
  notices: setting<NoticeRules>(RULES, (v) => {
    const { push: _p, mail: _m, monthly: _o, ...n } = rules(v);
    return { ...n, push: picks(obj(v).push, ["ring", "quiet", "none"]), mail: picks(obj(v).mail, ["now", "daily", "off"]), monthly: monthly(obj(v).monthly) };
  }),
  schedule_remind: setting<ScheduleRemind>(REMIND, (v) => ({ ...remind(v), target: obj(v).target === "next" ? "next" : "this" })),
};
