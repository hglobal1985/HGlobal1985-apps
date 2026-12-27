import { type AdminPage, REVIEWERS, SUPER } from "./def.ts";

/** 帶頭的人負責的後台頁。 */
export const leadPages: AdminPage[] = [
  {
    code: "speakers", room: "people", title: "上台的人", path: "/admin/speakers", icon: "ph-microphone-stage-fill", roles: SUPER, old: ["/admin/sharers"],
    words: "分享人 分享者 講師 主持人 人物 綁定 認人 改名 同一個人 合併 照片 大頭照 獎銜 傳統職業 職稱 問 AI", hint: "在課程裡上台分享過的每一個人：認成哪一位會員、改名字、放照片，同一個人有兩種寫法時合成一位",
  },
  { code: "why", room: "people", title: "為什麼看不到", path: "/admin/why", icon: "ph-question-fill", roles: REVIEWERS, words: "看不到 打不開 鎖住 權限 差哪一條 會員說 查", hint: "會員說「我看不到、打不開」時，選這個人和那一堂課，直接告訴你差哪一條" },
  { code: "festivals", room: "look", title: "節日佈景", path: "/admin/festivals", icon: "gift", roles: SUPER, words: "佈景 主題 布景 節日 耶誕 聖誕 春節 過年 中秋 端午 母親節 檔期 換裝 農曆 日期 期間", hint: "過節時全站自動換成那一款佈景：用哪一款、從哪一天到哪一天" },
  { code: "music", room: "look", title: "背景音樂", path: "/admin/music", icon: "musical-notes", roles: SUPER, words: "音樂 聲音 歌 輪播 大小聲 靜音 上傳", hint: "逛首頁、找課時輕輕播，播影片時自動停" },
];
