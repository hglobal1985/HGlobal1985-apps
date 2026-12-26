import { type AdminPage, SUPER } from "./def.ts";

/** 「watch」這一區的後台頁。 */
export const watchPages: AdminPage[] = [
  { code: "reels-settings", room: "look", title: "短影音設定", path: "/admin/reels-settings", roles: SUPER, words: "短影音 幾秒 重播 自動換下一支 課表 活動海報 EDM 為你推薦 登入 重複 隨機 推薦 演算法 權重 專區輪流", hint: "一支播幾秒、隔幾支插一頁課表和海報、怎麼不重複、推薦怎麼排", icon: "ph-sliders-horizontal-fill" },
];
