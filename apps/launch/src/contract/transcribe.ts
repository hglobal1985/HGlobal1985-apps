/**
 * Line儲存櫃影片、音檔的 AI 逐字稿（杜杜龍 2026-12-16，規則見 docs/rules/line-locker.md「AI 逐字稿」）。
 * 每位上傳者每天可以轉的分鐘數＝依獎銜（取達到的最高一級）＋年資等級×每年加碼＋特殊會員加碼；特殊會員設 0＝不限量。
 */

/** 預設「依獎銜每天分鐘數」用的獎銜順序（會員中心的獎銜代碼，由低到高；15% 以上才有）。 */
const RANKS_FROM_15 = [
  "Percent_15", "Bronze", "Percent_18", "Percent_21", "Silver_Producer", "Gold_Producer",
  "Platinum", "Ruby", "Founders_Platinum", "Founders_Ruby", "Pearl", "Sapphire", "Founders_Sapphire", "Emerald", "Founders_Emerald",
  "Diamond", "Founders_Diamond", "Executive_Diamond", "GAR_Executive_Diamond", "Founders_Executive_Diamond", "GAR_Founders_Executive_Diamond",
  "Double_Diamond", "GAR_Double_Diamond", "Founders_Double_Diamond", "GAR_Founders_Double_Diamond",
  "Triple_Diamond", "GAR_Triple_Diamond", "Founders_Triple_Diamond", "GAR_Founders_Triple_Diamond",
  "Crown", "GAR_Crown", "Founders_Crown", "GAR_Founders_Crown",
  "Crown_Ambassador", "GAR_Crown_Ambassador", "Founders_Crown_Ambassador", "GAR_Founders_Crown_Ambassador",
];
/** 預設（杜杜龍 2026-12-16）：15% 以上 1 分鐘，每多一階 +2 分鐘；白金以上每多一階 +5 分鐘。 */
export const DEFAULT_TRANSCRIBE_TIERS: { rank: string; min: number }[] = (() => {
  const out: { rank: string; min: number }[] = [];
  let min = 1;
  RANKS_FROM_15.forEach((rank, i) => {
    if (i > 0) min += i >= RANKS_FROM_15.indexOf("Platinum") ? 5 : 2;
    out.push({ rank, min });
  });
  return out;
})();
export const TRANSCRIBE_TIER_MAX = 60;
/** 逐字稿摘要的字數上限（杜杜龍 2026-12-17「寫200字摘要」）。 */
export const TRANSCRIPT_SUMMARY_MAX = 200;

/** 逐字稿的狀態：排隊中、轉換中、今天額度用完（明天自動接著做）、完成、失敗。 */
export type TranscriptStatus = "queued" | "working" | "paused" | "done" | "failed";
export type LockerTranscript = {
  /** 上傳者有沒有打開（關掉＝分享頁不顯示，已轉好的文字留著，再打開不用重轉、不扣分鐘）。 */
  enabled: boolean;
  status: TranscriptStatus;
  /** 已轉好的段數／總段數（每段約 1 分鐘；總段數不知道時是 0）。 */
  partsDone: number;
  partsTotal: number;
  text: string;
  /** AI 寫的摘要（200 字以內；還沒寫好是空字串）。 */
  summary: string;
  /** 狀態說明（例：今天的逐字稿分鐘數用完了，明天自動接著做）。 */
  note: string;
  updatedAt: string | null;
};
/** 上傳者今天的逐字稿分鐘數。limit＝0 表示不限量。 */
export type TranscribeQuota = { limit: number; used: number; unlimited: boolean; /** 依獎銜、年資、特殊加碼各多少（畫面說明用）。 */ base: number; yearBonus: number; extra: number; level: number };
/** 後台：特殊會員加碼（extraMin＝0 表示不限量）。 */
export type TranscribeOverride = { sub: string; name: string; extraMin: number; note: string; updatedAt: string };

