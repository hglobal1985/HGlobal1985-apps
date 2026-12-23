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
  /** 一段一段的文字（n＝第幾段，修改某一段時要帶回來；杜杜龍 2026-12-17「編輯模式每個段落可以直接點擊修改」）。 */
  parts?: { n: number; text: string }[];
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
  /** 我們自己設的每天次數上限（保險用；對方免費方案每月 300 點額度）。 */
  dailyCap: number;
  /** 聲音檔大小上限（MB）：超過就不下載。 */
  maxMb: number;
  /** 對方還在製作（processing）時最多再問幾次；下載失敗時最多再試 5 次。 */
  retries: number;
  /** 每次再問／再試之前等幾秒（官方建議 1 秒）。 */
  retryWaitSec: number;
  /** 這款 API 的參數 cut：只取影片的一段（每次多算 1 點額度）。 */
  cut: boolean;
  /** 這款 API 的參數 sStart／sEnd：那一段的開始與結束時間，格式 HH:MM:SS。 */
  sStart: string;
  sEnd: string;
  /** 服務主機與路徑：固定值，只留著相容舊資料（杜杜龍 2026-12-17：唯一用 youtube-mp36）。 */
  host: string;
  path: string;
  /** 只用哪一款 API（YT_PROVIDERS 的 id）；空字串＝自動接力（杜杜龍 2026-12-22）。 */
  only: string;
};
export const DEFAULT_YT_AUDIO: YtAudioSettings = { enabled: true, dailyCap: 10, maxMb: 600, retries: 60, retryWaitSec: 2, cut: false, sStart: "", sEnd: "", host: "youtube-mp36.p.rapidapi.com", path: "/dl", only: "" };
/**
 * 取得聲音的 API 清單，由上往下接力（杜杜龍 2026-12-22）：免費額度用完或拿不到就自動換下一款，每一款都停在免費額度。
 * RapidAPI 上同名的服務很多，以主機名稱為準。新增一款＝這裡加一筆＋`core/locker-transcribe.ts` 的 askProvider 加它的問法。
 */
