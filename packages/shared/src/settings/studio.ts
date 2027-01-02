import { VDA_DAY, VDA_KBPS, VDA_KEEP, VDA_MIN, type VdaKeep } from "../vda.ts";
import { ASK_RULES, type AskRules, askRules } from "../ask-rules.ts";
import { AI_USES, type AiUse, type AiUseRule, type AiUseRules } from "../ai.ts";
import { AI_DAILY_MAX, AI_JOBS, ASK_CHARS_START, ASK_NOTICE_MAX, type AiJob, type AskBy, aiModel, isAiJob, isAskBy, isClaude } from "../ai-models.ts";
import { COVER_AI, COVER_MARK_KEYS, type CoverAiRules } from "../cover-ai.ts";
import { SPEND_OFF, type SpendRules } from "../spend.ts";
import { DOWNLOAD_FIRST, type DownloadWho, isDownloadWho } from "../gate-download.ts";
import { TRIM_RULES, type TrimRules } from "../trims.ts";
import { setting, shape } from "./def.ts";

/** 縮圖的格式與每月上限。寬度固定在伺服器程式裡（domains/media/thumbs.ts），不開放設定。 */
export type ThumbRules = {
  on: boolean;
  format: "webp" | "jpeg" | "avif";
  quality: number;
  /** 一個月最多新做幾張（Cloudflare 免費 5,000 張）；相簿照片最多用其中幾 %，留給封面。 */
  monthly: number;
  albumPct: number;
  /** 改版前就做好的那一批縮圖：格式和畫質都沒改時繼續用，不用全部重做。 */
  kept: { format: string; quality: number; sig: string };
};
const THUMBS: ThumbRules = { on: true, format: "webp", quality: 60, monthly: 5000, albumPct: 70, kept: { format: "", quality: 0, sig: "" } };
const thumbs = shape(THUMBS, { quality: [30, 95], monthly: [0, 1_000_000], albumPct: [0, 100] });

/** 下載教材檔案的規矩。 */
export type DownloadRules = {
  /** 下載連結幾秒內有效。 */
  ticketSec: number;
  /** 每人每天最多幾次、最多多少 MB；0＝不限。 */
  dailyCount: number;
  dailyMb: number;
  /** 從網址或雲端硬碟匯入的檔案，一個最大多少 MB。 */
  importMb: number;
  /** 檔案預設給誰下載；每一門課可以自己改（gate-download.ts）。 */
  who: Exclude<DownloadWho, "">;
};
const DOWNLOADS: DownloadRules = { ticketSec: 120, dailyCount: 30, dailyMb: 10240, importMb: 300, who: DOWNLOAD_FIRST as Exclude<DownloadWho, ""> };
const downloadRules = shape(DOWNLOADS, { ticketSec: [30, 3600], dailyCount: [0, 1000], dailyMb: [0, 1_000_000], importMb: [1, 2000] });

/** 短片：沒有切開始結束的影片，多少分鐘以內自動算短片（人指定過的不動）。改了要重算全部教材，所以從編輯工作室的「短片規則」頁改。 */
export type ShortRule = { maxMinutes: number };
const SHORTS: ShortRule = { maxMinutes: 15 };

/** AI：用 Claude 還是 Cloudflare、各項工作的模型、全站每天和每月的上限。 */
export type AiRules = {
  /** claude＝能交給 Claude 的工作都用它，額度用完自動改用 Cloudflare 的免費額度。 */
  mode: "claude" | "cloudflare";
  /** Claude 想多仔細：越高越慢、越花額度。 */
  effort: "low" | "medium" | "high" | "xhigh";
  /** 自動換走之後，額度恢復就自動換回來。 */
  autoReturn: boolean;
  /** 自動換走的時間和原因；人自己切換的是空白。 */
  offAt: string;
  offWhy: string;
  /** 人挑過的 Cloudflare 模型；沒寫＝用建議的。 */
  models: Partial<Record<AiJob, string>>;
  /** 會員問 AI 用哪一個、一題最多給它讀幾個字。 */
  askBy: AskBy;
  askChars: number;
  /** 置頂在每一個「問 AI」聊天室最上面的公告；空白＝不放。 */
  askNotice: string;
  /** 全站一天最多用幾點、一個月最多另外花幾美元（超過免費額度的部分）。 */
  daily: number;
  monthUsd: number;
};
const AI: AiRules = { mode: "claude", effort: "low", autoReturn: true, offAt: "", offWhy: "", models: {}, askBy: "claude-haiku-5-5", askNotice: "", askChars: ASK_CHARS_START, daily: 9000, monthUsd: 5 };
const aiRules = shape(AI, { daily: [0, AI_DAILY_MAX], monthUsd: [0, 50], askChars: [10_000, 300_000] });

