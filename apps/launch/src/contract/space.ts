/**
 * 同頻空間（杜杜龍 2026-12-21，規則見 docs/rules/same-space.md）：前後端共用的資料格式與演算法設定。
 * 同頻空間＝課程首頁的一條色帶，點進去是只放「LINE 雲頻道」內容（會員自己傳進雲頻道的檔案）的動態牆，
 * 版面照 YouTube 手機版首頁；排序由推薦演算法依每個人按讚、收藏、停留秒數決定（core/space.ts）。
 */
import type { LockerKind } from "./locker.ts";

/** 動態牆的一張卡片。 */
export type SpaceCard = {
  id: string;
  kind: LockerKind;
  title: string;
  /** 縮圖網址（沒有＝畫面用 App 圖示）。 */
  thumbUrl: string | null;
  /** 可以直接播放的影片網址（雲端影片檔；YouTube 等連結沒有）。 */
  videoUrl: string | null;
  /** YouTube 連結的影片編號（同頻空間滑到畫面中用課程播放頁同一個 YouTubePlayer 靜音自動播放）。 */
  youtubeId: string | null;
  /** 影片長度（秒；沒有＝0）。 */
  durationSec: number;
  width: number;
  height: number;
  ownerSub: string;
  ownerName: string;
  ownerAvatar: string | null;
  /** 上傳者的加入日期（頭像右下角年資等級泡泡用；查不到＝null）。 */
  ownerJoin: string | null;
  views: number;
  likes: number;
  liked: boolean;
  /** 留言數（留言鈕旁的數字）。 */
  comments: number;
  createdAt: string;
};
export type SpaceFeed = { items: SpaceCard[]; /** 下一頁的游標（沒有＝到底了）。 */ cursor: string | null; /** 看的人看得到的雲頻道內容總數（色帶數量用）。 */ total: number };

/** 前端送來的行為紀錄。 */
export const SPACE_EVENT_KINDS = ["impression", "dwell", "open", "like", "unlike", "save", "unsave", "hide"] as const;
export type SpaceEventKind = (typeof SPACE_EVENT_KINDS)[number];
export type SpaceEvent = { id: string; kind: SpaceEventKind; /** 停留秒數（dwell 才有意義）。 */ sec?: number };

