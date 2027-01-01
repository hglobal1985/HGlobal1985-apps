/**
 * Video Download API 可以調的參數（後台「YouTube 聲音」）：自動拿的設定、自己下載一支，前台的選單和伺服器的檢查都看這一份。
 * 沒有放進來的：金鑰（放主機機密）、上傳到自己的空間（我們自己會存，不用它傳）。
 */
/** 自動拿的只能是這兩種：別的格式轉不了文字，iPhone 也不能播。 */
export const VDA_KEEP = { mp3: "MP3（建議）", m4a: "M4A" } as const;
export type VdaKeep = keyof typeof VDA_KEEP;
/** units＝扣的錢是 MP3 的幾倍（進位成整數，次數上限照這個算）。 */
type Format = { label: string; kind: "sound" | "video"; units: number };
export const VDA_FORMATS = {
  mp3: { label: "MP3", kind: "sound", units: 1 }, m4a: { label: "M4A", kind: "sound", units: 1 }, aac: { label: "AAC", kind: "sound", units: 1 }, webm: { label: "WebM 聲音", kind: "sound", units: 1 },
  opus: { label: "Opus", kind: "sound", units: 1 }, ogg: { label: "OGG", kind: "sound", units: 1 }, vorbis: { label: "Vorbis", kind: "sound", units: 1 },
  flac: { label: "FLAC（不失真，檔案很大）", kind: "sound", units: 1 }, wav: { label: "WAV（不失真，檔案最大）", kind: "sound", units: 1 },
  "1080": { label: "MP4 1080p", kind: "video", units: 1 }, "720": { label: "MP4 720p", kind: "video", units: 1 }, "480": { label: "MP4 480p", kind: "video", units: 1 },
  "360": { label: "MP4 360p", kind: "video", units: 1 }, "240": { label: "MP4 240p", kind: "video", units: 1 }, "144": { label: "MP4 144p", kind: "video", units: 1 },
  "1440": { label: "MP4 1440p", kind: "video", units: 2 }, mp44k: { label: "MP4 4K", kind: "video", units: 2 }, mp48k: { label: "MP4 8K", kind: "video", units: 2 },
  "4k": { label: "WebM 4K", kind: "video", units: 2 }, "8k": { label: "WebM 8K", kind: "video", units: 2 },
  MOV1440: { label: "MOV 1440p", kind: "video", units: 2 }, MOV1080: { label: "MOV 1080p", kind: "video", units: 1 }, MOV720: { label: "MOV 720p", kind: "video", units: 1 },
  MOV480: { label: "MOV 480p", kind: "video", units: 1 }, MOV360: { label: "MOV 360p", kind: "video", units: 1 },
} as const satisfies Record<string, Format>;
export type VdaFormat = keyof typeof VDA_FORMATS;
/** 音質（kbps）：越高檔案越大。沒有指定的話對方會給 320。 */
export const VDA_KBPS = [64, 128, 192, 256, 320] as const;
const LANGS = {
  "zh-TW": "中文（台灣）", "zh-CN": "中文（中國）", "zh-HK": "中文（香港）", en: "英文", ja: "日文", ko: "韓文", th: "泰文", vi: "越南文", id: "印尼文", ms: "馬來文", fil: "菲律賓文", "en-US": "英文（美國）", "en-GB": "英文（英國）", "en-IN": "英文（印度）",
  es: "西班牙文", "es-419": "西班牙文（拉丁美洲）", "es-US": "西班牙文（美國）", fr: "法文", "fr-CA": "法文（加拿大）", de: "德文", it: "義大利文", pt: "葡萄牙文（巴西）", "pt-PT": "葡萄牙文（葡萄牙）", ru: "俄文", ar: "阿拉伯文", hi: "印地文",
  af: "南非荷蘭文", az: "亞塞拜然文", bs: "波士尼亞文", ca: "加泰隆尼亞文", cs: "捷克文", da: "丹麥文", et: "愛沙尼亞文", eu: "巴斯克文", gl: "加利西亞文", hr: "克羅埃西亞文", zu: "祖魯文", is: "冰島文", sw: "史瓦希里文", lv: "拉脫維亞文", lt: "立陶宛文", hu: "匈牙利文",
  nl: "荷蘭文", no: "挪威文", uz: "烏茲別克文", pl: "波蘭文", ro: "羅馬尼亞文", sq: "阿爾巴尼亞文", sk: "斯洛伐克文", sl: "斯洛維尼亞文", sr: "塞爾維亞文", "sr-Latn": "塞爾維亞文（拉丁字母）", fi: "芬蘭文", sv: "瑞典文", tr: "土耳其文", be: "白俄羅斯文", bg: "保加利亞文",
  ky: "吉爾吉斯文", kk: "哈薩克文", mk: "馬其頓文", mn: "蒙古文", uk: "烏克蘭文", el: "希臘文", hy: "亞美尼亞文", iw: "希伯來文", ur: "烏爾都文", fa: "波斯文", ne: "尼泊爾文", mr: "馬拉提文", as: "阿薩姆文", bn: "孟加拉文", pa: "旁遮普文", gu: "古吉拉特文",
  or: "歐利亞文", ta: "坦米爾文", te: "泰盧固文", kn: "坎那達文", ml: "馬拉雅拉姆文", si: "僧伽羅文", lo: "寮文", my: "緬甸文", ka: "喬治亞文", am: "阿姆哈拉文", km: "高棉文",
} as const;
export const VDA_LANGS: Readonly<Record<string, string>> = LANGS;
export const VDA_MIN = { lo: 10, hi: 1439 } as const;

/** 自己下載一支：貼網址，參數自己選。 */
export type VdaAsk = {
  url: string;
  format: VdaFormat;
  /** 聲音才有用。 */
  kbps: number;
  /** 空白＝原本的聲音。 */
  lang: string;
  /** 只要某一段：第幾秒到第幾秒；0＝從頭、到最後。 */
  from: number;
  to: number;
  /** 收不收超過時間限制的長影片（至少扣三倍的錢）、最長幾分鐘。 */
  long: boolean;
  maxMin: number;
  /** 影片才有用：拿不到選的畫質就不要（不扣錢）。 */
  exact: boolean;
  /** 取某一段影片、別的網站：畫面和聲音分成兩個檔。 */
  split: boolean;
};
export const VDA_ASK: VdaAsk = { url: "", format: "mp3", kbps: 128, lang: "", from: 0, to: 0, long: false, maxMin: 180, exact: false, split: false };
const kindOf = (f: VdaFormat): Format["kind"] => VDA_FORMATS[f].kind;
/** 這個參數現在有沒有用；沒有用的寫原因（畫面變灰，不藏起來）。 */
export function vdaWhy(a: VdaAsk): { kbps: string; exact: string; split: string } {
  const sound = kindOf(a.format) === "sound";
  const clip = a.from > 0 || a.to > 0;
  const yt = /^https?:\/\/([a-z]+\.)?(youtube\.com|youtu\.be)\//i.test(a.url.trim());
  const split = sound ? "選影片格式才有用" : yt && !clip ? "YouTube 的影片要選「只要某一段」才有用" : "";
  const exact = sound ? "選影片格式才有用" : !yt && a.url.trim() ? "只有 YouTube 的影片能用" : a.split && !split ? "和「畫面、聲音分開」不能一起用" : clip && !["360", "480", "720", "1080"].includes(a.format) ? "只要某一段的時候，MP4 360p～1080p 才能用" : "";
  return { kbps: sound ? "" : "選聲音格式才有用", exact, split };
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
