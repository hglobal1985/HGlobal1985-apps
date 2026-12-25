import { type AdminPage, REVIEWERS, SUPER } from "./def.ts";

/** 帶頭的人負責的後台頁。 */
export const leadPages: AdminPage[] = [
  { code: "why", room: "people", title: "為什麼看不到", path: "/admin/why", icon: "ph-question-fill", roles: REVIEWERS, words: "看不到 打不開 鎖住 權限 差哪一條 會員說 查", hint: "會員說「我看不到、打不開」時，選這個人和那一堂課，直接告訴你差哪一條" },
  { code: "music", room: "look", title: "背景音樂", path: "/admin/music", icon: "musical-notes", roles: SUPER, words: "音樂 聲音 歌 輪播 大小聲 靜音 上傳", hint: "逛首頁、找課時輕輕播，播影片時自動停" },
];