/** 推薦演算法的設定（後台「同頻空間演算法」可以改）。 */
export type SpaceSettings = {
  wLike: number;
  wSave: number;
  wDwell: number;
  dwellSec: number;
  fullSec: number;
  skipSec: number;
  wSkip: number;
  wHide: number;
  halfLifeDays: number;
  wPersonal: number;
  wFresh: number;
  freshHalfDays: number;
  wPop: number;
  explorePct: number;
  seenHours: number;
  maxSameOwner: number;
  maxSameKind: number;
  wKindMix: number;
  pageSize: number;
};
export const DEFAULT_SPACE_SETTINGS: SpaceSettings = {
  wLike: 3,
  wSave: 4,
  wDwell: 2,
  dwellSec: 5,
  fullSec: 30,
  skipSec: 1.5,
  wSkip: 0.5,
  wHide: 6,
  halfLifeDays: 30,
  wPersonal: 1,
  wFresh: 3,
  freshHalfDays: 7,
  wPop: 0.5,
  explorePct: 10,
  seenHours: 24,
  maxSameOwner: 2,
  maxSameKind: 2,
  wKindMix: 1,
  pageSize: 12,
};
/** 每一個設定的白話說明、單位與可填範圍（後台設定頁照這份畫出來）。 */
export const SPACE_SETTING_DEFS: { key: keyof SpaceSettings; group: string; label: string; hint: string; unit: string; min: number; max: number }[] = [
  { key: "wLike", group: "會員喜歡什麼", label: "按讚加分", hint: "會員按讚一則內容，這則的上傳者、標籤、類型都加這麼多興趣分。", unit: "分", min: 0, max: 50 },
  { key: "wSave", group: "會員喜歡什麼", label: "加到我的清單加分", hint: "會員把一則內容加到我的清單時加的興趣分（加清單通常比按讚更代表喜歡）。", unit: "分", min: 0, max: 50 },
  { key: "wDwell", group: "會員喜歡什麼", label: "看得久加分", hint: "停留夠久時最多加這麼多分；停留越接近「看滿多少秒」加越多。", unit: "分", min: 0, max: 50 },
  { key: "dwellSec", group: "會員喜歡什麼", label: "停留多少秒才算有興趣", hint: "卡片在畫面上（或打開後）停留到這個秒數，才算對它有興趣。", unit: "秒", min: 1, max: 600 },
  { key: "fullSec", group: "會員喜歡什麼", label: "看滿多少秒算最有興趣", hint: "停留到這個秒數就給滿分，再久也不會多加。", unit: "秒", min: 1, max: 3600 },
  { key: "skipSec", group: "會員不喜歡什麼", label: "少於幾秒算直接滑過", hint: "停留不到這個秒數就滑走，算「沒興趣」，會稍微扣分。", unit: "秒", min: 0, max: 60 },
  { key: "wSkip", group: "會員不喜歡什麼", label: "直接滑過扣分", hint: "每滑過一則扣的興趣分（扣得少，避免誤判）。", unit: "分", min: 0, max: 50 },
  { key: "wHide", group: "會員不喜歡什麼", label: "按「不感興趣」扣分", hint: "按了不感興趣，那則不再出現，同一位上傳者、標籤、類型也扣這麼多分。", unit: "分", min: 0, max: 100 },
  { key: "halfLifeDays", group: "會員不喜歡什麼", label: "興趣幾天後減半", hint: "越久以前的按讚、停留影響越小：過了這麼多天，影響力剩一半。", unit: "天", min: 1, max: 365 },
  { key: "wPersonal", group: "排序怎麼算", label: "個人興趣的比重", hint: "個人興趣分乘上這個倍數。0＝不看個人喜好，大家看到一樣的順序。", unit: "倍", min: 0, max: 20 },
  { key: "wFresh", group: "排序怎麼算", label: "新內容加分", hint: "剛上傳的內容最多加這麼多分，越舊加越少。", unit: "分", min: 0, max: 50 },
  { key: "freshHalfDays", group: "排序怎麼算", label: "新內容幾天後減半", hint: "上傳過了這麼多天，新內容加分剩一半。", unit: "天", min: 1, max: 365 },
  { key: "wPop", group: "排序怎麼算", label: "熱門加分", hint: "全站讚數加觀看數越多越前面（取對數，不會讓熱門的永遠霸佔）。", unit: "倍", min: 0, max: 20 },
  { key: "explorePct", group: "排序怎麼算", label: "隨機推薦的比例", hint: "每 100 則有幾則隨機挑，讓會員看到平常不會推給他的新東西。", unit: "%", min: 0, max: 100 },
  { key: "seenHours", group: "版面", label: "看過的幾小時內不重複", hint: "這段時間內已經出現在畫面上的內容排到最後面，先給沒看過的。", unit: "小時", min: 0, max: 720 },
  { key: "maxSameOwner", group: "版面", label: "同一位上傳者最多連續幾則", hint: "避免整頁都是同一個人的內容。", unit: "則", min: 1, max: 20 },
  { key: "maxSameKind", group: "版面", label: "同一種類型最多連續幾則", hint: "影片、照片、簡報文件、連結輪流出現，避免一直都是照片。", unit: "則", min: 1, max: 20 },
  { key: "wKindMix", group: "版面", label: "少見類型加分", hint: "全站數量越少的類型（例如簡報、連結）加越多分，才不會被大量的照片蓋過；0＝不加。", unit: "倍", min: 0, max: 20 },
  { key: "pageSize", group: "版面", label: "每次載入幾則", hint: "往下捲到底時一次多載入的數量。", unit: "則", min: 4, max: 40 },
];
/** 整理後台送來的設定：缺的用預設值、超出範圍的拉回範圍內。 */
export function cleanSpaceSettings(v: unknown): SpaceSettings {
  const src = (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
  const out = { ...DEFAULT_SPACE_SETTINGS };
  for (const d of SPACE_SETTING_DEFS) {
    const n = Number(src[d.key]);
    if (src[d.key] !== undefined && src[d.key] !== "" && Number.isFinite(n)) out[d.key] = Math.min(d.max, Math.max(d.min, Math.round(n * 100) / 100));
  }
  out.pageSize = Math.round(out.pageSize);
  out.maxSameOwner = Math.round(out.maxSameOwner);
  out.maxSameKind = Math.round(out.maxSameKind);
  return out;
}
