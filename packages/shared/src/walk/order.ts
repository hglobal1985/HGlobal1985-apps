/** 報名、審核、名單、誰可以審：前後端共用的格式和文字。全站沒有繳費，只有「要不要等人審核」。 */
import type { CourseCard } from "../content.ts";

/** pending 審核中／ok 已開通／back 退回／out 通過以後又被移除。 */
export type OrderState = "pending" | "ok" | "back" | "out";
export const ORDER_LABEL: Record<OrderState, string> = { pending: "審核中", ok: "已報名", back: "已退回", out: "已移除" };
/** invite 有邀請碼／ask 指定邀請制、沒有邀請碼用申請的／batch 整個系列一起加入。 */
export type OrderVia = "" | "invite" | "ask" | "batch";
export const viaLabel = (via: OrderVia, need: boolean): string => ({ invite: "邀請碼加入", ask: "沒有邀請碼的申請", batch: "整個系列加入", "": need ? "要審核的報名" : "免費報名" })[via];

/** 退回時常用的原因：點一下就填好，也可以自己打。 */
export const BACK_QUICK = ["獎銜不符合", "查無此人，請到會員中心補填基本資料"] as const;

/** 我的一筆報名。 */
export type MyOrder = {
  id: string;
  state: OrderState;
  via: OrderVia;
  /** 報名當下的課名。 */
  title: string;
  /** 課程還在才有（時間、地點、封面都看它）。 */
  card: CourseCard | null;
  at: string;
  doneAt: string | null;
  /** 退回、移除的原因。 */
  why: string;
  /** 審核中：由誰審（最多三位的名字；空的＝總部）。 */
  desk: string[];
  /** 可不可以自己取消。 */
  cancel: boolean;
};
/** 我的報名紀錄；review＝我負責審核的還有幾筆（null＝沒有審核的工作）。 */
export type MyOrders = { items: MyOrder[]; review: number | null };
export type OrderEvent = { what: "send" | OrderState; by: string; title: string; text: string; at: string };
/** 一個人的臉：名單、審核、指定審核人都用。 */
export type Face = { id: string; name: string; avatar: string | null; rank: string; center: string };
/** 審核的人看到的一筆。 */
export type ReviewRow = {
  id: string;
  state: OrderState;
  via: OrderVia;
  need: boolean;
  who: Face;
  /** 上手白金、上手鑽石（審核時對人用；「暫時讀不到」不等於沒有）。 */
  up: string;
  course: string;
  title: string;
  path: string | null;
  at: string;
  doneAt: string | null;
  why: string;
  /** 誰審的；系統直接開通的是空白。 */
  by: string;
};
export type ReviewPage = { items: ReviewRow[]; next: string | null; /** 現在還有幾筆要審。 */ wait: number };
/** 打開一筆報名：本人看自己的，審核的人看學員的。 */
export type OrderPage = { order: MyOrder; events: OrderEvent[]; /** 看的人可以審這一筆（不是本人時會有 who）。 */ review: boolean; who: Face | null; up: string };

/** 報名頁（/course/:id/join）。 */
export type JoinPage = {
  card: CourseCard;
  about: string;
  /** 按鈕能不能按；不能按時 text 寫原因。 */
  can: boolean;
  text: string;
  /** 送出後要等人審核。 */
  review: boolean;
  /** 有邀請碼的人輸入以後當下開通。 */
  code: boolean;
  /** 誰負責審（最多三位的名字；空的＝總部）。 */
  desk: string[];
  /** 他最近一次的報名。 */
  order: MyOrder | null;
};
/** 報名的結果。already＝早就報過了（網路慢、連按兩下），畫面一樣當作成功。 */
export type JoinResult = { order: MyOrder; already: boolean; undo: { id: string; label: string } | null };

/** 報名名單的一列；不用報名的課是訂閱的人（state、via 是空的）。 */
export type RosterRow = { order: string | null; who: Face; state: OrderState | null; via: OrderVia; need: boolean; at: string };
export type RosterPage = {
  /** orders＝報名名單；follows＝訂閱名單（不用報名的課）。 */
  kind: "orders" | "follows";
  title: string;
  path: string;
  items: RosterRow[];
  next: string | null;
  n: { all: number; ok: number; pending: number; invite: number };
  /** 可以移除資格。 */
  remove: boolean;
};

/** 誰固定負責審哪些人的報名：這個中心的人、這位上手的整個團隊。每一組可以好幾位。 */
export type ReviewRuleKind = "center" | "team";
export const RULE_LABEL: Record<ReviewRuleKind, string> = { center: "這個中心的人", team: "這位的整個團隊" };
export type ReviewRule = { kind: ReviewRuleKind; target: { id: string; name: string; avatar: string | null }; people: Face[] };

/** 邀請當這一堂的幫手。 */
export type HelperInvite = { course: string; title: string; path: string; by: string; review: boolean; edit: boolean; until: string; /** open 可以接受／mine 自己接受過／used 別人用掉了／late 超過時間。 */ state: "open" | "mine" | "used" | "late" };
/** 幫手可以做什麼：「審核報名、上傳和編輯教材」。 */
export const helperWork = (x: { review: boolean; edit: boolean }): string => [x.review && "審核報名", x.edit && "上傳和編輯教材"].filter(Boolean).join("、");

/** 報名統計。 */
export type RegStats = {
  from: string;
  total: { orders: number; people: number; ok: number; pending: number; back: number };
  months: { month: string; n: number; ok: number }[];
  units: { id: string | null; name: string; n: number; people: number }[];
  courses: { id: string; title: string; path: string | null; n: number; ok: number; pending: number }[];
  series: { id: string | null; name: string; n: number }[];
  ways: { label: string; n: number }[];
  weekdays: number[];
  hours: number[];
};
