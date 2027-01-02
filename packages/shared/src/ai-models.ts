/** AI 模型和用量：有哪些模型、一次大約用掉多少、哪一項工作用哪個模型。後台「AI 中心」和伺服器都讀這一份。 */

/** Cloudflare 每天免費的點數（整個帳號共用），台灣早上八點重新計算；超過的每 1,000 點收 0.011 美元。 */
export const AI_FREE_DAILY = 10_000;
export const AI_USD_PER_1000 = 0.011;
export const AI_DAILY_MAX = 100_000;
/** Claude 的免費額度總共 100 美元（杜杜龍 2026-12-23）：用滿自動暫停，要另外儲值。只給畫面看，真正停下來是對方說沒有餘額。 */
export const CLAUDE_FREE_USD = 100;
export const USD_TWD = 32;

/** 金額一律往上取到分：寫在畫面上的「最多」不會比實際少。 */
const cents = (usd: number): number => Math.ceil(usd * 100 - 1e-6) / 100;
export const neuronsUsd = (n: number): number => cents((Math.max(0, n) / 1000) * AI_USD_PER_1000);
/** 每日上限設成這樣時，一天最多可能多花幾美元（免費額度以內是 0）。 */
export const extraUsd = (daily: number): number => neuronsUsd(daily - AI_FREE_DAILY);
/** 「US$0.27（約 NT$9）」 */
export const moneyText = (usd: number): string => `US$${usd.toFixed(2)}（約 NT$${Math.ceil(usd * USD_TWD - 1e-6)}）`;

export type AiKind = "speech" | "text" | "vision" | "embedding" | "detect";
export type AiModel = {
  id: string;
  name: string;
  kind: AiKind;
  /** 用在哪裡最適合（後台挑模型時看的一句話）。 */
  note: string;
  /** Cloudflare 模型：每分鐘、每百萬個輸入／輸出字（token）、每張圖幾點。 */
  neurons?: { minute?: number; input?: number; output?: number; image?: number };
  /** Claude：每百萬 token 幾美元；long＝一次輸入超過 10 萬 token 時。 */
  usd?: { input: number; output: number; long?: { input: number; output: number } };
};
export const AI_MODELS: readonly AiModel[] = [
  { id: "@cf/openai/whisper-large-v3-turbo", name: "Whisper Large v3 Turbo", kind: "speech", note: "轉中文最準；免費額度一天大約 200 分鐘", neurons: { minute: 46.63 } },
  { id: "@cf/openai/whisper", name: "Whisper 標準版", kind: "speech", note: "比較舊，中文差一點，一天大約 240 分鐘", neurons: { minute: 41.14 } },
  { id: "@cf/zai-org/glm-4.7-flash", name: "GLM 4.7 Flash", kind: "text", note: "讀得了很長的逐字稿，又便宜；回答問題用它", neurons: { input: 5500, output: 36_400 } },
  { id: "@cf/google/gemma-4-26b-a4b-it", name: "Gemma 4 26B", kind: "text", note: "照格式整理很穩，很省額度", neurons: { input: 9091, output: 27_273 } },
  { id: "@cf/meta/llama-3.3-70b-instruct-fp8-fast", name: "Llama 3.3 70B", kind: "text", note: "理解力好，額度用得比較快", neurons: { input: 26_668, output: 204_805 } },
  { id: "@cf/meta/llama-3.1-8b-instruct-fp8-fast", name: "Llama 3.1 8B 快速版", kind: "text", note: "最省額度，偶爾抓錯重點", neurons: { input: 4119, output: 34_868 } },
  { id: "@cf/meta/llama-4-scout-17b-16e-instruct", name: "Llama 4 Scout 17B", kind: "vision", note: "看圖讀字最準；免費額度一天大約 40 張", neurons: { input: 24_545, output: 77_273 } },
  { id: "@cf/google/gemma-3-12b-it", name: "Gemma 3 12B", kind: "vision", note: "字多、版面複雜的海報可以試；一天大約 35 張", neurons: { input: 31_371, output: 50_560 } },
  { id: "@cf/meta/llama-3.2-11b-vision-instruct", name: "Llama 3.2 11B 看圖版", kind: "vision", note: "認場景最省額度；讀繁體字容易看錯", neurons: { input: 4409, output: 61_455 } },
  { id: "@cf/baai/bge-m3", name: "BGE-M3", kind: "embedding", note: "把意思變成數字，搜「疼痛」也找得到「不舒服」", neurons: { input: 1073 } },
  { id: "@cf/facebook/detr-resnet-50", name: "DETR", kind: "detect", note: "找出畫面裡的人", neurons: { image: 0.69 } },
  { id: "claude-sonnet-5-6", name: "Claude Sonnet 5.6", kind: "text", note: "看圖、整理文字都最好；用 Claude 的額度", usd: { input: 2, output: 10 } },
  { id: "claude-haiku-5-5", name: "Claude Haiku 5.5", kind: "text", note: "最便宜的 Claude；會員問 AI 預設用它", usd: { input: 0.1, output: 0.5, long: { input: 0.5, output: 2.5 } } },
];
export const aiModel = (id: string): AiModel | undefined => AI_MODELS.find((m) => m.id === id);
/** Claude 模式統一用的模型：Sonnet 最新版（杜杜龍 2026-12-16）。 */
export const CLAUDE_MODEL = "claude-sonnet-5-6";
/** 每天試一次「額度恢復了沒」用的，最便宜。 */
export const CLAUDE_PROBE = "claude-haiku-5-5";
/** 背景整理、量很多的小事一律用最便宜的。 */
export const CLAUDE_CHEAP = "claude-haiku-5-5";
/** 「AI 聊天室公告」最多幾個字。 */
export const ASK_NOTICE_MAX = 200;
export const isClaude = (id: string): boolean => id.startsWith("claude-");

