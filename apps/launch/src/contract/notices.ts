/**
 * 通知（杜杜龍 2026-12-06 全面重新規劃）：
 * - 「待辦」＝要你動手的事（審核報名、繳費、中央申請、檢舉…），不是通知，直接看資料現況，誰處理完所有人那邊都消失。
 * - 「通知」＝看看就好的消息：每則建立時就標明種類（type），每人各自一份、各自已讀；同類可合併（group_key＋cnt）。
 * - type = "task" 是「有新待辦」的推播／Email 用，不出現在通知清單。
 */
import type { NoticeCategory } from "./orders-central.ts";
import type { Order } from "./members-courses.ts";

export type NoticeType = "order" | "order_msg" | "pay_remind" | "schedule_remind" | "enroll" | "apply" | "role" | "course_new" | "course_update" | "broadcast" | "reminder" | "badge" | "recipe" | "comment" | "locker_comment" | "channel_new" | "brand_new" | "sub_ok" | "sub_new" | "invite" | "watch" | "system" | "task";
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
 * Email 寄送方式（杜杜龍 2026-12-06 第 8 題：超級管理員自訂每種通知怎麼寄）：
 * now＝每封立即寄、digest＝併入每天早上的「每日摘要」信（只寄還沒讀的）、off＝不寄 Email（只在 App 內）。
 */
export type EmailMode = "now" | "digest" | "off";
export const EMAIL_MODES: { key: EmailMode; label: string }[] = [
  { key: "now", label: "立即寄" },
  { key: "digest", label: "每天一封" },
  { key: "off", label: "不寄" },
];
export const isEmailMode = (v: unknown): v is EmailMode => v === "now" || v === "digest" || v === "off";

/**
 * 手機怎麼響（杜杜龍 2026-12-23 通知全面優化；設定在「通知寄送設定」，存在 AppSettings.pushModes）：
 * now＝重要，馬上響（只有深夜 nightFrom～quietTo 不響）；day＝一般，白天才響（quietFrom～quietTo 不響，早上一次補送）；off＝手機不響（站內照樣看得到）。
 * 聊天訊息不在這裡：有人傳訊息一律馬上響，不分時段。
 */
export type RingMode = "now" | "day" | "off";
export const RING_MODES: { key: RingMode; label: string }[] = [
  { key: "now", label: "馬上響" },
  { key: "day", label: "白天才響" },
  { key: "off", label: "不響" },
];
export const isRingMode = (v: unknown): v is RingMode => v === "now" || v === "day" || v === "off";

/**
 * 每種通知：屬於哪個分類、push＝能不能推播到手機（false＝固定不響，不能改）、ring＝手機預設怎麼響（pushModes 可改）、
 * mail＝Email 預設寄送方式（mailModes 可改；杜杜龍 2026-12-23：「不要過度打擾，只有重要的訊息才可以發 Email」，所以絕大多數是「不寄」，新增種類時也一樣預設不寄）、
 * 給超級管理員看的說明（desc）、bridge＝繳作業系統橋接用的舊分類。
 */