/** 逐字稿一天幾分鐘（照舊的設定）：15% 以上才有，越高越多。 */
const MINUTES = Object.fromEntries(
  ["Percent_15", "Bronze", "Percent_18", "Percent_21", "Silver_Producer", "Gold_Producer", "Platinum", "Ruby", "Founders_Platinum", "Founders_Ruby", "Pearl", "Sapphire", "Founders_Sapphire", "Emerald", "Founders_Emerald", "Diamond"].map((code, i) => [code, i < 6 ? 1 + i * 2 : 16 + (i - 6) * 5]),
);
const USES: AiUseRules = {
  askCourse: { ranks: { "*": 1 }, others: 1, guest: 0, perYear: 0 },
  askPerson: { ranks: { "*": 1 }, others: 1, guest: 0, perYear: 0 },
  cards: { ranks: { "*": 1 }, others: 0, guest: 0, perYear: 0 },
  transcribe: { ranks: MINUTES, others: 0, guest: 0, perYear: 1 },
};
const rule = (def: AiUseRule, v: unknown): AiUseRule => {
  const s = (v ?? {}) as Partial<AiUseRule>;
  const n = (x: unknown, d: number) => (Number.isFinite(Number(x)) && x !== null && x !== "" && x !== undefined ? Math.min(1000, Math.max(0, Math.round(Number(x)))) : d);
  const ranks = s.ranks && typeof s.ranks === "object" ? Object.fromEntries(Object.entries(s.ranks).slice(0, 80).flatMap(([k, x]) => (Number.isFinite(n(x, NaN)) ? [[k, n(x, 0)]] : []))) : def.ranks;
  return { ranks, others: n(s.others, def.others), guest: n(s.guest, def.guest), perYear: n(s.perYear, def.perYear) };
};

export type PosterField = { name: string; hint: string };
const POSTER_FIELDS: PosterField[] = [
  { name: "日期", hint: "活動舉辦日期（含星期）" },
  { name: "時間", hint: "活動開始與結束時間；線上、現場時間不同要分開寫" },
  { name: "主題", hint: "活動名稱或演講主題（最大的標題）" },
  { name: "活動介紹", hint: "活動內容、特色、亮點的說明" },
  { name: "講師", hint: "主講人姓名與稱謂" },
  { name: "講師資歷", hint: "講師的經歷、獎銜、成就" },
  { name: "講師介紹", hint: "對講師的文字介紹" },
  { name: "地點", hint: "實體地址、場地名稱、線上連結或會議資訊" },
  { name: "費用", hint: "報名費、票價、是否免費" },
  { name: "主辦單位", hint: "主辦、協辦單位與聯絡方式" },
];

/** 逐字稿和字幕（後台「逐字稿設定」）。 */
export type SpeechRules = {
  /** 整批轉文字的總開關；會員自己的檔案不受影響。 */
  on: boolean;
  /** 整批最多用掉每天 AI 額度的百分之幾：留一些給問問題、讀海報。 */
  share: number;
  /** 白天（早上 8 點到晚上 10 點）最多先用到百分之幾：大家白天才會問 AI，晚上再把剩下的用完。 */
  dayShare: number;
  /** 同時轉幾段。 */
  parallel: number;
  /** 聽寫之前先告訴 AI 常出現的詞（詞庫勾了「先提示」的會排在前面）。 */
  words: string;
  /** 影片上的字幕：要不要有、一句最多幾個字。 */
  cc: boolean;
  ccChars: number;
  /** 請 Claude 自動校稿；一個月最多幾美元。 */
  polish: boolean;
  polishUsd: number;
};
const SPEECH: SpeechRules = { on: true, share: 90, dayShare: 90, parallel: 3, words: "安麗、寰宇、紐崔萊、雅芝、白金、鑽石、翡翠、藍寶石、OPP", cc: true, ccChars: 18, polish: true, polishUsd: 50 };
const speechRules = shape(SPEECH, { share: [10, 100], dayShare: [0, 100], parallel: [1, 6], ccChars: [10, 30], polishUsd: [0, 200] });

/** 自動取得 YouTube 的聲音（後台「YouTube 聲音」）：對方一天只給 500 點，所以一定有上限，不可以設成不限。 */
export type YtAudioRules = {
  on: boolean;
  /** 不等 AI：先把課程用到的影片一支一支拿好。關掉＝輪到要轉文字的那一支才去拿。 */
  ahead: boolean;
  /** 「先拿好」一天最多用幾點，0＝不限；有人在等的不算在內。 */
  aheadDay: number;
  /** 自動只拿幾分鐘以上的影片，0＝全部都拿；不到的先暫停，有人按「優先轉」才拿（杜杜龍 2027-01-02）。 */
  aheadMin: number;
  /** 一天最多幾點（MP3 一支 4 點，超過三小時的至少三倍）。 */
  rapidDay: number;
  /** 存成哪一種檔、音質（只有 MP3 能選）。 */
  format: VdaKeep;
  kbps: number;
  /** 收不收超過三小時的（至少扣三倍的點數）、最長幾分鐘。 */
  long: boolean;
  maxMin: number;
};
const YT_AUDIO: YtAudioRules = { on: true, ahead: true, aheadDay: 0, aheadMin: 60, rapidDay: 480, format: "m4a", kbps: 128, long: true, maxMin: 360 };
const ytAudioRules = shape(YT_AUDIO, { aheadDay: [0, VDA_DAY], aheadMin: [0, 180], rapidDay: [1, VDA_DAY], maxMin: [VDA_MIN.lo, VDA_MIN.hi] });

