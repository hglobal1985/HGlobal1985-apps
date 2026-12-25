import { type AdminPage, HQ, SUPER } from "./def.ts";

/** 「talk」這一區的後台頁。 */
export const talkPages: AdminPage[] = [
<<<<<<< HEAD
  { code: "chat", room: "talk", title: "聊天", path: "/admin/chat", roles: SUPER, words: "秘書 寰宇總部 代表 回訊息 會後會 中心", hint: "誰可以代表寰宇總部回訊息、哪些中心顯示「會後會」", old: ["/admin/chat-secretary", "/admin/chat-amg-centers"] },
  { code: "notices", room: "talk", title: "通知設定", path: "/admin/notices", roles: SUPER, words: "推播 手機通知 Email 信 勿擾 晚上不響 學習報告 月報 送達", hint: "每一種通知會不會響、要不要寄信、有沒有送到", old: ["admin/notice-delivery"] },
  { code: "watches", room: "today", title: "主動提醒", path: "/admin/watches", roles: SUPER, words: "提醒 失敗 額度 花費 重複", hint: "有狀況就通知你一次；不想收的可以關掉", old: ["admin/owner-watch"] },
  { code: "schedule-remind", room: "places", title: "課表上傳提醒", path: "/admin/schedule-remind", roles: HQ, words: "課表 上傳 催 會長 音控", hint: "還沒上傳課表的中心，自動提醒會長和音控", old: ["admin/schedule-reminder"] },
=======
  { code: "notices", room: "talk", title: "通知設定", path: "/admin/notices", roles: SUPER, words: "推播 手機通知 Email 信 勿擾 晚上不響 學習報告 月報 送達", hint: "每一種通知會不會響、要不要寄信、有沒有送到", old: ["/admin/notice-delivery"] },
  { code: "watches", room: "today", title: "主動提醒", path: "/admin/watches", roles: SUPER, words: "提醒 失敗 額度 花費 重複", hint: "有狀況就通知你一次；不想收的可以關掉", old: ["/admin/owner-watch"] },
  { code: "schedule-remind", room: "places", title: "課表上傳提醒", path: "/admin/schedule-remind", roles: HQ, words: "課表 上傳 催 會長 音控", hint: "還沒上傳課表的中心，自動提醒會長和音控", old: ["/admin/schedule-reminder"] },
>>>>>>> claude/intelligent-cannon-ra4w6c
];