export const NOTICE_TYPES: Record<NoticeType, { label: string; desc: string; group: NoticeGroup; push: boolean; ring: RingMode; mail: EmailMode; bridge: NoticeCategory; /** 已經不再發的種類（只留著顯示以前的舊通知）；設定頁不列。 */ old?: true; /** 只發給管理的人；一般會員的設定頁不列。 */ staff?: true }> = {
  order: { label: "報名結果", desc: "報名送出、課程已開通、退回、需補件、撤銷（給學員）", group: "order", push: true, ring: "now", mail: "now", bridge: "review" },
  order_msg: { label: "報名留言", desc: "報名紀錄裡學員與窗口的留言", group: "order", push: true, ring: "now", mail: "off", bridge: "review", old: true },
  // 未繳費／需補件的提醒（杜杜龍 2026-12-06 第 6 題）：每筆報名只留一則，每次提醒更新它、重新標為未讀，並重新推播、寄信。
  pay_remind: { label: "繳費提醒", desc: "還沒回報繳費或需要補件時的每日提醒（給學員）", group: "order", push: true, ring: "day", mail: "off", bridge: "review", old: true },
  // 課表上傳提醒（杜杜龍 2026-12-08）：還沒上傳課表的中心，提醒該中心的會長與音控；頻率由超級管理員與總部秘書在「課表上傳進度」設定。
  schedule_remind: { label: "課表上傳提醒", desc: "中心還沒上傳這個月（或下個月）的課表時，提醒該中心的會長與音控", group: "other", push: true, ring: "day", mail: "now", bridge: "other", staff: true },
  enroll: { label: "報名動態", desc: "有人用邀請碼加入課程（給窗口）", group: "order", push: true, ring: "day", mail: "off", bridge: "review", staff: true },
  apply: { label: "申請結果", desc: "獎銜、中心、系統申請有結果", group: "other", push: true, ring: "now", mail: "now", bridge: "review" },
  role: { label: "身分與職務", desc: "被指派為審核人員、小編，或職務異動", group: "other", push: true, ring: "now", mail: "now", bridge: "review" },
  course_new: { label: "新課程上架", desc: "訂閱的中心、系列有新課程或清單", group: "course", push: true, ring: "day", mail: "off", bridge: "subscribe" },
  course_update: { label: "課程更新", desc: "已報名課程有新章節、新教材，或日期地點更新", group: "course", push: true, ring: "day", mail: "off", bridge: "subscribe" },
  // 類型代碼 broadcast 沿用（公告功能已於 2026-12-21 移除，只剩中心課表通知）。
  broadcast: { label: "中心課表", desc: "訂閱的中心發布每月課表", group: "course", push: true, ring: "day", mail: "off", bridge: "subscribe" },
  reminder: { label: "上課提醒", desc: "明天開課的提醒（前一天晚上，開始不響之前送出）", group: "course", push: true, ring: "now", mail: "now", bridge: "subscribe" },
  // 徽章每天合併一則、不推播（杜杜龍 2026-12-06 第 9 題）。
  badge: { label: "學習徽章", desc: "獲得學習徽章（每天合併一則，不推播）", group: "achievement", push: false, ring: "off", mail: "off", bridge: "achievement" },
  recipe: { label: "食譜投稿", desc: "食譜投稿的審核結果", group: "other", push: true, ring: "day", mail: "off", bridge: "other" },
  // 留言板（杜杜龍 2026-12-10）：有人回覆你的留言、或用 @ 標記你（分享者要先和會員綁定才收得到）。
  comment: { label: "留言回覆與標記", desc: "有人回覆你的留言、在留言中用 @ 標記你，或在你分享的教材留言（同一筆教材 24 小時內併成一則）", group: "course", push: true, ring: "now", mail: "off", bridge: "comment" },
  // Line儲存櫃檔案留言（杜杜龍 2026-12-12）：有人在你的儲存櫃檔案頁留言（每一則都通知上傳者）。
  locker_comment: { label: "儲存櫃檔案留言", desc: "有人在你的 Line儲存櫃檔案頁留言（每一則都通知儲存櫃主人與傳檔的人）", group: "other", push: true, ring: "now", mail: "off", bridge: "comment" },
  // 頻道訂閱（杜杜龍 2026-12-17）：你訂閱的會員頻道（＝他的 Line儲存櫃）有新內容；只在站內通知、不寄 Email。
  channel_new: { label: "訂閱的頻道有新內容", desc: "你訂閱的會員頻道（Line儲存櫃）有新內容（同一位作者 12 小時內併成一則）", group: "other", push: true, ring: "day", mail: "off", bridge: "subscribe" },
  // 檔案總管的品牌訂閱（杜杜龍 2026-12-19）：同一個品牌同一天的新素材併成一則；只通知訂閱者看得到的檔案。
  brand_new: { label: "訂閱的品牌有新素材", desc: "你在檔案下載訂閱的品牌有新素材（同一個品牌一天併成一則；只通知你看得到的檔案）", group: "other", push: true, ring: "day", mail: "off", bridge: "subscribe" },
  // 訂閱通知雙方（杜杜龍 2026-12-23）：全站每一種訂閱都走 core/sub-notice.ts。訂閱的人剛剛自己按的，手機不用響。
  sub_ok: { label: "訂閱成功", desc: "你訂閱了頻道、中心、系列、課程或檔案標籤（同一個對象只通知一次；手機不響）", group: "other", push: false, ring: "off", mail: "off", bridge: "subscribe" },
  sub_new: { label: "有人訂閱你", desc: "有人訂閱你的頻道，或你負責的中心、系列、課程（同一個對象一天併成一則；同一個人只通知一次）", group: "other", push: true, ring: "day", mail: "off", bridge: "subscribe" },
  // 邀請成功（杜杜龍 2026-12-15）：朋友用你的邀請連結註冊、存好會員資料（朋友介紹＝你）時通知你一次。
  invite: { label: "邀請成功", desc: "朋友透過你的邀請連結加入行動大學（每位朋友只通知一次）", group: "other", push: true, ring: "day", mail: "off", bridge: "other" },
  // 主動提醒（杜杜龍 2026-12-23）：只發給超級管理員；重複／合併／綁定的建議、額度用完、異常，同一件事只通知一次。
  watch: { label: "主動提醒", desc: "有重複、待合併、待綁定的建議，或 AI、音檔額度用完、同步失敗等異常（只給超級管理員；同一件事只通知一次；要通知哪些到「主動提醒」調整）", group: "other", push: true, ring: "day", mail: "off", bridge: "other", staff: true },
  system: { label: "系統", desc: "其他系統通知", group: "other", push: true, ring: "day", mail: "off", bridge: "other" },
  task: { label: "新的待辦", desc: "有新的報名要審核、留言被檢舉、食譜待審核（給窗口與總部；不在通知清單，看「待辦」）", group: "other", push: true, ring: "now", mail: "digest", bridge: "review", staff: true },
};
/** 各種通知的手機預設怎麼響。 */
export const DEFAULT_PUSH_MODES = Object.fromEntries(Object.entries(NOTICE_TYPES).map(([k, v]) => [k, v.ring])) as Record<NoticeType, RingMode>;
/** 各種通知的 Email 預設寄送方式。 */
export const DEFAULT_MAIL_MODES = Object.fromEntries(Object.entries(NOTICE_TYPES).map(([k, v]) => [k, v.mail])) as Record<NoticeType, EmailMode>;
export const isNoticeType = (v: unknown): v is NoticeType => typeof v === "string" && v in NOTICE_TYPES;