export type YtProviderId = "mp36" | "gapi" | "catcher";
export type YtProvider = { id: YtProviderId; /** 畫面上的「第 N 款」：固定不變，移除中間某一款時後面的不往前補（第 2 款 youtube-mp310 於 2026-12-22 移除）。 */ no: number; name: string; by: string; host: string; url: string; /** 免費額度：每月或每 24 小時多少；limit 0＝沒有次數限制。 */ free: { per: "month" | "day"; limit: number; unit: string }; rule: string };
export const YT_PROVIDERS: YtProvider[] = [
  { id: "catcher", no: 0, name: "繁星捕手", by: "繁星生態系", host: "download.starry.phd", url: "https://download.starry.phd", free: { per: "month", limit: 0, unit: "次" }, rule: "自己的服務，沒有次數限制；同時處理 2 支、最多 8 支排隊，單一檔案上限 512MB" },
  { id: "mp36", no: 1, name: "YouTube MP3", by: "niketagup", host: DEFAULT_YT_AUDIO.host, url: "https://rapidapi.com/niketagup/api/youtube-mp36/playground", free: { per: "month", limit: 300, unit: "點" }, rule: "只有成功才扣，依影片長度扣 1～10 點" },
  { id: "gapi", no: 3, name: "YouTube Downloader — Video & MP3", by: "GAPI Social Media APIs", host: "youtube-downloader-video-mp3-one-ready-file.p.rapidapi.com", url: "https://rapidapi.com/gapi-social-media-apis-gapi-social-media-apis/api/youtube-downloader-video-mp3-one-ready-file", free: { per: "month", limit: 150, unit: "次" }, rule: "成功才扣 1 次，不管影片多長；對方回錯誤不扣" },
];
/** 畫面上怎麼稱呼：繁星捕手直接叫名字（杜杜龍 2026-12-22：所有 YouTube 影片都先用它），其他照固定的號碼；已移除的款式只會出現在舊紀錄。 */
export const ytProviderLabel = (id: string) => {
  if (id === "catcher") return "繁星捕手";
  const p = YT_PROVIDERS.find((x) => x.id === id);
  return p ? `第 ${p.no} 款` : id === "mp310" ? "第 2 款（已移除）" : "已移除的款式";
};
/** 這款 API 的額度算法（官方文件）：只有成功才算，依 MP3 長度（分鐘）計點；最長 240 分鐘。 */
export const YT_AUDIO_COST: [number, number][] = [[30, 1], [60, 2], [90, 4], [120, 5], [150, 6], [180, 7], [210, 9], [240, 10]];
export const ytAudioCost = (minutes: number) => (YT_AUDIO_COST.find(([max]) => minutes <= max) ?? [0, 10])[1];
const HMS = /^\d{1,2}:[0-5]\d:[0-5]\d$/;
export function normalizeYtAudio(v: unknown): YtAudioSettings {
  const r = (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
  const d = DEFAULT_YT_AUDIO;
  const n = (x: unknown, def: number, min: number, max: number) => (typeof x === "number" && Number.isFinite(x) ? Math.min(max, Math.max(min, Math.round(x))) : def);
  const t = (x: unknown) => (typeof x === "string" && HMS.test(x.trim()) ? x.trim() : "");
  // 存過的設定如果是之前幾家服務的（主機不同），次數與等待也一起換成這一家的預設
  const mine = r.host === d.host;
  const sStart = t(r.sStart);
  const sEnd = t(r.sEnd);
  return { enabled: typeof r.enabled === "boolean" ? r.enabled : d.enabled, dailyCap: mine ? n(r.dailyCap, d.dailyCap, 0, 5000) : d.dailyCap, maxMb: n(r.maxMb, d.maxMb, 10, 2000), retries: mine ? n(r.retries, d.retries, 0, 300) : d.retries, retryWaitSec: mine ? n(r.retryWaitSec, d.retryWaitSec, 1, 60) : d.retryWaitSec, cut: r.cut === true && !!sStart && !!sEnd, sStart, sEnd, host: d.host, path: d.path, only: YT_PROVIDERS.some((p) => p.id === r.only) ? (r.only as string) : "" };
}
/** 後台頁看到的狀態。 */
export type YtAudioStatus = { keySet: boolean; usedToday: number; /** 這個月用掉幾點額度（照對方的算法估的）。 */ callsMonth: number; /** RapidAPI 使用者名稱（下載聲音檔時用來通過對方的白名單；只有後台看得到）。 */ rapidUser: string; /** 每一款 API 目前的狀況：這一期用了多少、暫停到什麼時候（空字串＝可以用）、為什麼暫停。 */ providers: { id: string; used: number; until: string; why: string }[]; logs: { provider: string; at: string; kind: "fetch" | "test"; ok: boolean; note: string; detail: string; ms: number; itemName: string }[] };
/** 後台「測試」的結果。 */
export type YtAudioTest = { ok: boolean; message: string; status: number; ms: number; /** 對方回傳的內容（前 600 個字；網址裡的長參數會縮短）。 */ raw: string; /** 找到的下載網址的主機（沒找到是空字串）。 */ linkHost: string; /** 試著連下載網址的結果（例：200 audio/mpeg 5.9MB）。 */ download: string };

// ---------- 教材逐字稿批次（杜杜龍 2026-12-17；後台「逐字稿批次」頁，規則見 docs/rules/media-transcribe.md） ----------
/** 聲音來源的種類：audio＝上傳的音檔、mux＝Mux 影片、youtube＝YouTube 影片。 */
export type MediaTrKind = "audio" | "mux" | "youtube";
/** none＝還沒排；queued 排隊；preparing 準備聲音；working 轉文字中；done 完成；paused 額度用完等明天；failed 失敗；stopped 手動停止。 */
export type MediaTrStatus = "none" | "queued" | "preparing" | "working" | "done" | "paused" | "failed" | "stopped";
export type MediaTrSettings = {
  /** 總開關：關掉＝全部暫停（做到一半的會停在原地，打開接著做）。 */
  running: boolean;
  /** 可以超過每天的免費額度（超過的部分 Cloudflare 會收費）。 */
  paid: boolean;
  /** 開了付費時，每個月最多花幾美元。 */
  monthlyUsd: number;
  /** 開了付費時，每一天最多花幾美元（杜杜龍 2026-12-24）：和每月上限哪個先到就先停；0＝今天起不付費。 */
  dailyUsd: number;
  /** 每天的免費額度最多讓逐字稿用掉幾成（10～100），其餘留給網站其他 AI 功能。 */
  freeShare: number;
  /** YouTube 影片每天最多取得幾支的聲音（保護外部服務的每月額度）；0＝不限。 */
  ytPerDay: number;
  /** 同時轉幾段（1～6）。 */
  parallel: number;
  /** 常出現的專有名詞（提示 AI 用字）。 */
  glossary: string;
  /** 播放器顯示「CC 字幕」按鈕（有時間軸的逐字稿才有字幕）。 */
  cc: boolean;
  /** 有字幕的影片一打開就顯示字幕（使用者自己按過開關後，以他的選擇為準）。 */
  ccDefaultOn: boolean;
  /** 字幕字體大小：1 小、2 中、3 大。 */
  ccSize: number;
  /** 字幕一行最多幾個字（8～30）：一句話太長會照這個長度切成好幾句。 */
  ccChars: number;
  /** YouTube 教材在手機縮小畫面時，改播永久保存的聲音檔（背景播放）。 */
  bgAudio: boolean;
  /** 轉好的課程逐字稿自動請 Claude 二次校稿（杜杜龍 2026-12-22「未來新的一律自動審稿，不要讓我手動」）。 */
  review: boolean;
  /** 校稿每個月最多花幾美元。 */
  reviewUsd: number;
};
export const DEFAULT_MEDIA_TR: MediaTrSettings = { running: true, paid: false, monthlyUsd: 5, dailyUsd: 0.2, freeShare: 70, ytPerDay: 10, parallel: 3, glossary: "安麗、寰宇、紐崔萊、雅芝、白金、鑽石、翡翠、藍寶石、OPP", cc: true, ccDefaultOn: false, ccSize: 2, ccChars: 18, bgAudio: true, review: true, reviewUsd: 50 };
export function normalizeMediaTr(raw: unknown): MediaTrSettings {
  const o = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const num = (v: unknown, d: number, lo: number, hi: number) => (typeof v === "number" && Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : d);
  const d = DEFAULT_MEDIA_TR;
  return {
    running: typeof o.running === "boolean" ? o.running : d.running,
    paid: typeof o.paid === "boolean" ? o.paid : d.paid,
    monthlyUsd: Math.round(num(o.monthlyUsd, d.monthlyUsd, 0, 500) * 100) / 100,
    dailyUsd: Math.round(num(o.dailyUsd, d.dailyUsd, 0, 500) * 100) / 100,
    freeShare: Math.round(num(o.freeShare, d.freeShare, 10, 100)),
    ytPerDay: Math.round(num(o.ytPerDay, d.ytPerDay, 0, 500)),
    parallel: Math.round(num(o.parallel, d.parallel, 1, 6)),
    glossary: typeof o.glossary === "string" ? o.glossary.trim().slice(0, 300) : d.glossary,
    cc: typeof o.cc === "boolean" ? o.cc : d.cc,
    ccDefaultOn: typeof o.ccDefaultOn === "boolean" ? o.ccDefaultOn : d.ccDefaultOn,
    ccSize: Math.round(num(o.ccSize, d.ccSize, 1, 3)),
    ccChars: Math.round(num(o.ccChars, d.ccChars, 8, 30)),
    bgAudio: typeof o.bgAudio === "boolean" ? o.bgAudio : d.bgAudio,
    review: typeof o.review === "boolean" ? o.review : d.review,
    reviewUsd: Math.round(num(o.reviewUsd, d.reviewUsd, 0, 500)),
  };
}
/** 一個聲音來源目前的狀況。 */
export type MediaTrSource = { src: string; kind: MediaTrKind; label: string; status: MediaTrStatus; stage: string; pct: number; partsDone: number; partsTotal: number; note: string; minutes: number; updatedAt: string; /** 查詢清單才有：所屬課程名稱。 */ course?: string; /** 查詢清單才有：已完成而且有字幕時間軸（CC 字幕可用）。 */ timed?: boolean };
/** 逐字稿進度查詢（GET /admin/media-tr/list）：counts＝各分類數量（all 全部、done 已完成、doing 進行中、none 還沒做、bad 異常、nocc 已完成但沒有字幕時間軸）。 */
export type MediaTrList = { counts: Record<string, number>; total: number; items: MediaTrSource[] };
/** 一堂課程的統計（頁面再依系列、中心加總）。 */
export type MediaTrCourse = { id: string; title: string; series: string; centers: string[]; total: number; done: number; active: number; failed: number; minutes: number; doneMinutes: number; kinds: MediaTrKind[] };
export type MediaTrOverview = {
  settings: MediaTrSettings;
  /** 全站可以做逐字稿的聲音來源數、已完成數、估計總分鐘數。 */
  site: { total: number; done: number; minutes: number; doneMinutes: number };
  /** 乾淨世界的影片支數：自動略過，不轉逐字稿、不轉音檔（杜杜龍 2026-12-23），不算在上面的數字裡。 */
  skippedGj?: number;
  counts: Record<string, number>;
  /** 正在做與排隊中的（最多 30 筆，正在做的排前面）。 */
  active: MediaTrSource[];
  failed: MediaTrSource[];
  recent: MediaTrSource[];
  today: { minutes: number; freeUsed: number; freeCap: number; freeShareCap: number; stopped: boolean; resumesAt: string; /** 今天超過免費額度、要付費的金額（美元）。 */ paidUsd: number };
  month: { paidUsd: number; minutes: number };
  yt: { keySet: boolean; pointsMonth: number; usedToday: number };
  mux: { apiSet: boolean };
  /** Claude 校稿：已校完／可以校的支數、這個月花了幾美元。 */
  review: { done: number; total: number; usdMonth: number };
  /** 每分鐘聲音大約幾美元（估價用）。 */
  usdPerMinute: number;
};
/** Claude 二次校稿的狀況：raw＝目前顯示的是原始聽稿；usd＝這一支花了多少；changes＝改了哪些句子（after 空＝整句刪掉；只有簡體轉繁體的不列）。 */
export type MediaTrReview = { done: number; total: number; raw: boolean; usd: number; changes: { s: number; before: string; after: string }[] };
export type MediaTrText = { /** 後台整支看的時候才有。 */ review?: MediaTrReview; src: string; label: string; status: MediaTrStatus; partsDone: number; partsTotal: number; /** 每一段（一分鐘）的文字；m＝第幾分鐘開始。 */ parts: { m: number; text: string }[] };

/** 一句字幕：s／e＝影片本身的開始／結束秒數，t＝文字。 */
export type CaptionCue = { s: number; e: number; t: string };
/** 教材的 CC 字幕（GET /courses/…/lessons/…/captions）：enabled＝後台有開放字幕；cues 空＝這支還沒有帶時間軸的逐字稿。 */
export type LessonCaptions = { enabled: boolean; defaultOn: boolean; size: number; cues: CaptionCue[] };
/**
 * 把 Whisper 回傳的時間軸整理成字幕句子（[開始秒, 結束秒, 文字]，秒數從這一段聲音的開頭算起）。
 * 有逐字時間（words）就照「語意」切成短句（杜杜龍 2026-12-17 回報：原本湊滿字數就硬切，句子被切在中間）：
 * 1. 句號、問號、驚嘆號＝一定切；2. 逗號、頓號＝夠長（5 個字以上）就切；3. 講話停頓（兩個字之間隔 0.45 秒以上）＝切；
 * 4. 都沒有而快超過字數時：往後多看幾個字（最多超出 CC_OVER 個字）找標點或停頓；還是沒有，就退回這一句裡「停頓最長」的地方切。
 * 沒有逐字時間就用整段（segments）。
 */
export const CC_OVER = 5;
export function whisperCues(out: unknown, maxChars = 18): [number, number, string][] {
  const segs = ((out as { segments?: unknown })?.segments ?? []) as { start?: number; end?: number; text?: string; words?: { word?: string; start?: number; end?: number }[] }[];
  const r2 = (n: number) => Math.round(n * 100) / 100;
  const cues: [number, number, string][] = [];
  if (!Array.isArray(segs)) return cues;
  type W = { word: string; start: number; end: number };
  let run: W[] = [];
  const END = /[。！？!?]$/;
  const SOFT = /[，、；：,;:]$/;
  const emit = (ws: W[]) => {
    const text = ws.map((w) => w.word).join("").trim().replace(/^[，。、！？,.!?\s]+/, "");
    if (text && ws.length) cues.push([r2(ws[0]!.start), r2(Math.max(ws[ws.length - 1]!.end, ws[0]!.start + 0.3)), text]);
  };
  const cut = () => {
    let i = 0;
    while (i < run.length) {
      let len = 0;
      let pick = -1; // 在第幾個字後面切
      let softAt = -1;
      let gapAt = -1;
      let gapBest = 0.2;
      let anyAt = -1; // 沒有明顯停頓時的備案：這一帶「相對最長」的小停頓
      let anyBest = 0.02;
      let j = i;
      for (; j < run.length; j++) {
        const w = run[j]!;
        const word = w.word.trim();
        len += word.length;
        if (len > maxChars + CC_OVER && j > i) break;
        const gap = j + 1 < run.length ? run[j + 1]!.start - w.end : 0;
        if (END.test(word) && len >= 2) {
          pick = j;
          break;
        }
        if (len >= 5 && (SOFT.test(word) || gap >= 0.45)) {
          softAt = j;
          if (len >= maxChars * 0.5) break; // 夠長了，就在這個逗號／停頓切
        }
        if (len >= maxChars * 0.4 && len <= maxChars && gap > gapBest) (gapBest = gap), (gapAt = j);
        if (len >= maxChars * 0.3 && gap > anyBest) (anyBest = gap), (anyAt = j);
      }
      if (pick < 0) {
        if (j >= run.length && len <= maxChars + CC_OVER) pick = run.length - 1; // 剩下的整句放得下
        else if (softAt >= 0) pick = softAt;
        else if (gapAt >= 0) pick = gapAt;
        else if (anyAt >= 0) pick = anyAt; // 沒有明顯停頓：切在這一帶相對最長的小停頓（杜杜龍 2026-12-17：不可以湊滿固定字數就切）
        else {
          // 連一點點停頓都沒有（很少見）：把剩下的字平均分成幾句，不是「湊滿上限再切」
          let rest = 0;
          for (let k = i; k < run.length; k++) rest += run[k]!.word.trim().length;
          const want = Math.ceil(rest / Math.ceil(rest / maxChars));
          let l2 = 0;
          pick = i;
          for (let k = i; k < run.length; k++) {
            l2 += run[k]!.word.trim().length;
            pick = k;
            if (l2 >= want) break;
          }
        }
      }
      emit(run.slice(i, pick + 1));
      i = pick + 1;
    }
    run = [];
  };
  for (const sg of segs) {
    const words = (Array.isArray(sg.words) ? sg.words.filter((w) => typeof w.word === "string" && typeof w.start === "number" && typeof w.end === "number") : []) as W[];
    if (!words.length) {
      cut();
      const text = (sg.text ?? "").trim();
      if (text && typeof sg.start === "number" && typeof sg.end === "number") cues.push([r2(sg.start), r2(sg.end), text]);
      continue;
    }
    run.push(...words); // 跨段落接起來一起切（Whisper 的段落邊界常常不在句子結尾）
  }
  cut();
  return cues;
}

/**
 * 【永久規則・杜杜龍 2026-12-17】逐字稿／字幕的斷句：**不可以用固定字數切**，要照「停頓點」與「合理、完整的句子」切。
 * 全站只有這一套（教材、Line儲存櫃、純音檔、影片字幕、同步逐字稿都用它）：
 * - 有標點的文字（AI 整理過的逐字稿）→ `splitSentences`：句號、問號、驚嘆號、換行＝一定切；逗號、頓號＝這一句夠長才切；
 * - 沒有標點、只有逐字時間 → `whisperCues`：照講話停頓切；
 * - maxChars（後台「每句最多幾個字」）只是「一句太長時要不要在逗號或停頓分開」的上限，不是切點。
 */
export function splitSentences(text: string, maxChars = 18): string[] {
  const max = Math.max(6, maxChars || 18);
  const out: string[] = [];
  for (const para of text.split(/\n+/)) {
    const flat = para.trim();
    if (!flat) continue;
    const bits = flat.match(/[^。！？!?…，,；;、：:]+[。！？!?…，,；;、：:」』）)]*/g) ?? [flat];
    let cur = "";
    const push = () => {
      if (!cur) return;
      // 一整句沒有任何標點又太長：平均分成幾句（不是湊滿上限再切）
      if (cur.length > max + CC_OVER) {
        const n = Math.ceil(cur.length / max);
        for (let k = 0; k < n; k++) out.push(cur.slice(Math.round((k * cur.length) / n), Math.round(((k + 1) * cur.length) / n)));
      } else out.push(cur);
      cur = "";
    };
    for (const b of bits) {
      if (cur && cur.length >= 5 && cur.length + b.length > max) push();
      cur += b;
      if (/[。！？!?…][」』）)]*$/.test(cur)) push();
    }
    push();
  }
  return out;
}

