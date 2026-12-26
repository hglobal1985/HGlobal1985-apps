import { type AdminPage, HQ, SUPER } from "./def.ts";

/** 「walk」這一區的後台頁。 */
export const walkPages: AdminPage[] = [
  { code: "schedules", room: "places", title: "課表", path: "/admin/schedules", roles: HQ, words: "課表 上傳 進度 哪些中心 還沒 歷年", hint: "每個中心每個月有沒有上傳課表", icon: "ph-calendar", old: ["/admin/schedule-progress"] },
  { code: "parking", room: "places", title: "停車場清單", path: "/admin/parking", roles: HQ, words: "停車 停車場 共用 地圖", hint: "好幾個中心共用的停車場，改一次大家一起變", icon: "ph-car", old: ["/admin/parking-lists"] },
  { code: "review-rules", room: "places", title: "誰審核報名", path: "/admin/review-rules", roles: HQ, words: "報名 審核 人員 指定 中心 上手 團隊 幫手", hint: "指定誰負責審哪個中心、哪位上手團隊的報名", icon: "ph-user-check", old: ["/admin/reviewer-rules"] },
  { code: "reg-stats", room: "data", title: "報名統計", path: "/admin/reg-stats", roles: HQ, words: "報名 人數 統計 中心 課程 月份 系列", hint: "哪個中心、哪門課、哪個月有多少人報名", icon: "ph-ticket" },
  { code: "albums", room: "content", title: "中心照片與相簿", path: "/admin/albums", roles: SUPER, words: "相簿 照片 分類 順序 封面 幾秒 短片 上限", hint: "相簿有哪幾類、照什麼順序；封面照片幾秒換下一張；短片多長多大", icon: "ph-images", old: ["/admin/albums"] },
  { code: "list-backdrops", room: "content", title: "清單封面底圖", path: "/admin/list-backdrops", roles: HQ, words: "我的最愛 清單 封面 底圖 圖片", hint: "會員做清單封面時可以挑的圖", icon: "ph-image", old: ["/admin/list-cover-bgs"] },
  { code: "list-limits", room: "look", title: "清單份數", path: "/admin/list-limits", roles: SUPER, words: "我的最愛 清單 數量 上限 解鎖 徽章", hint: "每人可以建立幾份清單，拿到哪些徽章可以多幾份", icon: "ph-list-plus", old: ["/admin/list-unlocks"] },
  { code: "center-tabs", room: "look", title: "中心頁分頁", path: "/admin/center-tabs", roles: SUPER, words: "中心 分頁 課表 EDM 重播 附件 相簿 順序 名稱", hint: "中心頁上面幾個分頁的名字、順序、要不要顯示", icon: "ph-rows" },
  { code: "heads", room: "look", title: "找課的標題列", path: "/admin/heads", roles: SUPER, words: "找課 標題 順序 名稱 色帶 分區 首頁", hint: "找課頁和首頁捷徑有哪幾列、叫什麼、照什麼順序", icon: "ph-list" },
  { code: "cards", room: "look", title: "課程卡的標記和順序", path: "/admin/cards", roles: SUPER, words: "緞帶 標記 已聽完 倒數 進行中 已結束 系列 卡片 順序 排序 品牌", hint: "卡片左上角、右上角的小標寫什麼，系列和品牌照什麼順序排", icon: "ph-bookmark-simple", old: ["/admin/list-rules"] },
  { code: "me-tiles", room: "look", title: "「我的」的格子", path: "/admin/me-tiles", roles: SUPER, words: "我的 功能 格子 快捷 按鈕 順序 身分 訪客", hint: "每一種身分在「我的」最上面看到哪四格、其他照什麼順序", icon: "ph-squares-four" },
  { code: "tasks", room: "look", title: "三件小事", path: "/admin/tasks", roles: HQ, words: "任務 每天 小事 目標 分鐘 預覽 澆水", hint: "每位會員每天看到哪幾件事、給誰看、什麼時候出現", icon: "ph-check-circle" },
  { code: "badges", room: "look", title: "學習成就與徽章", path: "/admin/badges", roles: HQ, words: "徽章 成就 任務 條件 解鎖 抽選 影片", hint: "做到什麼可以拿到哪一枚徽章", icon: "ph-medal", old: ["/admin/achievements"] },
  { code: "rank", room: "look", title: "排行榜", path: "/admin/rank", roles: SUPER, words: "排行 名次 學習時數 中心 平均", hint: "要不要開、列前幾名、幾人以上的中心才排平均", icon: "ph-trophy" },
  { code: "search", room: "system", title: "搜尋", path: "/admin/search", roles: SUPER, words: "搜尋 關聯詞 同音 錯字 相似度 門檻 找不到 標籤 試搜尋", hint: "關聯詞、大家在找什麼、每一個門檻、試搜尋", icon: "ph-magnifying-glass", old: ["/admin/search-settings", "/admin/synonyms"] },
];
