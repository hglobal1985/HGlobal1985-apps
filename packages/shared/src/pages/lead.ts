import { type AdminPage, SUPER } from "./def.ts";

/** 帶頭的人負責的後台頁。 */
export const leadPages: AdminPage[] = [
  { code: "music", room: "look", title: "背景音樂", path: "/admin/music", icon: "musical-notes", roles: SUPER, words: "音樂 聲音 歌 輪播 大小聲 靜音 上傳", hint: "逛首頁、找課時輕輕播，播影片時自動停" },
];
