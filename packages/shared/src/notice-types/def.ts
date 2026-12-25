/** 通知的種類。新增一律預設不寄 Email；同一件事只通知一次（用同一個 group）。 */
export type NoticeGroup = "todo" | "course" | "center" | "chat" | "comment" | "me" | "system";
export const NOTICE_GROUP_LABEL: Record<NoticeGroup, string> = { todo: "要我處理的", course: "課程與報名", center: "中心", chat: "聊天", comment: "留言與回覆", me: "我的資料", system: "系統" };
export type NoticeTypeDef = {
  label: string;
  group: NoticeGroup;
  icon: string;
  /** 手機要不要響：ring＝響、quiet＝只顯示、none＝只放在通知頁。 */
  push: "ring" | "quiet" | "none";
  /** 重要到要寄信才設 true。 */
  email?: boolean;
  /** 給管理的人的通知（一般會員看不到這種設定）。 */
  staff?: boolean;
};
