/** 每一項後台設定叫什麼（操作紀錄、備份比對給人看用的）。沒寫的就顯示代碼。 */
import type { SettingKey } from "./index.ts";

const NAMES: Partial<Record<SettingKey, string>> = {
  audience: "四種身分看得到什麼", topics: "短影音多推什麼", share: "分享文字", quotes: "學習金句", music: "背景音樂", festivals: "節日佈景", reels: "短影音設定", nas: "NAS 影片庫", reel_tune: "短影音調整", reel_tips: "短影音成效的建議",
  thumbs: "縮圖設定", shorts: "短片設定", trims: "切頭尾", coverAi: "AI 挑封面", downloads: "下載規則", speech: "逐字稿設定", ytAudio: "YouTube 聲音", docs: "文件封面和文字", ai: "AI 規則", ask: "問 AI", posterFields: "課程海報的欄位", aiUses: "AI 使用次數", chat: "聊天設定", notices: "通知設定", schedule_remind: "課表提醒",
  center_tabs: "中心頁的分頁", album: "相簿規則", heads: "找課頁的專區", tiles: "課程卡的順序", search: "搜尋設定", rank: "排行榜", tasks: "每天三件小事", learn: "學習進度怎麼算", locker: "雲端檔案的設定", line: "LINE 的設定", channel: "頻道的設定", after: "上線後的六件大事", flags: "功能開關", screen: "畫面大小",
};
export const settingName = (key: string): string => (NAMES as Record<string, string>)[key] ?? key;
