import { type AdminPage, CENTER_STAFF, HQ, SUPER } from "./def.ts";

/** 「admin」這一區的後台頁。房間裡的順序就是這裡的順序。 */
export const adminPages: AdminPage[] = [
  { code: "today", room: "today", title: "今天要處理", path: "/admin", roles: CENTER_STAFF, words: "待辦 審核 報名 決定 通過 退回", hint: "要你決定的都排在這裡：左右滑，或按下面兩顆按鈕。處理完就沒有了。" },
  { code: "audience", room: "people", title: "四種身分看得到什麼", path: "/admin/audience", roles: SUPER, words: "身分 事業經營者 消費者 非安麗 無安麗會員 公開免登入 沒登入 訪客 看得到 看不到 非寰宇可瀏覽內容 短影音推薦 百格 比例 分色", hint: "先選一種身分，決定他看得到哪些、短影音多推什麼。按發布才生效，之後可以還原到任何一次。", old: ["/admin/content-gate", "/admin/reels-rec", "/admin/reels-tune"] },
  { code: "words", room: "people", title: "影片的關鍵字", path: "/admin/words", roles: SUPER, words: "標籤 主題 AI 讀 詞庫 字典 留用 不要 併成 同義 短影音 重新抓", hint: "AI 從影片讀出在講什麼，短影音照這個多推、少推。不看也會用；意思一樣的可以併在一起，不對的按「不要」。" },
  { code: "library", room: "content", title: "全部內容", path: "/admin/content", icon: "ph-stack-fill", roles: CENTER_STAFF, words: "課程 影片 短影音 聲音 檔案 相簿 活動 清單 多選 批次 整批 一次改 誰能看 標籤 分類 品牌 搬 移到 上架 下架 封存 教材", hint: "全站的課程、影片、檔案都在這裡。勾幾個，下面就出現「移到、誰能看、標籤、上下架」，一次改好；改錯了五秒內可以復原，之後也能到那一門課的「舊版本」換回來。" },
  { code: "terms", room: "content", title: "分類、系列、場地", path: "/admin/terms", icon: "ph-tag-fill", roles: SUPER, old: ["/admin/keywords"], words: "關鍵字管理 分類 系列 場地 地點 改名 合併 併在一起 刪掉 標籤", hint: "全站一起改名字：每一門課上的都會跟著換；也看得到哪些課在用。" },
  { code: "share", room: "talk", title: "分享文字", path: "/admin/share", roles: SUPER, words: "分享預設值 LINE 預覽 複製 課程網址 食譜網址 開頭", hint: "會員按「分享」時帶出去的那幾行字，改了馬上生效。", old: ["/admin/share-defaults"] },
  { code: "quotes", room: "talk", title: "學習金句", path: "/admin/quotes", roles: HQ, words: "金句 一句話 首頁輪播 預覽卡", hint: "出現在首頁，和 LINE 分享卡片的第二行。", old: ["/admin/quotes"] },
  { code: "stats", room: "data", title: "全站統計", path: "/admin/stats", icon: "ph-chart-line-up-fill", roles: HQ, words: "總覽 人數 今天幾個人 流量 使用 裝置 iPhone 安卓 時段 幾點 來源 LINE 國家 觀看 按讚 訂閱 留言 報名 排行 最多人看 時數 我的裝置", hint: "來了多少人、幾點最多、用什麼看、大家最常打開哪些課。你自己的操作不算在內。", old: ["/admin/overview", "/admin/usage", "/admin/stats"] },
  { code: "reels-stats", room: "data", title: "短影音成效", path: "/admin/reels-stats", icon: "ph-film-slate-fill", roles: SUPER, words: "短影音 滑走 看完 重看 按讚 排行 標籤 幾秒開始播 iPhone 少出現 不要出現 推薦", hint: "哪些短影音大家最愛看、哪些一出現就被滑走。可以直接把一支調成少出現、不要出現。", old: ["/admin/reels-stats"] },
  { code: "storage", room: "data", title: "儲存空間", path: "/admin/storage", icon: "ph-hard-drives-fill", roles: SUPER, words: "檔案 空間 容量 多大 GB 占用 各中心 最大的檔案 回收桶 沒有人在用 縮圖 備份 R2 花費", hint: "全部的檔案一共多大、哪一種最佔、哪一個中心最多。每天半夜數一次。" },
  { code: "health", room: "system", title: "網站健康", path: "/admin/health", icon: "ph-pulse-bold", roles: SUPER, words: "速度 變慢 錯誤 當機 壞掉 排程 背景工作 失敗 重試 正常", hint: "綠燈都正常；黃燈、紅燈的點下去看是哪裡。有新的狀況會用通知告訴你一次。" },
  { code: "cost", room: "system", title: "雲端花費", path: "/admin/cost", icon: "ph-coins-fill", roles: SUPER, words: "用量 額度 多花 多少錢 帳單 免費 Cloudflare Mux Claude 保全 暫停 恢復 金鑰 1 TB 資料庫 檔案空間", hint: "每一種雲端服務用了多少、有沒有多花錢。太快或超過時會自動暫停會花錢的背景工作，並寄信給你。", old: ["/admin/cloud-usage"] },
  { code: "pictures", room: "system", title: "圖片畫質", path: "/admin/pictures", icon: "ph-image-square-fill", roles: SUPER, words: "縮圖 壓縮 畫質 清楚 模糊 照片 封面 海報 影片 格式 AVIF JPEG WebP 省空間 尺寸 相簿 上傳", hint: "圖片和短影片傳上來時壓到多小。課程用的和寰宇繳作業共用同一份。" },
  { code: "backups", room: "system", title: "備份與還原", path: "/admin/backups", icon: "ph-database-fill", roles: SUPER, words: "備份 還原 救回來 誤刪 演練 每天 壓縮檔 差異 比對", hint: "每天凌晨自動備份一次。資料弄壞、刪錯了，選一天比對，再把少掉的放回去；每個月自動演練一次，確定真的救得回來。", old: ["/admin/backups"] },
  { code: "switches", room: "system", title: "開關和數字", path: "/admin/switches", icon: "ph-sliders-horizontal-fill", roles: SUPER, old: ["/admin/app-settings"], words: "電腦 字體大小 字太小 放大 功能開關 APP 數值設定 全站數值 先開給自己 關掉 看完 完成 比例 進度 幾秒 下載 次數 上限 流量 App 金額 繳費 App Store", hint: "新功能先開給自己、再開給全部的人；看到幾成算看完、一天可以下載幾次也在這裡。" },
  { code: "log", room: "system", title: "操作紀錄", path: "/admin/log", icon: "ph-clock-counter-clockwise-bold", roles: SUPER, words: "誰改的 改了什麼 紀錄 查 歷史 稽核 刪掉 通過 退回", hint: "誰在什麼時候改了什麼，保留 90 天。系統自動做的另外放一頁。" },
  { code: "after", room: "system", title: "搬家以後", path: "/admin/after", icon: "ph-package-fill", roles: SUPER, words: "沒有搬過去 搬家 舊網站 重設 清單 六件大事 繳作業 成功殿堂 繁星回聲 佈景 上架 App Store 程式庫", hint: "從舊網站搬過來時，哪幾筆沒有搬、要去哪裡重設；還有上線後要不要開始做的六件大事。" },
  { code: "versions", room: "system", title: "換回上一版", path: "/admin/versions", icon: "ph-arrow-counter-clockwise-bold", roles: SUPER, words: "版本 預覽版 功能開關 更新 退回 還原 上線", hint: "新版上線後有問題，按一下全部的人就換回上一版；資料不會不見。", old: ["/admin/feature-flags"] },
];