/**
 * 把（整理過、或手動改過的）文字套回原本的字幕時間軸：原本每一句字幕有起訖秒數，等於知道「第幾個字大約在第幾秒」。
 * 新文字用 splitSentences 切成完整的句子，再**逐字比對**原本的字幕文字，找出每一句實際對到原本的哪幾個字、那幾個字在第幾秒。
 * （杜杜龍 2026-12-17 緊急修正：以前是照「這一句在整段文字的位置比例」換算時間，刪掉幾句之後剩下的句子會被拉長攤到整段時間，
 * 時間軸就全部錯位。現在刪掉的句子那段時間直接空著，沒刪的句子時間不變。）
 * 對不到任何字的句子（自己新加的話）排在前後兩句之間；整段幾乎都對不上（例如整段重寫）才退回照位置比例換算。
 */
export function retimeCues(old: [number, number, string][], text: string, maxChars: number): [number, number, string][] {
  const lines = splitSentences(text, maxChars);
  const all = lines.reduce((n, l) => n + l.length, 0);
  if (!old.length || !all) return [];
  const r2 = (x: number) => Math.round(x * 100) / 100;
  const clean = (l: string) => l.replace(/[，,、；;：:。]+$/, "").trim();
  const skip = /[\s\p{P}\p{S}]/u;
  // 原本字幕的每一個字（不含空白標點）和它的起訖秒數
  const oc: string[] = [];
  const os: number[] = [];
  const oe: number[] = [];
  for (const [s, e, t] of old) {
    const chars = [...t].filter((ch) => !skip.test(ch));
    chars.forEach((ch, i) => {
      oc.push(ch.toLowerCase());
      os.push(s + ((e - s) * i) / chars.length);
      oe.push(s + ((e - s) * (i + 1)) / chars.length);
    });
  }
  // 新文字的每一個字，和它屬於第幾句
  const nc: string[] = [];
  const nl: number[] = [];
  lines.forEach((l, li) => {
    for (const ch of l) if (!skip.test(ch)) (nc.push(ch.toLowerCase()), nl.push(li));
  });
  const N = nc.length;
  const M = oc.length;
  const first = new Array<number>(lines.length).fill(-1);
  const last = new Array<number>(lines.length).fill(-1);
  let matched = 0;
  if (N && M && N * M <= 16_000_000) {
    // 最長共同子序列：新文字的字依序對到原本的字
    const W = M + 1;
    const dp = new Uint16Array((N + 1) * W);
    for (let i = N - 1; i >= 0; i--) for (let j = M - 1; j >= 0; j--) dp[i * W + j] = nc[i] === oc[j] ? dp[(i + 1) * W + j + 1]! + 1 : Math.max(dp[(i + 1) * W + j]!, dp[i * W + j + 1]!);
    let i = 0;
    let j = 0;
    while (i < N && j < M) {
      if (nc[i] === oc[j]) {
        const li = nl[i]!;
        if (first[li]! < 0) first[li] = j;
        last[li] = j;
        matched++;
        i++;
        j++;
      } else if (dp[(i + 1) * W + j]! >= dp[i * W + j + 1]!) i++;
      else j++;
    }
  }
  if (matched < Math.max(1, N * 0.3)) {
    // 幾乎對不上（整段重寫）：照位置比例換算
    const total = old.reduce((n, c) => n + Math.max(1, c[2].length), 0);
    const timeAt = (frac: number) => {
      let pos = Math.min(1, Math.max(0, frac)) * total;
      for (const [s, e, t] of old) {
        const len = Math.max(1, t.length);
        if (pos <= len) return s + (pos / len) * (e - s);
        pos -= len;
      }
      return old[old.length - 1]![1];
    };
    let at = 0;
    return lines
      .map((l) => {
        const a = at / all;
        at += l.length;
        return [r2(timeAt(a)), r2(timeAt(at / all)), clean(l)] as [number, number, string];
      })
      .filter((c) => c[2]);
  }
  const begin = old[0]![0];
  const end = old[old.length - 1]![1];
  const out: [number, number, string][] = [];
  let prevEnd = begin;
  for (let li = 0; li < lines.length; li++) {
    let s: number;
    let e: number;
    if (first[li]! >= 0) {
      s = Math.max(prevEnd, os[first[li]!]!);
      e = Math.max(s, oe[last[li]!]!);
    } else {
      // 這一句對不到原本的字：放在前一句結束到下一句對得到的開始之間（連續幾句都對不到就平分）
      let k = li + 1;
      while (k < lines.length && first[k]! < 0) k++;
      const nextStart = k < lines.length ? Math.max(prevEnd, os[first[k]!]!) : Math.max(prevEnd, end);
      s = prevEnd;
      e = prevEnd + (nextStart - prevEnd) / (k - li);
    }
    prevEnd = e;
    const t = clean(lines[li]!);
    if (t) out.push([r2(s), r2(e), t]);
  }
  return out;
}
/** 這段文字的標點夠不夠多（夠＝可以照標點切成完整句子；不夠＝只能照講話停頓切）。 */
export const hasPunctuation = (text: string) => (text.match(/[。！？!?，,、；;]/g)?.length ?? 0) >= Math.max(1, text.length / 45);

