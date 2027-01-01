/**
 * 取 YouTube 聲音的服務（RapidAPI 上的 YouTube Info & Download API）可以調的參數（後台「YouTube 聲音」）：自動拿的設定、自己下載一支，前台的選單和伺服器的檢查都看這一份。
 * 沒有放進來的：金鑰（放主機機密）；聲音的語言、一定要這個畫質，從 RapidAPI 走沒有這兩樣。
 */
/**
 * 自動拿的存成哪一種：別的格式轉不了文字，iPhone 也不能播。
 * small＝對方不能直接給這種（不能選單聲道、取樣率），先拿 M4A，再請轉檔主機壓小，只留壓好的那一份（杜杜龍 2027-01-01）。
 */
export const VDA_KEEP = { small: "M4A 48（22.05 kHz、單聲道）", m4a: "M4A 128（雙聲道，最省點數）", mp3: "MP3" } as const;
export type VdaKeep = keyof typeof VDA_KEEP;
/** units＝一支扣幾點。 */
type Format = { label: string; kind: "sound" | "video"; units: number };
export const VDA_FORMATS = {
  mp3: { label: "MP3", kind: "sound", units: 4 }, m4a: { label: "M4A", kind: "sound", units: 3 }, aac: { label: "AAC", kind: "sound", units: 4 }, webm: { label: "WebM 聲音", kind: "sound", units: 4 },
  opus: { label: "Opus", kind: "sound", units: 4 }, ogg: { label: "OGG", kind: "sound", units: 4 },
  flac: { label: "FLAC（不失真，檔案很大）", kind: "sound", units: 4 }, wav: { label: "WAV（不失真，檔案最大）", kind: "sound", units: 4 },
  "1080": { label: "MP4 1080p", kind: "video", units: 4 }, "720": { label: "MP4 720p", kind: "video", units: 4 }, "480": { label: "MP4 480p", kind: "video", units: 4 },
  "360": { label: "MP4 360p", kind: "video", units: 4 }, "240": { label: "MP4 240p", kind: "video", units: 4 }, "144": { label: "MP4 144p", kind: "video", units: 4 },
  "1440": { label: "MP4 1440p", kind: "video", units: 6 }, "4k": { label: "MP4 4K", kind: "video", units: 7 }, mp48k: { label: "MP4 8K", kind: "video", units: 7 }, "8k": { label: "WebM 8K", kind: "video", units: 7 },
  MOV1440: { label: "MOV 1440p", kind: "video", units: 6 }, MOV1080: { label: "MOV 1080p", kind: "video", units: 4 }, MOV720: { label: "MOV 720p", kind: "video", units: 4 },
  MOV480: { label: "MOV 480p", kind: "video", units: 4 }, MOV360: { label: "MOV 360p", kind: "video", units: 4 },
} as const satisfies Record<string, Format>;
export type VdaFormat = keyof typeof VDA_FORMATS;
/** 存成這一種，要向對方拿哪一種、一支幾點。 */
export const keepFrom = (k: VdaKeep): "mp3" | "m4a" => (k === "mp3" ? "mp3" : "m4a");
export const keepUnits = (k: VdaKeep): number => VDA_FORMATS[keepFrom(k)].units;
/** 免費方案一天幾點；用完對方就不給，不會多收錢。 */
export const VDA_DAY = 500;
/** 音質（kbps）：只有 MP3 有用，越高檔案越大。沒有指定的話對方會給 320。 */
export const VDA_KBPS = [64, 128, 192, 256, 320] as const;
export const VDA_MIN = { lo: 10, hi: 1439 } as const;

/** 自己下載一支：貼網址，參數自己選。 */
export type VdaAsk = {
  url: string;
  format: VdaFormat;
  /** 聲音才有用。 */
  kbps: number;
  /** 只要某一段：第幾秒到第幾秒；0＝從頭、到最後。 */
  from: number;
  to: number;
  /** 收不收超過時間限制的長影片（至少扣三倍的點數）、最長幾分鐘。 */
  long: boolean;
  maxMin: number;
  /** 取某一段影片、別的網站：畫面和聲音分成兩個檔。 */
  split: boolean;
};
export const VDA_ASK: VdaAsk = { url: "", format: "mp3", kbps: 128, from: 0, to: 0, long: false, maxMin: 180, split: false };
const kindOf = (f: VdaFormat): Format["kind"] => VDA_FORMATS[f].kind;
/** 這個參數現在有沒有用；沒有用的寫原因（畫面變灰，不藏起來）。 */
export function vdaWhy(a: VdaAsk): { kbps: string; split: string } {
  const clip = a.from > 0 || a.to > 0;
  const yt = /^https?:\/\/([a-z]+\.)?(youtube\.com|youtu\.be)\//i.test(a.url.trim());
  const split = kindOf(a.format) === "sound" ? "選影片格式才有用" : yt && !clip ? "YouTube 的影片要選「只要某一段」才有用" : "";
  return { kbps: a.format === "mp3" ? "" : "選 MP3 才能選音質", split };
}
/** 寫得對不對；空白＝可以送。 */
export function vdaWrong(a: VdaAsk): string {
  if (!/^https?:\/\/[^\s/]+\.[^\s/]+/i.test(a.url.trim()) || a.url.trim().length > 2000) return "請貼影片的網址";
  return a.to && a.to <= a.from ? "結束的時間要比開始晚" : "";
}
/** 下載到哪裡：link 有了＝做好了（一小時內有效）。 */
export type VdaStep = { id: number; job: string; done: boolean; link: string; title: string; note: string; percent: number };
/** 「1:30」「90」「1:02:03」→ 秒；看不懂是 null。 */
export function clockSec(t: string): number | null {
  const s = t.trim();
  if (!s) return 0;
  return /^\d+(:[0-5]?\d){0,2}$/.test(s) ? s.split(":").reduce((n, x) => n * 60 + Number(x), 0) : null;
}