/**
 * 會用到 AI 的工作。每一次呼叫都要說是哪一項，沒登記的不能叫；後台「AI 中心」照這張表列出來。
 * claude＝Claude 模式時交給 Claude 做（語音、語意、找人 Claude 做不了，一律用 Cloudflare 的免費額度）；會員問 AI 用哪一個另外選（ASK_BY）。
 */
export const AI_JOBS = {
  transcribe: { label: "聲音轉文字", desc: "影片、聲音檔轉成逐字稿和字幕", kind: "speech", model: "@cf/openai/whisper-large-v3-turbo", claude: false },
  polish: { label: "逐字稿校對", desc: "改聽錯的字、補標點；原始聽稿一直留著", kind: "text", model: "@cf/meta/llama-3.3-70b-instruct-fp8-fast", claude: true },
  words: { label: "整理文字", desc: "影片的標籤、摘要、詞庫建議、聽懂你說的一句話", kind: "text", model: "@cf/meta/llama-3.3-70b-instruct-fp8-fast", claude: true },
  cards: { label: "重點卡和小測驗", desc: "一堂課只做一次，做好大家都看得到", kind: "text", model: "@cf/zai-org/glm-4.7-flash", claude: true },
  ask: { label: "問這堂課、問 AI 講師", desc: "只用逐字稿裡講過的回答，標出是哪一段說的", kind: "text", model: "@cf/zai-org/glm-4.7-flash", claude: true },
  poster: { label: "讀海報和 EDM 上的字", desc: "中心 EDM、LINE 傳來的活動海報、照片上的日期", kind: "vision", model: "@cf/meta/llama-4-scout-17b-16e-instruct", claude: true },
  posterFields: { label: "把 EDM 的字排進欄位", desc: "日期、時間、主題、講師…", kind: "text", model: "@cf/google/gemma-4-26b-a4b-it", claude: true },
  photoText: { label: "讀文件裡的圖", desc: "掃描的文件、簡報截圖上的字，搜尋用", kind: "vision", model: "@cf/meta/llama-4-scout-17b-16e-instruct", claude: true },
  photoScene: { label: "看照片", desc: "相簿照片上的字、活動日期、場景和行為，搜尋用", kind: "vision", model: "@cf/meta/llama-4-scout-17b-16e-instruct", claude: true },
  cover: { label: "挑影片封面", desc: "抽幾格畫面打分數，挑最好的一格", kind: "vision", model: "@cf/meta/llama-4-scout-17b-16e-instruct", claude: true },
  faces: { label: "找出畫面裡的人", desc: "挑封面之前先看人有沒有被切掉", kind: "detect", model: "@cf/facebook/detr-resnet-50", claude: false },
  trim: { label: "找影片的開頭和結尾", desc: "看逐字稿，找出正式內容從哪裡開始、到哪裡結束；只做草稿，你看過按發布才會切", kind: "text", model: "@cf/google/gemma-4-26b-a4b-it", claude: false },
  meaning: { label: "照意思找", desc: "搜尋時找得到意思相近的內容", kind: "embedding", model: "@cf/baai/bge-m3", claude: false },
} as const satisfies Record<string, { label: string; desc: string; kind: AiKind; model: string; claude: boolean }>;
export type AiJob = keyof typeof AI_JOBS;
export const isAiJob = (k: string): k is AiJob => Object.hasOwn(AI_JOBS, k);