/** AI 挑影片封面（後台「AI 挑封面」）：比重一項一項整理，缺的用預設。 */
const coverAi = shape(COVER_AI, { samples: [4, 16], edge: [0, 20], look: [1, 8], perRun: [1, 20], daily: [1, 2000], minutes: [1, 8] });

/** 「studio」這一區的設定（誰負責見 docs/new/07-分工.md）。 */
export const studioSettings = {
  speech: setting<SpeechRules>(SPEECH, (v) => {
    const r = speechRules(v);
    return { ...r, words: r.words.trim().slice(0, 300) };
  }),
  ytAudio: setting<YtAudioRules>(YT_AUDIO, (v) => {
    const r = ytAudioRules(v);
    return { ...r, format: Object.hasOwn(VDA_KEEP, r.format) ? r.format : YT_AUDIO.format, kbps: (VDA_KBPS as readonly number[]).includes(r.kbps) ? r.kbps : YT_AUDIO.kbps };
  }),
  /** 文件的封面和文字（後台「文件封面和文字」）：要不要請 AI 讀插圖上的字。 */
  docs: setting({ pics: true }, shape({ pics: true }, {})),
  thumbs: setting(THUMBS, (v) => {
    const t = thumbs(v);
    return ["webp", "jpeg", "avif"].includes(t.format) ? t : { ...t, format: THUMBS.format };
  }),
  coverAi: setting<CoverAiRules>(COVER_AI, (v) => {
    const r = coverAi(v);
    const w = r.weights as Partial<CoverAiRules["weights"]>;
    const weights = Object.fromEntries(COVER_MARK_KEYS.map((k) => [k, Number.isFinite(w[k]) ? Math.min(50, Math.max(0, Math.round(w[k]!))) : COVER_AI.weights[k]])) as CoverAiRules["weights"];
    return { ...r, weights, extra: r.extra.slice(0, 300) };
  }),
  shorts: setting(SHORTS, shape(SHORTS, { maxMinutes: [1, 600] })),
  /** 切頭尾（後台「切頭尾設定」）：切點往外多留幾秒、先看開頭和結尾幾分鐘。 */
  trims: setting<TrimRules>(TRIM_RULES, shape(TRIM_RULES, { pad: [0, 15], least: [5, 300], head: [10, 40], tail: [5, 30], share: [10, 100] })),
  downloads: setting<DownloadRules>(DOWNLOADS, (v) => {
    const r = downloadRules(v);
    return { ...r, who: r.who && isDownloadWho(r.who) ? r.who : DOWNLOADS.who };
  }),
  /** 會多花錢的功能：預設全部關著（後台「雲端花費」）。 */
  spend: setting<SpendRules>(SPEND_OFF, shape(SPEND_OFF)),
  ai: setting<AiRules>(AI, (v) => {
    const r = aiRules(v);
    const models = Object.fromEntries(Object.entries(r.models).filter(([k, id]) => isAiJob(k) && typeof id === "string" && !isClaude(id) && aiModel(id)?.kind === AI_JOBS[k].kind && id !== AI_JOBS[k].model));
    return { ...r, mode: r.mode === "claude" ? r.mode : "cloudflare", askBy: isAskBy(r.askBy) ? r.askBy : AI.askBy, effort: ["low", "medium", "high", "xhigh"].includes(r.effort) ? r.effort : AI.effort, askNotice: r.askNotice.slice(0, ASK_NOTICE_MAX), models };
  }),
  /** 後台「問 AI」那一頁（用哪一個 AI、公告在 ai，一天幾次在 aiUses）。 */
  ask: setting<AskRules>(ASK_RULES, askRules),
  /** 海報上的字要整理成哪些欄位（日期、時間、主題…），hint 是告訴 AI 這一欄放什麼。 */
  posterFields: setting<{ list: PosterField[] }>({ list: POSTER_FIELDS }, (v) => {
    const seen = new Set<string>(["其他內容"]);
    const said = (v as { list?: unknown } | undefined)?.list;
    const list = (Array.isArray(said) ? (said as Partial<PosterField>[]) : []).flatMap((x) => {
      const name = String(x?.name ?? "").trim().slice(0, 20);
      if (!name || seen.has(name)) return [];
      seen.add(name);
      return [{ name, hint: String(x.hint ?? "").trim().slice(0, 120) }];
    });
    return { list: list.length ? list.slice(0, 20) : POSTER_FIELDS };
  }),
  /** 會員用的 AI 一天幾次，照獎銜（後台「AI 使用次數」）。 */
  aiUses: setting(USES, (v) => Object.fromEntries((Object.keys(AI_USES) as AiUse[]).map((k) => [k, rule(USES[k], (v as Partial<AiUseRules> | undefined)?.[k])])) as AiUseRules),
};
