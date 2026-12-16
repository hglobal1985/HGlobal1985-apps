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
  /** 總開關：關掉＝檔案頁的「自動取得聲音」按鈕變灰並寫明關閉中。 */
  enabled: boolean;
  /** 我們自己設的每天次數上限（保險用；對方免費方案每月只有 100 次呼叫）。 */
  dailyCap: number;
  /** 聲音檔大小上限（MB）：超過就不下載。 */
  maxMb: number;
  /** 對方還在製作、或下載失敗時，最多再問／再試幾次。 */
  retries: number;
  /** 每次再問／再試之前等幾秒。 */
  retryWaitSec: number;
  /** 這款 API 的參數 hl：對方回傳訊息用的語言（沒有中文）。 */
  hl: string;
  /** 要拿哪一種聲音格式（這款 API 有 Mp3、M4a、Wma、Aac、Ogg、Opus；我們的切段程式只讀得懂 M4A 與 MP3）。 */
  format: "m4a" | "mp3";
  /** 服務主機與路徑：固定值，只留著相容舊資料（杜杜龍 2026-12-17：唯一用 youtube-audio1）。 */
  host: string;
  path: string;
};
/** 這款 API 的 hl 可以填的語言（官方文件列的 21 種）。 */
export const YT_AUDIO_LANGS: [string, string][] = [["en", "英文"], ["bg", "保加利亞文"], ["cs", "捷克文"], ["da", "丹麥文"], ["de", "德文"], ["el", "希臘文"], ["es", "西班牙文"], ["fi", "芬蘭文"], ["fr", "法文"], ["hr", "克羅埃西亞文"], ["hu", "匈牙利文"], ["it", "義大利文"], ["nl", "荷蘭文"], ["no", "挪威文"], ["pl", "波蘭文"], ["pt", "葡萄牙文"], ["ro", "羅馬尼亞文"], ["ru", "俄文"], ["sk", "斯洛伐克文"], ["sv", "瑞典文"], ["uk", "烏克蘭文"]];
export const DEFAULT_YT_AUDIO: YtAudioSettings = { enabled: true, dailyCap: 5, maxMb: 600, retries: 12, retryWaitSec: 10, hl: "en", format: "m4a", host: "youtube-audio1.p.rapidapi.com", path: "/youtube" };
export function normalizeYtAudio(v: unknown): YtAudioSettings {
  const r = (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
  const d = DEFAULT_YT_AUDIO;
  const n = (x: unknown, def: number, min: number, max: number) => (typeof x === "number" && Number.isFinite(x) ? Math.min(max, Math.max(min, Math.round(x))) : def);
  // 存過的設定如果是之前三家服務的（主機不同），次數與等待也一起換成這一家的預設
  const mine = r.host === d.host;
  return { enabled: typeof r.enabled === "boolean" ? r.enabled : d.enabled, dailyCap: mine ? n(r.dailyCap, d.dailyCap, 0, 5000) : d.dailyCap, maxMb: n(r.maxMb, d.maxMb, 10, 2000), retries: mine ? n(r.retries, d.retries, 0, 30) : d.retries, retryWaitSec: mine ? n(r.retryWaitSec, d.retryWaitSec, 3, 60) : d.retryWaitSec, hl: YT_AUDIO_LANGS.some(([k]) => k === r.hl) ? (r.hl as string) : d.hl, format: r.format === "mp3" ? "mp3" : d.format, host: d.host, path: d.path };
}
/** 後台頁看到的狀態。 */
export type YtAudioStatus = { keySet: boolean; usedToday: number; /** 這個月實際向對方呼叫了幾次（含問進度）。 */ callsMonth: number; logs: { at: string; kind: "fetch" | "test"; ok: boolean; note: string; detail: string; ms: number; itemName: string }[] };
/** 後台「測試」的結果。 */
export type YtAudioTest = { ok: boolean; message: string; status: number; ms: number; /** 對方回傳的內容（前 600 個字；網址裡的長參數會縮短）。 */ raw: string; /** 找到的下載網址的主機（沒找到是空字串）。 */ linkHost: string; /** 試著連下載網址的結果（例：200 audio/mpeg 5.9MB）。 */ download: string };