// ---------- MP3 的格線（前端切段、後端數秒數共用；杜杜龍 2026-12-17 加上 mp3 支援） ----------
const MP3_KBPS_V1 = [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320];
const MP3_KBPS_V2 = [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160];
const MP3_RATES: Record<number, number[]> = { 3: [44100, 48000, 32000], 2: [22050, 24000, 16000], 0: [11025, 12000, 8000] };
/** 位置 p 如果是一格 MP3（第三層）：回傳這一格幾個位元組、幾秒；不是回 null。 */
export function mp3FrameAt(b: Uint8Array, p: number): { len: number; sec: number } | null {
  if (p + 4 > b.length || b[p] !== 0xff || (b[p + 1]! & 0xe0) !== 0xe0) return null;
  const ver = (b[p + 1]! >> 3) & 3;
  if (ver === 1 || ((b[p + 1]! >> 1) & 3) !== 1) return null; // 只認第三層（一般的 mp3）
  const kbps = (ver === 3 ? MP3_KBPS_V1 : MP3_KBPS_V2)[b[p + 2]! >> 4];
  const rate = MP3_RATES[ver]?.[(b[p + 2]! >> 2) & 3];
  if (!kbps || !rate) return null;
  const samples = ver === 3 ? 1152 : 576;
  const len = Math.floor(((samples / 8) * kbps * 1000) / rate) + ((b[p + 2]! >> 1) & 1);
  return len > 4 ? { len, sec: samples / rate } : null;
}
/** 檔頭的 ID3 標籤（歌名、封面圖）有幾個位元組；沒有回 0。 */
export const id3Size = (b: Uint8Array): number => (b.length >= 10 && b[0] === 0x49 && b[1] === 0x44 && b[2] === 0x33 ? 10 + (((b[6]! & 127) << 21) | ((b[7]! & 127) << 14) | ((b[8]! & 127) << 7) | (b[9]! & 127)) : 0);
/** 一整段 MP3 有幾秒（必須從頭到尾都是完整的格，最後不滿一格的零頭不算）；不是 MP3 回 0。 */
export function mp3Seconds(b: Uint8Array): number {
  let sec = 0;
  let p = 0;
  for (let n = 0; p < b.length; n++) {
    const f = mp3FrameAt(b, p);
    if (!f) return n > 0 && b.length - p < 4 ? sec : 0;
    if (p + f.len > b.length) break;
    sec += f.sec;
    p += f.len;
  }
  return sec;
}

/** 一段一段讀檔案用的函式（從第幾個位元組開始、讀幾個）。 */
export type ByteRangeReader = (offset: number, length: number) => Promise<Uint8Array>;
/** 掃過整個 MP3，照格線每 partSec 秒切一段，回傳每一段在檔案裡的位置與秒數。不是 MP3 回 null。前端（選檔案）與後端（自動取得的聲音）共用。 */
export async function mp3Parts(read: ByteRangeReader, size: number, partSec = 60): Promise<{ offset: number; length: number; seconds: number }[] | null> {
  const BLOCK = 2 * 1024 * 1024;
  let pos = id3Size(await read(0, 10));
  if (pos >= size) return null;
  const parts: { offset: number; length: number; seconds: number }[] = [];
  let start = pos;
  let sec = 0;
  let frames = 0;
  while (pos + 4 <= size) {
    const buf = await read(pos, Math.min(BLOCK, size - pos));
    let p = 0;
    for (;;) {
      const f = mp3FrameAt(buf, p);
      if (!f) {
        // 還沒找到第一格：最多往後找 64KB（有些檔頭有雜訊）；已經在格線上卻對不上＝檔案結尾的標籤，結束。
        if (frames === 0 && p + 4 <= buf.length && pos + p - start < 65536) {
          p++;
          start = pos + p;
          continue;
        }
        break;
      }
      if (p + f.len > buf.length) break; // 這一格跨到下一塊，下一輪從這裡重讀
      p += f.len;
      frames++;
      sec += f.sec;
      if (sec >= partSec) {
        parts.push({ offset: start, length: pos + p - start, seconds: sec });
        start = pos + p;
        sec = 0;
      }
    }
    if (p === 0) break;
    pos += p;
    if (pos + 4 > size || (buf.length < BLOCK && p + 4 > buf.length)) break;
    if (!mp3FrameAt(buf, p) && p + 4 <= buf.length && frames > 0) break;
  }
  if (frames < 20) return null;
  if (pos > start) parts.push({ offset: start, length: pos - start, seconds: sec });
  return parts;
}

