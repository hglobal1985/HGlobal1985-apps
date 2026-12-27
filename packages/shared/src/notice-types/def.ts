/** 通知的種類。新增一律預設不寄 Email；同一件事只通知一次（用同一個 group，見 apps/learn/src/kernel/notify.ts）。 */
export type NoticeGroup = "todo" | "course" | "center" | "follow" | "chat" | "comment" | "me" | "system";
export const NOTICE_GROUP_LABEL: Record<NoticeGroup, string> = { todo: "要我處理的", course: "課程與報名", center: "中心", follow: "我訂閱的", chat: "聊天", comment: "留言與回覆", me: "我的資料", system: "系統" };
/** 聊天裡的三位 AI助理：網友留言、報名與審核、LINE。每一則通知都在剛好一位那裡看（杜杜龍 2026-12-27：鈴鐺那一頁永久移除，通知全部改放這裡）。 */
export const NOTICE_HELPERS = ["comment", "task", "line"] as const;
export type NoticeHelper = (typeof NOTICE_HELPERS)[number];
/** 手機怎麼響：ring＝馬上響（只有深夜不響）、quiet＝白天才響（晚上收到的，早上合成一則補送）、none＝手機不響，只放在 AI助理裡。 */
export type NoticePush = "ring" | "quiet" | "none";
/** 要不要寄信：now＝重要，十分鐘沒看就寄、daily＝每天早上合成一封、off＝不寄。 */
export type NoticeMail = "now" | "daily" | "off";
export type NoticeTypeDef = {
  label: string;
  group: NoticeGroup;
  icon: string;
  /** 預設怎麼響；後台可以改。寫 none 的種類固定不響，後台也改不了。 */
  push: NoticePush;
  /** 重要到要寄信才設 true；"daily"＝每天一封。後台可以改。 */
  email?: boolean | "daily";
  /** 給管理的人的通知（一般會員看不到這種設定）。 */
  staff?: boolean;
  /** 一句話說明什麼時候會收到（後台「每種通知怎麼提醒」）。 */
  desc?: string;
  /** 只拿來響手機、寄信，不出現在通知清單（待辦本身看「今天」）。 */
  hidden?: true;
  /** 已經不再發，只留著顯示以前的。 */
  old?: true;
  /** 放在哪一位 AI助理那裡：留言類寫 comment、和 LINE（雲端檔案、官方 LINE）有關的寫 line；不寫＝報名與審核，分不出來的一律放那裡。 */
  helper?: "comment" | "line";
};
export const mailOf = (d: NoticeTypeDef): NoticeMail => (d.email === "daily" ? "daily" : d.email ? "now" : "off");
