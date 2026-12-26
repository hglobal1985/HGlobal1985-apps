import { type AdminPage, SUPER } from "./def.ts";

/** 「studio」這一區的後台頁。 */
export const studioPages: AdminPage[] = [
  { code: "imports", room: "content", title: "匯入", path: "/admin/imports", roles: SUPER, words: "YouTube 乾淨世界 播放清單 雲端硬碟 資料夾 網頁檔案 同步 自動 每週", hint: "播放清單、雲端資料夾、網頁上的檔案，自動加進指定的課程。原本的教材不會動；刪掉的不會再加回來。", icon: "ph-download-simple", old: ["/admin/youtube-syncs", "/admin/drive-syncs", "/admin/page-syncs"] },
  { code: "dups", room: "today", title: "重複的影片", path: "/admin/dups", roles: SUPER, words: "重複 影片 合併 YouTube 乾淨世界 兩支一樣", hint: "同一支影片放在兩張卡，或同一個檔案傳了兩次。照樣都有上架，由你決定留哪一邊。", icon: "ph-copy", old: ["/admin/video-dups"] },
  { code: "openers", room: "look", title: "開場短影音", path: "/admin/openers", roles: SUPER, words: "開場 短影音 代表 短片 50 秒 系列 品牌 打開 剪 影片", hint: "找課的每一張大卡放 5 支代表短片，會員一打開就播其中一支。影片在你的手機或電腦上剪好 50 秒才上傳，原本的影片不會上傳。", icon: "ph-film-strip-fill" },
  { code: "ai.uses", room: "system", title: "AI 使用次數", path: "/admin/ai-uses", roles: SUPER, words: "AI 次數 額度 逐字稿 分鐘 問課程 問講師 獎銜 一天幾次", hint: "每一種 AI 功能，各級獎銜一天可以用幾次；也可以單獨給某一位", icon: "ph-gauge", old: ["/admin/transcribe-quota"] },
  { code: "ai", room: "system", title: "AI 中心", path: "/admin/ai", roles: SUPER, words: "AI Claude Cloudflare 模型 額度 花費 每日上限 測試", hint: "現在用哪一種 AI、今天用了多少、每天和每月的上限", icon: "ph-robot", old: ["/admin/ai-models", "/admin/ai-text"] },
];