/** 通知清單的一則。count＞1＝合併了幾次（徽章、同一門課的更新）。 */
/** 留言類的通知（聊天頁「留言」分類集中顯示這幾種，「系統」分類不再重複顯示；杜杜龍 2026-12-18）。 */
export const NOTICE_COMMENT_TYPES: readonly NoticeType[] = ["comment", "locker_comment", "order_msg"];
export const isCommentNotice = (n: { type: NoticeType }): boolean => NOTICE_COMMENT_TYPES.includes(n.type);

export type Notice = { id: string; type: NoticeType; group: NoticeGroup; title: string; body: string; link: string; read: boolean; createdAt: string; count: number };

/**
 * 我的待辦：reviews＝我能審核、還沒處理的報名（含延後再審；已回報繳費的排前面）；mine＝我自己待繳費或需補件的報名；
 * comments＝（總部）被檢舉待處理的留言數；recipes＝（總部）待審核的食譜投稿。中央申請（獎銜、中心、系統）由前端另外即時向中央讀取。
 */
export type MyTasks = { reviews: Order[]; mine: Order[]; comments: number; recipes: { id: string; title: string; authorName: string }[] };

/**
 * 報名審核紀錄（杜杜龍 2026-12-22「所有審核紀錄都要保留在本畫面，照時間排序」）：聊天 › AI助理(報名與審核) 裡已處理的報名，照審核時間排。
 * result＝approved 已通過／rejected 已退回／revoked 之後移除資格。
 */
export type ReviewLogItem = { id: string; name: string; /** 申請人、課程、審核者的編號：畫面點名稱可以前往（杜杜龍 2026-12-23）；課程已刪除＝空字串。 */ memberSub: string; courses: { id: string; title: string }[]; bySub: string; titles: string[]; centerLabel: string; hglobal: boolean; result: "approved" | "rejected" | "revoked"; reason: string; byName: string; at: string };

/** 一支開了手機通知的裝置（通知設定 › 我的裝置）。id＝裝置代號（推播網址的雜湊前 16 碼，畫面用它認出「這一台」）。 */
export type PushDevice = { id: string; name: string; createdAt: string; /** 最近一次真的送達。 */ lastOkAt: string | null; /** 連續失敗次數；3 次以上＝多半已經收不到。 */ failures: number };
/** 測試通知的結果：每支裝置各自有沒有送達、沒送達的原因。 */
export type PushTestResult = { devices: number; ok: number; results: { id: string; name: string; ok: boolean; reason: string }[] };
/** 通知寄送設定頁的「最近 7 天送達狀況」。 */
export type NoticeHealth = {
  members: number;
  /** 至少有一支裝置開了通知的會員數、裝置數。 */
  withDevice: number;
  devices: number;
  days: { day: string; ok: number; fail: number; gone: number }[];
  vendors: { vendor: string; devices: number; ok: number; fail: number }[];
  mails: { kind: string; ok: number; fail: number }[];
};
/** 新消息的小查詢（App 開著時每分鐘一次）：未讀的站內通知數＋最新一則（上方橫幅用）。 */
export type NoticePulse = { n: number; last: { id: string; type: NoticeType; title: string; body: string; link: string; at: string } | null };

/** 發送紀錄（取代「已送出〇〇通知」的回報通知）：誰在什麼時候通知了多少人。 */
/** merged＝6 小時內又合併了幾次（0＝只有一次）。 */
export type NoticeLogItem = { id: string; title: string; link: string; sent: number; merged: number; createdAt: string; byName: string };
