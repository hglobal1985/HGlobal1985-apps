import { type AdminPage, SUPER } from "./def.ts";

/** 「watch」這一區的後台頁。 */
export const watchPages: AdminPage[] = [
  { code: "reels-settings", room: "look", title: "短影音設定", path: "/admin/reels-settings", roles: SUPER, words: "短影音 幾秒 重播 自動換下一支 課表 活動海報 EDM 為你推薦 登入 重複 隨機 推薦 演算法 權重 專區輪流", hint: "一支播幾秒、隔幾支插一頁課表和海報、怎麼不重複、推薦怎麼排", icon: "ph-sliders-horizontal-fill" },
  { code: "reel-films", room: "look", title: "微信影片分類", path: "/admin/reel-films", roles: SUPER, words: "短影音 微信 視頻號 分類 標籤 營養 美容 NAS 批次", hint: "微信影片在短影音放哪一類，可以一次選很多支改", icon: "ph-film-strip-fill" },
  { code: "nas", room: "system", title: "NAS 影片庫", path: "/admin/nas", roles: SUPER, words: "NAS 華芸 微信 短影音 斷線 停電 連不到 同步 硬碟 空間 垃圾桶 下架 跳過 幾秒 通知 Email", hint: "放微信影片的 NAS 好不好、多久同步一次；連不到時前台自動跳過，並通知你", icon: "ph-hard-drives-fill" },
];