// ---------- 逐字稿音檔容量（杜杜龍 2026-12-17；後台「逐字稿音檔容量」頁） ----------
/** 一支永久保存的 YouTube 聲音檔。 */
export type TrAudioFile = { videoId: string; bytes: number; /** 長度（秒；不知道＝0）。 */ seconds: number; createdAt: string; usedAt: string; /** 用在哪個教材／儲存櫃檔案（找不到＝空字串）。 */ title: string; /** 所屬課程（儲存櫃的＝「Line儲存櫃」；找不到＝空字串）。 */ where: string };
export type TrAudioStats = {
  /** 永久保存的 YouTube 聲音檔（永遠不刪）。 */
  kept: { count: number; bytes: number; seconds: number; files: TrAudioFile[]; byMonth: { month: string; count: number; bytes: number }[] };
  /** 轉文字時的暫存檔（轉完就刪）：儲存櫃上傳的聲音段、批次下載的暫存。正常接近 0。 */
  temp: { partCount: number; partBytes: number; batchCount: number; batchBytes: number };
  /** 雲端實際掃到的檔案（和上面的紀錄對帳；掃不完＝truncated）。 */
  r2: { keptCount: number; keptBytes: number; truncated: boolean } | null;
  /** 全站雲端儲存每月免費額度（GB）與超過後每 GB 每月美金。 */
  price: { freeGb: number; usdPerGb: number };
  /** Line儲存櫃逐字稿的進度（杜杜龍 2026-12-17：後台要看得到正在轉的檔案）：還沒轉完的全部＋最近轉好的 10 個。 */
  /** 儲存櫃逐字稿總計：已完成、進行中、失敗或暫停的筆數，與已轉好的分鐘數。 */ jobSum?: { done: number; running: number; failed: number; minutes: number }; jobs?: TrLockerJob[];
};
export type TrLockerJob = { itemId: string; name: string; owner: string; status: string; done: number; total: number; note: string; tries: number; updatedAt: string };

