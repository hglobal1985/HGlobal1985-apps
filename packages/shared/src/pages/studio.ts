import { type AdminPage, SUPER } from "./def.ts";

/** 「studio」這一區的後台頁。 */
export const studioPages: AdminPage[] = [
  { code: "imports", room: "content", title: "匯入", path: "/admin/imports", roles: SUPER, words: "YouTube 乾淨世界 播放清單 雲端硬碟 資料夾 網頁檔案 同步 自動 每週", hint: "播放清單、雲端資料夾、網頁上的檔案，自動加進指定的課程。原本的教材不會動；刪掉的不會再加回來。", icon: "ph-download-simple", old: ["/admin/youtube-syncs", "/admin/drive-syncs", "/admin/page-syncs"] },
  { code: "dups", room: "today", title: "重複的影片", path: "/admin/dups", roles: SUPER, words: "重複 影片 合併 YouTube 乾淨世界 兩支一樣", hint: "同一支影片放在兩張卡，或同一個檔案傳了兩次。照樣都有上架，由你決定留哪一邊。", icon: "ph-copy", old: ["/admin/video-dups"] },
  { code: "covers", room: "content", title: "封面庫", path: "/admin/covers", roles: SUPER, words: "封面 海報 EDM 人物照 圖片 全部封面", hint: "全站正在用的封面。編輯課程的時候，「從現有的圖挑」也是看這一份。", icon: "ph-images", old: ["/admin/cover-library"] },
  { code: "cover-ai", room: "content", title: "AI 挑封面", path: "/admin/cover-ai", roles: SUPER, words: "AI 挑封面 影片 自動 縮圖 評分 比重 重挑 五張 選", hint: "影片沒有自己選封面的，AI 抽幾格畫面打分數，挑最好看的一張。人選過的不會再換。", old: ["/admin/cover-ai"] },
  { code: "cover-rules", room: "content", title: "影片封面", path: "/admin/cover-rules", roles: SUPER, words: "影片封面 規則 順序 抓不到 畫面 第幾秒 再試一次 即時縮圖 縮圖 格式 畫質 每月 額度", hint: "每一支影片用哪一張當封面、哪幾支抓不到畫面；還有縮圖的格式和每月上限。", old: ["/admin/cover-rules", "/admin/thumbnails"] },
  { code: "posters", room: "content", title: "海報要抓的欄位", path: "/admin/posters", roles: SUPER, words: "海報 EDM 讀字 欄位 日期 時間 主題 講師 地點 AI 辨識 整理", hint: "AI 讀完海報上的字以後，照這裡的欄位分好，活動頁和搜尋都會用到。", old: ["/admin/ai-text"] },
  { code: "mux", room: "content", title: "Mux 影片庫", path: "/admin/mux", roles: SUPER, words: "Mux 影片庫 挑影片 播放編號 付費影片 上傳", hint: "Mux 帳號裡的每一支影片，和已經放在哪一堂。編輯課程加影片的時候，也可以從這裡直接挑。", old: ["/admin/mux-picker"] },
  { code: "loose", room: "system", title: "沒有人在用的檔案", path: "/admin/loose", roles: SUPER, words: "沒人在用 沒有人用 多的 照片 檔案 清掉 空間 回收桶 永久刪除", hint: "不在任何課程、相簿或雲端檔案裡的照片和檔案。丟進回收桶後 30 天內都救得回來。", old: ["/admin/unused-images"], icon: "ph-files" },
  { code: "openers", room: "look", title: "開場短影音", path: "/admin/openers", roles: SUPER, words: "開場 短影音 代表 短片 50 秒 系列 品牌 打開 剪 影片", hint: "找課的每一張大卡最多放 10 支代表短片，會員一打開先播這些。選好影片就自動隨機截兩段 50 秒放進去（60 秒以內的整支放），都在你的手機或電腦上做，只上傳那一段。", icon: "ph-film-strip-fill" },
  { code: "speech", room: "content", title: "逐字稿", path: "/admin/speech", roles: SUPER, words: "逐字稿 字幕 轉文字 聲音 影片 批次 排隊 優先 重試 校稿 需付費", hint: "全站的影片和聲音檔排隊轉成文字；看每一支做到哪裡、先做哪一些。", icon: "ph-closed-captioning", old: ["/admin/media-tr"] },
  { code: "trims", room: "content", title: "切頭尾", path: "/admin/trims", roles: SUPER, words: "切頭尾 開頭 結尾 閒聊 暖場 音樂 廣告 散場 草稿 起訖 剪 掐頭去尾", hint: "AI 看逐字稿，找出正式內容從哪裡開始、到哪裡結束。你看過按「發布」才會切；原始影片不會動，隨時可以放回整支。", icon: "ph-scissors" },
  { code: "glossary", room: "content", title: "詞庫", path: "/admin/glossary", roles: SUPER, words: "詞庫 專有名詞 人名 產品 錯字 聽錯 正確寫法 關鍵字", hint: "人名、產品名、課程名常常聽錯。這裡寫好正確寫法，全站的逐字稿、字幕、搜尋馬上一起換。", icon: "ph-book-open-text" },
  { code: "fixes", room: "today", title: "改錯字審核", path: "/admin/fixes", roles: SUPER, words: "改錯字 逐字稿 審核 幫忙 採用 詞庫", hint: "會員幫忙改的逐字稿錯字。採用以後馬上換掉，裡面的專有名詞也會放進詞庫。", icon: "ph-pencil-line", old: ["/admin/tr-edits"] },
  { code: "yt-audio", room: "system", title: "YouTube 聲音", path: "/admin/yt-audio", roles: SUPER, words: "YouTube 聲音 RapidAPI MP3 點數 次數 測試 聲音檔 容量", hint: "YouTube 的影片要先拿到聲音才能轉文字。這裡看今天的點數夠不夠、還差幾支。", icon: "ph-waveform", old: ["/admin/tr-audio"] },
  { code: "previews", room: "system", title: "文件封面和文字", path: "/admin/previews", roles: SUPER, words: "文件 簡報 PDF Word 封面 第一頁 縮圖 每一頁 插圖 讀字 背景", hint: "檔案上傳後，系統自己做封面、讀每一頁的字和插圖上的字；看做到哪裡、失敗的再試一次", icon: "ph-file-text-fill" },
  { code: "trims.set", room: "system", title: "切頭尾設定", path: "/admin/trims-settings", roles: SUPER, words: "切頭尾 開頭 結尾 留幾秒 額度 範圍", hint: "切點往外多留幾秒、AI 先看頭尾幾分鐘、最多用掉多少免費額度", icon: "ph-scissors" },
  { code: "speech.set", room: "system", title: "逐字稿設定", path: "/admin/speech-settings", roles: SUPER, words: "逐字稿 字幕 校稿 每日 額度 上限 常用詞 同時 誰看得到 改稿 權限", hint: "誰看得到逐字稿、轉文字用掉多少額度、字幕一行幾個字、要不要請 Claude 校稿", icon: "ph-closed-captioning", old: ["/admin/media-tr-settings"] },
  { code: "ask", room: "system", title: "問 AI", path: "/admin/ask", roles: SUPER, words: "問 AI 講師 公告 聊天室 次數 扣次數 問答庫 標準答案 敏感話題 不給 AI 讀 提示文字 扭蛋 搖一搖 用力 音量 音樂 音效 大聲 小聲 出題 題目", hint: "會員問 AI 的全部設定都在這裡：回答方式、次數、聊天室、安全把關、AI 出題、問答庫。", icon: "ph-sparkle" },
  { code: "ai.uses", room: "system", title: "AI 使用次數", path: "/admin/ai-uses", roles: SUPER, words: "AI 次數 額度 逐字稿 分鐘 重點卡 獎銜 一天幾次", hint: "每一種 AI 功能，各級獎銜一天可以用幾次；也可以單獨給某一位", icon: "ph-gauge", old: ["/admin/transcribe-quota"] },
  { code: "ai", room: "system", title: "AI 中心", path: "/admin/ai", roles: SUPER, words: "AI Claude Cloudflare 模型 額度 花費 每日上限 測試", hint: "現在用哪一種 AI、今天用了多少、每天和每月的上限", icon: "ph-robot", old: ["/admin/ai-models"] },
];
