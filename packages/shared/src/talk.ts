/** 通知、待辦、主動提醒：前後端共用的格式（聊天在 chat.ts、雲端檔案在 space.ts）。 */
import type { Pic } from "./content.ts";
import type { NoticeGroup } from "./notice-types/def.ts";
import type { NoticeRules, ScheduleRemind } from "./settings/talk.ts";
export type { NoticeRules, ScheduleRemind } from "./settings/talk.ts";

/** 通知清單的一則。n＞1＝併了幾次（同一天的徽章、同一門課的更新）。 */
export type NoticeItem = { id: string; type: string; group: NoticeGroup; icon: string; title: string; body: string; link: string; read: boolean; n: number; at: string };
export type NoticePage = { items: NoticeItem[]; next: string | null; /** 這一位 AI助理那裡還沒看的有幾則。 */ unread: number };
/** 新消息的小查詢（App 開著時每分鐘一次）：未讀幾則、最新的一則（上方滑下來的提醒）。 */
export type NoticePulse = {
  n: number;
  /** 還沒讀的聊天訊息有幾則（自己的、總部信箱、自己中心的信箱、官方 LINE）。 */
  chat: number;
  /** 其中自己的、總部信箱的（擔任秘書才有）各幾則：即時送來新的數字時，前台直接換掉那一格，不用重問。 */
  mine: number;
  box: number;
  /** link＝點了去哪裡；那一則沒有寫的，伺服器會填它那位 AI助理的網址。 */
  last: { id: string; type: string; title: string; body: string; link: string; at: string } | null;
  /** 最新一則還沒讀的聊天：即時連線斷掉時，靠這個跳出上方的提醒。 */
  say?: { id: number; name: string; avatar: string | null; text: string; at: string } | null;
};
/** 主選單「聊天」上的數字：還沒讀的聊天＋還沒看的通知（通知都分在三位 AI助理那裡，加起來就是每一列的數字）。App、伺服器先畫的外框、手機桌面圖示都用這一支，不可以各自加。 */
export const newsOf = (p: Pick<NoticePulse, "n" | "chat">): number => p.n + p.chat;

/** 開了手機通知的一支裝置。id＝推播網址的雜湊前 16 碼（畫面用它認出「這一台」；不給推播網址本身，拿到那個網址就能亂推）。 */
export type PushDevice = { id: string; name: string; at: string; /** 最近一次真的送達。 */ okAt: string | null; /** 連續失敗 3 次以上＝多半已經收不到。 */ bad: boolean };
/** 測試通知的結果：每一支裝置各自有沒有送達、沒送達的原因。 */
export type PushTest = { devices: number; ok: number; results: { id: string; name: string; ok: boolean; reason: string }[] };
/** 會員自己的通知設定。kinds＝他收得到的通知各是怎麼提醒（設定頁列給他看；怎麼響由後台統一決定）。 */
export type NoticePrefs = {
  mail: boolean;
  weekly: boolean;
  kinds: { ring: string[]; quiet: string[]; none: string[]; mail: string[] };
  quietFrom: number;
  quietTo: number;
  nightFrom: number;
  devices: PushDevice[];
};

/** 寰宇繳作業系統的通知（即時去問，不存副本）；ok=false＝現在讀不到。 */
export type HomeworkNotices = { ok: boolean; origin: string; items: { id: string; title: string; body: string; link: string; read: boolean; at: string }[] };

/** 發送紀錄：誰在什麼時候通知了多少人。more＝6 小時內又併了幾次。 */
export type NoticeSent = { id: string; title: string; link: string; sent: number; more: number; at: string; by: string };

/** 後台：每一種通知現在的設定。fixed＝固定不響，改不了。 */
export type NoticeRuleRow = { type: string; label: string; desc: string; group: NoticeGroup; staff: boolean; push: "ring" | "quiet" | "none"; mail: "now" | "daily" | "off"; fixed: boolean };
/** 後台：最近 7 天的送達狀況。 */
export type NoticeHealth = {
  /** 開了通知的有幾位、幾支裝置。 */
  people: number;
  devices: number;
  days: { day: string; ok: number; fail: number; gone: number }[];
  vendors: { vendor: string; devices: number; ok: number; fail: number }[];
  mails: { kind: string; ok: number; fail: number }[];
};
/** 後台「通知設定」一次拿齊的內容。 */
export type NoticeAdmin = { rules: NoticeRules; ver: number; rows: NoticeRuleRow[]; health: NoticeHealth; weekly: WeeklyState };
/** 後台「課表上傳提醒」。 */
export type ScheduleRemindAdmin = { value: ScheduleRemind; ver: number; month: string; missing: { id: string; name: string; staff: string[] }[] };
export type WeeklyState = { /** 最近一次寄的是從哪一天起的七天；還沒寄過＝null。 */ week: string | null; sent: number; wait: number; /** 沒有信箱、自己關掉的。 */ skip: number; fail: number; /** 從信裡點回來的人數。 */ back: number; nextAt: string | null; /** 自己關掉學習報告的人數。 */ off: number };

/** 待辦的一顆按鈕：按了就把 body 送到 path（/api/v3 底下），不用再進那一頁。 */
export type TodoButton = { label: string; path: string; method?: "POST" | "PUT" | "DELETE"; body?: Record<string, unknown>; tone?: "main" | "no"; /** 先請他填一句話，放進 body 的這一欄。 */ ask?: { field: string; hint: string }; /** 很多件可以合成一次送：每一件的 body.ids 接在一起（一起處理時少跑很多趟）。 */ many?: true };
/** 一件要人處理的事。聊天的「AI助理」和管理中心的「今天」用同一份。 */
export type Todo = { /** 種類:編號。 */ id: string; kind: string; title: string; lines?: string[]; at: string; link?: string; buttons?: TodoButton[]; /** 要顯示頭像、名字的會員（名片編號）。 */ who?: string; /** 看圖就能決定的（課程封面、重複的影片…）。 */ pic?: Pic | null };
export type TodoGroup = { kind: string; label: string; /** 圖示名稱、顏色（登記待辦時給；不給就用預設的）。 */ icon?: string; tint?: string; n: number; items: Todo[]; /** 很多件要換一頁一起處理的：那一頁的網址（例如 28 張沒有系列的課 → 「全部內容」已經篩好）。 */ link?: string };

/** 主動提醒的一種（後台「今天」和「系統」看得到現在有幾筆、可以關掉）。 */
export type WatchItem = { kind: string; group: "decide" | "quota" | "error"; label: string; desc: string; link: string; n: number; note: string; off: boolean; checkedAt: string | null; /** 可以一鍵處理的，按鈕上的字（POST /admin/watches/種類/fix）。 */ fix?: string };