/**
 * 減少 AI 聽寫的「幻覺文字」（杜杜龍 2026-12-20 回報：幾乎每個音檔都有幾句沒講過的話、同一句重複出現）。
 * ① 呼叫 Whisper 時多帶的設定（只有 large-v3-turbo 收這些參數）：先偵測哪裡有人聲（沒人講話的地方不聽寫）、
 *    不拿前一句當提示（避免一句話一直重複的迴圈）、超過 2 秒的安靜不硬湊文字。
 */
export function whisperGuardOpts(model: string): Record<string, unknown> {
  return /large-v3-turbo/.test(model) ? { vad_filter: true, condition_on_previous_text: false, hallucination_silence_threshold: 2 } : {};
}

/** Whisper 在安靜或雜音時最常自己編出來的句子（影片網站的片尾字幕）。 */
const STOCK_HALLUCINATION = /(字幕由|字幕提供|字幕製作|Amara|請不吝|點[贊讚]訂閱|訂閱轉發|打賞支持|明鏡與點點|獨播劇場)/i;
const norm = (s: string) => s.replace(/[\s，。、！？；：,.!?;:「」『』“”"'（）()…-]/g, "");

/**
 * ② 聽寫回來後再過濾一次：拿掉 AI 自己也覺得「這裡沒有人講話」的句子、跟上一句一模一樣的重複句、
 * 照抄提示文字的句子、以及常見的片尾字幕幻覺。有拿掉東西時，整段文字照留下來的句子重新組。
 */
export function dropWhisperHallucinations<T>(out: T, prompt = ""): T {
  type Seg = { text?: string; no_speech_prob?: number; avg_logprob?: number; compression_ratio?: number };
  const o = out as { text?: string; segments?: Seg[] } | null;
  const segs = o?.segments;
  if (!o || !Array.isArray(segs) || !segs.length) return out;
  const p = norm(prompt);
  const keep: Seg[] = [];
  let last = "";
  for (const s of segs) {
    const t = norm(s.text ?? "");
    if (!t) continue;
    const silent = (s.no_speech_prob ?? 0) > 0.6 && (s.avg_logprob ?? 0) < -0.8;
    const loop = (s.compression_ratio ?? 0) > 2.4;
    const repeat = t.length >= 4 && t === last;
    const echo = t.length >= 6 && p.includes(t);
    if (silent || loop || repeat || echo || STOCK_HALLUCINATION.test(s.text ?? "")) continue;
    keep.push(s);
    last = t;
  }
  if (keep.length === segs.length) return out;
  return { ...o, segments: keep, text: keep.map((s) => (s.text ?? "").trim()).join("") } as T;
}
