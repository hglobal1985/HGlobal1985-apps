import type { NoticeTypeDef } from "./def.ts";

/**
 * 會發的通知。代號和舊網站一樣（搬過來的舊通知才認得），哪一區都可以直接拿來用：
 *   await notify(c, { type: "order", to: 會員編號, title: "報名成功", link: "/course/…" });
 */
export const talkNotices = {
  // 要我處理的
  task: { label: "新的待辦", desc: "有新的報名要審核、留言被檢舉、食譜待審核（給負責的人；清單本身看「今天」）", group: "todo", icon: "checkbox", push: "ring", email: "daily", staff: true, hidden: true },
  // 課程與報名
  order: { label: "報名結果", desc: "報名送出、課程已開通、退回、需要補件（給報名的人）", group: "course", icon: "ticket", push: "ring", email: true },
  enroll: { label: "報名動態", desc: "有人用邀請碼加入課程（給窗口）", group: "course", icon: "person-add", push: "quiet", staff: true },
  reminder: { label: "上課提醒", desc: "明天開課（前一天晚上，不響的時間之前送出）", group: "course", icon: "alarm", push: "ring", email: true },
  course_update: { label: "課程更新", desc: "報名過的課有新章節、新影片，或日期地點改了（同一門課 6 小時內併成一則）", group: "course", icon: "refresh-circle", push: "quiet" },
  // 我訂閱的
  course_new: { label: "新課程上架", desc: "訂閱的中心、系列有新課程", group: "follow", icon: "school", push: "quiet" },
  channel_new: { label: "訂閱的頻道有新內容", desc: "訂閱的會員頻道有新的檔案（同一位 12 小時內併成一則）", group: "follow", helper: "line", icon: "cloud", push: "quiet" },
  brand_new: { label: "訂閱的品牌有新素材", desc: "檔案下載裡訂閱的品牌有新素材（同一個品牌一天一則，只通知看得到的檔案）", group: "follow", icon: "folder-open", push: "quiet" },
  sub_ok: { label: "訂閱成功", desc: "你訂閱了頻道、中心、系列、課程或品牌（同一個對象只通知一次，手機不響）", group: "follow", icon: "notifications", push: "none" },
  sub_new: { label: "有人訂閱你", desc: "有人訂閱你的頻道，或你負責的中心、系列、課程（同一個對象一天一則）", group: "follow", icon: "people", push: "quiet" },
  // 中心
  broadcast: { label: "中心課表", desc: "訂閱的中心發布每月課表、新的活動海報", group: "center", icon: "calendar", push: "quiet" },
  schedule_remind: { label: "課表上傳提醒", desc: "中心還沒上傳課表時，提醒那個中心的會長與音控", group: "center", icon: "calendar-clear", push: "quiet", email: true, staff: true },
  // 留言與回覆
  comment: { label: "留言回覆與標記", desc: "有人回覆你的留言、用 @ 標記你，或在你分享的影片留言（同一支影片一天一則）", group: "comment", helper: "comment", icon: "chatbubble-ellipses", push: "ring" },
  locker_comment: { label: "雲端檔案的留言", desc: "有人在你的檔案下面留言", group: "comment", helper: "comment", icon: "chatbubble-ellipses", push: "ring" },
  // 我的資料
  apply: { label: "申請結果", desc: "獎銜、中心、系統的申請有結果（12 小時內併成一則）", group: "me", icon: "ribbon", push: "ring", email: true },
  role: { label: "身分與職務", desc: "被指派為審核員、小編，或職務有變動", group: "me", icon: "id-card", push: "ring", email: true },
  badge: { label: "學習徽章", desc: "獲得學習徽章（一天一則，手機不響）", group: "me", icon: "medal", push: "none" },
  invite: { label: "邀請成功", desc: "朋友用你的邀請連結加入（每位朋友只通知一次）", group: "me", icon: "heart", push: "quiet" },
  recipe: { label: "食譜投稿", desc: "食譜投稿的審核結果", group: "me", icon: "restaurant", push: "quiet" },
  flower: { label: "有人送花給你", desc: "帶你的人、你帶的人送花鼓勵你", group: "me", icon: "flower", push: "quiet" },
  // 系統
  watch: { label: "主動提醒", desc: "有重複、待合併的建議，或額度快用完、同步失敗這類狀況（只給超級管理員，同一件事只通知一次）", group: "system", icon: "warning", push: "quiet", staff: true },
  system: { label: "系統", desc: "其他系統通知", group: "system", icon: "information-circle", push: "quiet" },
  // 已經不再發，只留著顯示以前的
  order_msg: { label: "報名留言", group: "comment", helper: "comment", icon: "chatbubble-ellipses", push: "none", old: true },
  pay_remind: { label: "繳費提醒", group: "course", icon: "ticket", push: "none", old: true },
  feedback: { label: "問題回報", group: "system", icon: "information-circle", push: "none", old: true },
} satisfies Record<string, NoticeTypeDef>;
