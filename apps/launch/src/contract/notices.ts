/**
 * 通知（杜杜龍 2026-12-06 全面重新規劃）：
 * - 「待辦」＝要你動手的事（審核報名、繳費、中央申請、檢舉…），不是通知，直接看資料現況，誰處理完所有人那邊都消失。
 * - 「通知」＝看看就好的消息：每則建立時就標明種類（type），每人各自一份、各自已讀；同類可合併（group_key＋cnt）。
 * - type = "task" 是「有新待辦」的推播／Email 用，不出現在通知清單。
 */
import type { NoticeCategory } from "./orders-central.ts";
import type { NoticeKind } from "./media-misc.ts";
import type { Order } from "./members-courses.ts";

export type NoticeType = "order" | "order_msg" | "pay_remind" | "enroll" | "apply" | "role" | "course_new" | "course_update" | "broadcast" | "reminder" | "badge" | "recipe" | "system" | "task";
/** 通知頁上方的分類。 */
export type NoticeGroup = "order" | "course" | "achievement" | "other";
export const NOTICE_GROUPS: { key: NoticeGroup | "all"; label: string }[] = [
  { key: "all", label: "全部" },
  { key: "order", label: "報名" },
  { key: "course", label: "課程" },
  { key: "achievement", label: "成就" },
  { key: "other", label: "其他" },
];
/**
 * 每種通知：屬於哪個分類、要不要手機推播、Email 依會員設定的哪一項（email＝舊的 Email 分項，第 3 階段改成超級管理員可設定立即／合併寄送）、
 * bridge＝繳作業系統橋接用的舊分類。
 */
export const NOTICE_TYPES: Record<NoticeType, { label: string; group: NoticeGroup; push: boolean; email: NoticeKind; bridge: NoticeCategory }> = {
  order: { label: "報名結果", group: "order", push: true, email: "paid_review", bridge: "review" },
  order_msg: { label: "報名留言", group: "order", push: true, email: "paid_review", bridge: "review" },
  // 未繳費／需補件的提醒（杜杜龍 2026-12-06 第 6 題）：每筆報名只留一則，每次提醒更新它、重新標為未讀。
  pay_remind: { label: "繳費提醒", group: "order", push: true, email: "paid_review", bridge: "review" },
  enroll: { label: "報名動態", group: "order", push: true, email: "paid_review", bridge: "review" },
  apply: { label: "申請結果", group: "other", push: true, email: "other", bridge: "review" },
  role: { label: "身分與職務", group: "other", push: true, email: "role", bridge: "review" },
  course_new: { label: "新課程上架", group: "course", push: true, email: "subscribe_new", bridge: "subscribe" },
  course_update: { label: "課程更新", group: "course", push: true, email: "course_update", bridge: "subscribe" },
  broadcast: { label: "公告與課表", group: "course", push: true, email: "broadcast", bridge: "subscribe" },
  reminder: { label: "上課提醒", group: "course", push: true, email: "reminder", bridge: "subscribe" },
  // 徽章每天合併一則、不推播（杜杜龍 2026-12-06 第 9 題）。
  badge: { label: "學習徽章", group: "achievement", push: false, email: "badge", bridge: "achievement" },
  recipe: { label: "食譜投稿", group: "other", push: true, email: "other", bridge: "other" },
  system: { label: "系統", group: "other", push: true, email: "other", bridge: "other" },
  task: { label: "新的待辦", group: "other", push: true, email: "paid_review", bridge: "review" },
};
export const isNoticeType = (v: unknown): v is NoticeType => typeof v === "string" && v in NOTICE_TYPES;

/** 通知清單的一則。count＞1＝合併了幾次（徽章、同一門課的更新）。 */
export type Notice = { id: string; type: NoticeType; group: NoticeGroup; title: string; body: string; link: string; read: boolean; createdAt: string; count: number };

/**
 * 我的待辦：reviews＝我能審核、還沒處理的報名（含延後再審；已回報繳費的排前面）；mine＝我自己待繳費或需補件的報名；
 * comments＝（總部）被檢舉待處理的留言數；recipes＝（總部）待審核的食譜投稿。中央申請（獎銜、中心、系統）由前端另外即時向中央讀取。
 */
export type MyTasks = { reviews: Order[]; mine: Order[]; comments: number; recipes: { id: string; title: string; authorName: string }[] };

/** 發送紀錄（取代「已送出〇〇通知」的回報通知）：誰在什麼時候通知了多少人。 */
/** merged＝6 小時內又合併了幾次（0＝只有一次）。 */
export type NoticeLogItem = { id: string; title: string; link: string; sent: number; merged: number; createdAt: string; byName: string };
