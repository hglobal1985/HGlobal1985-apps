import { HEAD_LABEL } from "../gate.ts";
import { type AdminPage, HQ, SUPER } from "./def.ts";

/** 「talk」這一區的後台頁。 */
export const talkPages: AdminPage[] = [
  { code: "chat", room: "talk", title: "聊天", path: "/admin/chat", roles: SUPER, words: "秘書 寰宇總部 代表 回訊息 會後會 中心", hint: "誰可以代表寰宇總部回訊息、哪些中心顯示「會後會」", old: ["/admin/chat-secretary", "/admin/chat-amg-centers"] },
  { code: "notices", room: "talk", title: "通知設定", path: "/admin/notices", roles: SUPER, words: "推播 手機通知 Email 信 勿擾 晚上不響 學習報告 月報 送達", hint: "每一種通知會不會響、要不要寄信、有沒有送到", old: ["/admin/notice-delivery"] },
  { code: "line", room: "talk", title: "官方 LINE", path: "/admin/line", roles: SUPER, words: "LINE 綁定 誰綁了 解除 選單 自動回覆 收回 收檔 儲存櫃 小編專區", hint: "傳到官方 LINE 的東西怎麼存、怎麼回，下方選單有沒有更新", old: ["/admin/line-replies", "/admin/line-menu", "/admin/line-undo", "/admin/line-binds"] },
  { code: "locker", room: "people", title: "雲端檔案", path: "/admin/locker", roles: SUPER, words: "儲存櫃 每個人的空間 容量 獎銜 年資 上限 例外 用了多少 選單順序", hint: "誰用了多少空間、每一種獎銜有多大、個別指定容量", old: ["/admin/locker-settings", "/admin/locker-rules", "/admin/locker-quota", "/admin/locker-level-bonus", "/admin/locker-exceptions", "/admin/locker-stats"] },
  { code: "files", room: "content", title: HEAD_LABEL.files, path: "/admin/files", roles: HQ, words: "課程檔案下載 檔案庫 檔案總管 標籤 短網址 圖示 分類圖片 未分類 重複 下載次數 申請標籤 資料夾", hint: "全站檔案的標籤、短網址、下載統計、重複的檔案", old: ["/admin/file-tag-links", "/admin/file-cats", "/admin/file-formats", "/admin/tag-requests"] },
  { code: "channel", room: "look", title: HEAD_LABEL.cloud, path: "/admin/channel", roles: SUPER, words: "Line雲端頻道 動態牆 推薦 演算法 排序 儲存櫃", hint: "動態牆怎麼排：新的、熱門的、和喜好相近的各佔多少", old: ["/admin/space-settings"] },
  { code: "open-guide", room: "look", title: "LINE 引導頁", path: "/admin/open-guide", roles: SUPER, words: "內建瀏覽器 花園 走進校園 臉書 微信 瀏覽器打開 櫻桃 紫錐花 杭菊", hint: "從 LINE、臉書點連結進來時，先看到的花園；可以在這裡看三種長相" },
  { code: "watches", room: "today", title: "主動提醒", path: "/admin/watches", roles: SUPER, words: "提醒 失敗 額度 花費 重複", hint: "有狀況就通知你一次；不想收的可以關掉", old: ["/admin/owner-watch"] },
  { code: "schedule-remind", room: "places", title: "課表上傳提醒", path: "/admin/schedule-remind", roles: HQ, words: "課表 上傳 催 會長 音控", hint: "還沒上傳課表的中心，自動提醒會長和音控", old: ["/admin/schedule-reminder"] },
];