// ---------- YouTube 影片自動取得聲音的設定（杜杜龍 2026-12-17；後台「YouTube 取得聲音」頁） ----------
export type YtAudioSettings = {
  /** 總開關：關掉＝檔案頁的「自動取得聲音」按鈕變灰，只能用「選影片或聲音檔」。 */
  enabled: boolean;
  /** 我們自己設的每天次數上限（保險用；對方免費方案每月只有 100 次下載）。 */
  dailyCap: number;
  /** 聲音檔大小上限（MB）：超過就不下載。 */
  maxMb: number;
  /** 下載失敗時最多再試幾次（對方常常要一點時間才把檔案準備好）。 */
  retries: number;
  /** 每次再試之前等幾秒。 */
  retryWaitSec: number;
  /** 服務的主機名稱（RapidAPI 上每個服務各有一個）。換別家服務時才需要改。 */
  host: string;
  /** 「建立下載工作」的路徑（問進度＝後面再加 /status）。對方改版時才需要改。 */
  path: string;
};
export const DEFAULT_YT_AUDIO: YtAudioSettings = { enabled: true, dailyCap: 20, maxMb: 600, retries: 8, retryWaitSec: 8, host: "youtube-mp4-mp3-downloader.p.rapidapi.com", path: "/api/v2/request" };
/** 最早用的那一家（下載一律 502，杜杜龍 2026-12-17 指示徹底換掉）：存過的設定還是它就自動換成現在的預設。 */
const OLD_YT_AUDIO_HOSTS = ["youtube-mp310.p.rapidapi.com", "youtubemp3.p.rapidapi.com"];
export function normalizeYtAudio(v: unknown): YtAudioSettings {
  const r = (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
  const d = DEFAULT_YT_AUDIO;
  const n = (x: unknown, def: number, min: number, max: number) => (typeof x === "number" && Number.isFinite(x) ? Math.min(max, Math.max(min, Math.round(x))) : def);
  if (typeof r.host === "string" && OLD_YT_AUDIO_HOSTS.includes(r.host)) r.host = r.path = undefined;
  const host = typeof r.host === "string" && /^[a-z0-9-]+(\.[a-z0-9-]+)*\.rapidapi\.com$/.test(r.host.trim().toLowerCase()) ? r.host.trim().toLowerCase() : d.host;
  const path = typeof r.path === "string" && /^\/[\w\-./?=&{}%]{1,150}$/.test(r.path.trim()) ? r.path.trim() : d.path;
  return { enabled: typeof r.enabled === "boolean" ? r.enabled : d.enabled, dailyCap: n(r.dailyCap, d.dailyCap, 0, 5000), maxMb: n(r.maxMb, d.maxMb, 10, 2000), retries: n(r.retries, d.retries, 0, 20), retryWaitSec: n(r.retryWaitSec, d.retryWaitSec, 2, 30), host, path };
}
/** 後台頁看到的狀態。 */
export type YtAudioStatus = { keySet: boolean; usedToday: number; logs: { at: string; kind: "fetch" | "test"; ok: boolean; note: string; detail: string; ms: number; itemName: string }[] };
/** 後台「測試」的結果。 */
export type YtAudioTest = { ok: boolean; message: string; status: number; ms: number; /** 對方回傳的內容（前 600 個字；網址裡的長參數會縮短）。 */ raw: string; /** 找到的下載網址的主機（沒找到是空字串）。 */ linkHost: string; /** 試著連下載網址的結果（例：200 audio/mpeg 5.9MB）。 */ download: string };