/**
 * 會員問 AI 用哪一個（杜杜龍 2026-12-27：預設 Claude 最便宜的 Haiku，後台可以換 Sonnet；Cloudflare 的額度優先留給聲音轉文字，Claude 聽不了聲音）。
 * 選 Claude 的時候，Claude 用完了就先休息，不會偷偷改用 Cloudflare 的額度。
 */
export const ASK_BY = [
  { key: "claude-haiku-5-5", name: "Claude Haiku", note: "最便宜、最快" },
  { key: "claude-sonnet-5-6", name: "Claude Sonnet", note: "理解力更好，比較貴" },
  { key: "cloudflare", name: "Cloudflare", note: "會用掉轉逐字稿的免費額度" },
] as const;
export type AskBy = (typeof ASK_BY)[number]["key"];
export const isAskBy = (k: unknown): k is AskBy => ASK_BY.some((x) => x.key === k);
/** 問一題最多給 AI 讀幾個字：放得下就整份讀完，放不下先挑和問題最像的。兩種 Claude 一次都讀得下一百萬個 token（大約七十萬個中文字）。 */
export const ASK_CHARS = [30_000, 60_000, 150_000, 300_000] as const;
/** 六萬字大約是三到四小時的分享，剛好在 Haiku 的便宜價以內。 */
export const ASK_CHARS_START = 60_000;
/** 讀滿的時候，問一題大約幾美元（寧可多估：中文一個字算 1.4 個 token，加上回答）；用 Cloudflare 是 0。 */
export const askUsd = (by: AskBy, chars: number): number => claudeMicro(by, Math.round(chars * 1.4) + 1500, 1500) / 1e6;

/** 一次最多會用到多少：分鐘數、輸入和輸出的 token、圖片張數。寧可多估，做完會改成實際的。 */
export type AiWork = { minutes?: number; input?: number; output?: number; images?: number };
/** 幾點；沒登記用量的模型是 null（一律不呼叫）。 */
export function neuronsOf(id: string, w: AiWork): number | null {
  const n = aiModel(id)?.neurons;
  return n ? Math.ceil((w.minutes ?? 0) * (n.minute ?? 0) + ((w.input ?? 0) / 1e6) * (n.input ?? 0) + ((w.output ?? 0) / 1e6) * (n.output ?? 0) + (w.images ?? 0) * (n.image ?? 0)) : null;
}
/** Claude 花了多少：百萬分之一美元，往上取整。 */
export function claudeMicro(id: string, input: number, output: number): number {
  const u = aiModel(id)?.usd;
  if (!u) return 0;
  const p = u.long && input > 100_000 ? u.long : u;
  return Math.ceil(input * p.input + output * p.output);
}
/** 保守估算 token：英數大約三個字一個，中文一個字最多兩個。 */
export function tokensOf(text: string): number {
  let ascii = 0;
  for (let i = 0; i < text.length; i++) if (text.charCodeAt(i) < 128) ascii++;
  return Math.ceil(ascii / 3 + (text.length - ascii) * 2);
}
