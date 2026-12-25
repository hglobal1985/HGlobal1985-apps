import { type AdminPage, HQ, SUPER } from "./def.ts";

/** 「walk」這一區的後台頁。 */
export const walkPages: AdminPage[] = [
  { code: "schedules", room: "places", title: "課表", path: "/admin/schedules", roles: HQ, words: "課表 上傳 進度 哪些中心 還沒 歷年", hint: "每個中心每個月有沒有上傳課表", icon: "ph-calendar", old: ["/admin/schedule-progress"] },
  { code: "parking", room: "places", title: "停車場清單", path: "/admin/parking", roles: HQ, words: "停車 停車場 共用 地圖", hint: "好幾個中心共用的停車場，改一次大家一起變", icon: "ph-car", old: ["/admin/parking-lists"] },
  { code: "center-tabs", room: "look", title: "中心頁分頁", path: "/admin/center-tabs", roles: SUPER, words: "中心 分頁 課表 EDM 重播 附件 相簿 順序 名稱", hint: "中心頁上面幾個分頁的名字、順序、要不要顯示", icon: "ph-rows" },
];
