import { type LineReplies, cleanReplies } from "../line.ts";
import { CHANNEL_TUNE, LOCKER_MENU, type LockerTier, cleanMenu } from "../locker.ts";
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
  /** 每週學習報告：星期幾（1＝星期一…7＝星期日）、幾點開始寄。 */
  weekly: { on: boolean; day: number; hour: number; /** 一天最多寄幾封；沒寄完的隔天接著寄。 */ perDay: number };
};
const RULES: NoticeRules = { push: {}, mail: {}, quietFrom: 20, quietTo: 8, nightFrom: 22, digestHour: 9, todo: true, weekly: { on: true, day: 1, hour: 10, perDay: 130 } };
const rules = shape({ ...RULES, push: null, mail: null, weekly: null }, { quietFrom: [0, 23], quietTo: [0, 23], nightFrom: [0, 23], digestHour: [6, 20] });
const weekly = shape(RULES.weekly, { day: [1, 7], hour: [9, 20], perDay: [20, 2000] });

/** 課表還沒上傳時的提醒（後台「中心與活動 › 課表」）。 */
export type ScheduleRemind = { on: boolean; /** 催哪個月的課表：this＝這個月、next＝下個月。 */ target: "this" | "next"; startDay: number; /** 之後每隔幾天再提醒一次，直到上傳（0＝只提醒一次）。 */ everyDays: number; hour: number };
const REMIND: ScheduleRemind = { on: false, target: "this", startDay: 1, everyDays: 3, hour: 10 };
const remind = shape({ on: REMIND.on, startDay: REMIND.startDay, everyDays: REMIND.everyDays, hour: REMIND.hour }, { startDay: [1, 28], everyDays: [0, 31], hour: [8, 20] });

/** 聊天（後台「溝通 › 聊天」）。 */
export type ChatRules = { /** 這幾個中心的會員，「中心」那一顆膠囊一開始就顯示「會後會」（單位編號）。 */ amgUnits: string[]; /** 用自己的名義群發：這個獎銜以上（獎銜代碼）、一天最多幾次。 */ bcRank: string; bcPerDay: number };
const CHAT: ChatRules = { amgUnits: [], bcRank: "Percent_15", bcPerDay: 3 };
const chatRules = (v: unknown): ChatRules => {
  const s = obj(v);
  return {
    amgUnits: Array.isArray(s.amgUnits) ? [...new Set(s.amgUnits.filter((x): x is string => typeof x === "string" && x.length <= 64))].slice(0, 200) : [],
    bcRank: rank(s.bcRank) ? s.bcRank : CHAT.bcRank,
    bcPerDay: Math.round(number(s.bcPerDay, 1, 50, CHAT.bcPerDay)),
  };
};

/** 雲端檔案（後台「溝通 › 雲端檔案」）。 */
export type LockerSettings = {
  /** 這個獎銜以上才能用（獎銜代碼）；超級管理員、個別指定容量的都可以用。 */
  minRank: string;
  /** 每個獎銜的容量；沒列到的照達到的最高一級。0＝不限。 */
  tiers: LockerTier[];
  /** 寰宇第 1、2、3…年各多送幾 GB，累加。 */
  bonus: number[];
  fileMaxMb: number;
  menu: string[];
  /** 照片存進來時壓成什麼樣子。 */
  photo: { format: "avif" | "webp" | "jpeg"; quality: number; maxSide: number };
};
const LOCKER: LockerSettings = {
  minRank: "Percent_3",
  tiers: ([["Percent_3", 0.48828125], ["Percent_9", 1], ["Percent_12", 3], ["Percent_15", 5], ["Silver_Producer", 10], ["Gold_Producer", 15], ["Platinum", 30], ["Sapphire", 50], ["Emerald", 100], ["Diamond", 300], ["Crown_Ambassador", 1_022_976]] as const).map(([rank, gb]) => ({ rank, gb })),
  bonus: Array.from({ length: 60 }, () => 1),
  fileMaxMb: 200,
  menu: [...LOCKER_MENU],
  photo: { format: "avif", quality: 60, maxSide: 4096 },
};
const number = (v: unknown, lo: number, hi: number, def: number): number => (typeof v === "number" && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : def);
const rank = (v: unknown): v is string => typeof v === "string" && /^[\w-]{1,40}$/.test(v);
const lockerRules = (v: unknown): LockerSettings => {
  const s = obj(v);
  const p = obj(s.photo);
  const tiers = (Array.isArray(s.tiers) ? s.tiers : []).map(obj).filter((t) => rank(t.rank)).map((t) => ({ rank: t.rank as string, gb: number(t.gb, 0, 1_048_576, 0) }));
  return {
    minRank: rank(s.minRank) ? s.minRank : LOCKER.minRank,
    tiers: Array.isArray(s.tiers) ? tiers.filter((t, i) => tiers.findIndex((x) => x.rank === t.rank) === i).slice(0, 60) : LOCKER.tiers,
    bonus: Array.isArray(s.bonus) ? s.bonus.slice(0, 60).map((x) => number(x, 0, 1024, 0)) : LOCKER.bonus,
    fileMaxMb: Math.round(number(s.fileMaxMb, 1, 4096, LOCKER.fileMaxMb)),
    menu: cleanMenu(s.menu),
    photo: { format: p.format === "webp" || p.format === "jpeg" ? p.format : "avif", quality: Math.round(number(p.quality, 30, 95, LOCKER.photo.quality)), maxSide: Math.round(number(p.maxSide, 1280, 8192, LOCKER.photo.maxSide)) },
  };
};

/** 官方 LINE（後台「溝通 › LINE」）：收回的期限、改過的回覆文字。 */
export type LineSettings = { undoDays: number; replies: Partial<LineReplies> };

/** 「talk」這一區的設定（誰負責見 docs/new/07-分工.md）。 */
export const talkSettings = {
  chat: setting<ChatRules>(CHAT, chatRules),
  notices: setting<NoticeRules>(RULES, (v) => {
    const { push: _p, mail: _m, weekly: _o, ...n } = rules(v);
    return { ...n, push: picks(obj(v).push, ["ring", "quiet", "none"]), mail: picks(obj(v).mail, ["now", "daily", "off"]), weekly: weekly(obj(v).weekly) };
  }),
  locker: setting<LockerSettings>(LOCKER, lockerRules),
  line: setting<LineSettings>({ undoDays: 30, replies: {} }, (v) => ({ undoDays: Math.round(number(obj(v).undoDays, 1, 30, 30)), replies: cleanReplies(obj(v).replies) })),
  channel: setting(CHANNEL_TUNE, shape(CHANNEL_TUNE, { wLike: [0, 20], wSave: [0, 20], wDwell: [0, 20], wSkip: [0, 20], dwellSec: [1, 60], fullSec: [2, 300], skipSec: [0, 10], halfLifeDays: [1, 365], wPersonal: [0, 10], wFresh: [0, 10], freshHalfDays: [0.5, 90], wPop: [0, 10], explorePct: [0, 100], seenHours: [0, 720], maxSameOwner: [1, 10], maxSameKind: [1, 10], wKindMix: [0, 10], pageSize: [6, 30] })),
  schedule_remind: setting<ScheduleRemind>(REMIND, (v) => ({ ...remind(v), target: obj(v).target === "next" ? "next" : "this" })),
};
