/** AI 模型清單與各項工作選用的模型（超級管理員在「設定 → AI 中心」切換；選擇存在 ui_settings 的 ai_models 一筆 JSON）。
 * 2026-12-16 杜杜龍：「AI 模式」一鍵切換 Claude／Cloudflare。Claude 模式＝能用 Claude 的工作（CLAUDE_JOBS）一律用 Sonnet 最新版（CLAUDE_MODEL），
 * 其他（語音、語意搜尋）照舊用 Cloudflare；Claude 額度用完（Anthropic 回「credit balance」）自動切回 Cloudflare 模式並通知，
 * 之後每天試一次，額度恢復就自動切回 Claude（只限自動切走的；杜杜龍自己按切回 Cloudflare 的不會自動回來）。
 */
import Anthropic from "@anthropic-ai/sdk";
import type { D1Database } from "./d1.ts";

export type AiKind = "speech" | "text" | "embedding" | "vision";
export type AiModel = {
  id: string;
  name: string;
  vendor: string;
  kind: AiKind;
  /** 估計花費（約略值，實際以官方牌價為準） */
  cost: string;
  /** 花費等級，方便一眼比較 */
  costLevel: "低" | "中" | "高";
  strengths: string;
  bestFor: string;
  /** 用量換算成 Workers AI 的「點數」（neuron）；外部模型（Claude）沒有免費額度，所以沒有 */
  neurons?: { perMinute?: number; perMInput?: number; perMOutput?: number };
  /** 外部模型（Claude）的美元牌價（每百萬 token）；longInput／longOutput 是單次輸入超過 10 萬 token 時的牌價（Haiku） */
  usd?: { perMInput: number; perMOutput: number; longInput?: number; longOutput?: number };
  /** 需要另外申請金鑰（由杜杜龍在 Cloudflare 後台設定，不放程式裡） */
  needsKey: boolean;
};
/** uses＝這項工作實際用在哪些功能（畫面「用在」一列）；files＝呼叫 AI 的程式檔（自動測試比對，漏登記會不過）。 */
export type AiJob = { key: string; label: string; desc: string; kind: AiKind; default: string; uses: string[]; files: string[] };

export const AI_JOBS: AiJob[] = [
  { key: "transcribe", label: "逐字稿（語音轉文字）", desc: "把影片、音檔的聲音轉成逐字稿與字幕", uses: ["課程教材逐字稿與字幕", "Line雲端頻道的影片與音檔", "逐字稿批次"], files: ["transcribe.ts", "core/locker-transcribe.ts", "core/media-tr.ts"], kind: "speech", default: "@cf/openai/whisper-large-v3-turbo" },
  { key: "keywords", label: "關鍵字與文字整理", desc: "只讀文字的工作：抓關鍵字、寫重點摘要、比對錯字、聽懂你的一句話", uses: ["短影音關鍵字", "逐字稿重點摘要", "逐字稿詞庫建議", "短影音推薦「說一句話就能改」"], files: ["core/ai-ask.ts", "core/reel-keywords.ts", "core/reel-say.ts", "core/locker-transcribe.ts", "core/tr-edits.ts"], kind: "text", default: "@cf/meta/llama-3.3-70b-instruct-fp8-fast" },
  { key: "edm_vision", label: "EDM 與海報圖片辨識（文字與日期）", desc: "由 AI 讀出海報上的文字與日期，用於搜尋、讓 EDM 依活動日期排序", uses: ["中心 EDM", "LINE 傳來的活動海報", "照片與影片上的日期浮水印"], files: ["edm-vision.ts", "locker-stamp.ts"], kind: "vision", default: "@cf/meta/llama-4-scout-17b-16e-instruct" },
  { key: "photo_scene", label: "相簿照片場景辨識", desc: "相簿上傳的照片，由 AI 認出行為、場景、物品，用於搜尋（分類標籤＝場景）", uses: ["相簿照片搜尋"], files: ["scene-vision.ts"], kind: "vision", default: "@cf/meta/llama-3.2-11b-vision-instruct" },
  { key: "photo_ocr", label: "照片與文件圖片文字辨識（OCR）", desc: "由 AI 讀出圖片裡的文字（招牌、白板、包裝、簡報截圖…），用於搜尋", uses: ["相簿照片搜尋", "PDF、簡報、文件裡的圖片"], files: ["photo-ocr.ts", "core/doc-text.ts"], kind: "vision", default: "@cf/meta/llama-4-scout-17b-16e-instruct" },
  { key: "edm_structure", label: "EDM 文字整理（套入欄位格式）", desc: "把 EDM 辨識出的文字，照「設定 › AI 文字辨識」的欄位格式（日期、時間、主題、講師…）整理好，歸不進去的放「其他內容」；只讀文字、不看圖，所以很省額度", uses: ["中心 EDM 的活動資訊欄位"], files: ["edm-structure.ts"], kind: "text", default: "@cf/google/gemma-4-26b-a4b-it" },
  { key: "embedding", label: "語意搜尋", desc: "把文字轉成向量，讓搜尋「疼痛」也找得到「不舒服」", uses: ["全站搜尋", "相簿搜尋"], files: ["semantic-search.ts"], kind: "embedding", default: "@cf/baai/bge-m3" },
];

/**
 * 不能在 AI 中心選模型、但一樣會用到 AI 的工作（杜杜龍 2026-12-22「各項 AI 工作要更新，AI 挑封面沒有被列入」）。
 * 現在用哪個模型、有沒有開著，由 aiModelsView 即時算。after＝排在哪一項工作後面；route＝設定在哪一頁。
 * 新增任何會呼叫 AI 的功能，一定要登記在 AI_JOBS 的 uses／files 或這裡（tests/ai-models.test.ts 會檢查）。
 */
export type AiExtraJob = { key: string; after: string; label: string; desc: string; uses: string[]; files: string[]; route: string; routeLabel: string };
export const AI_EXTRA_JOBS: AiExtraJob[] = [
  { key: "polish", after: "transcribe", label: "逐字稿校對（改錯字、補標點、分段）", desc: "語音轉好文字後，再請 Claude 整理順。只有 Claude 模式才會做。", uses: ["Line雲端頻道的影片與音檔逐字稿"], files: ["core/locker-transcribe.ts"], route: "admin/transcribe-quota", routeLabel: "AI 逐字稿額度" },
  { key: "tr_review", after: "polish", label: "課程逐字稿二次校稿（改聽錯的字）", desc: "課程教材轉好文字後，再請 Claude 對照課程名稱、講者與詞庫，只改聽錯的句子。原始聽稿會保留。", uses: ["課程教材逐字稿與字幕", "逐字稿批次"], files: ["core/tr-review.ts"], route: "admin/media-tr-settings", routeLabel: "逐字稿批次設定" },
  { key: "cover_pick", after: "tr_review", label: "AI 挑封面（看圖評分）", desc: "從每支影片抽幾格畫面，由 AI 打分數，挑最好的當封面。", uses: ["課程教材影片封面", "Line雲端頻道影片封面"], files: ["core/cover-pick.ts"], route: "admin/cover-ai", routeLabel: "AI 挑封面" },
  { key: "cover_person", after: "cover_pick", label: "AI 挑封面（找出畫面裡的人）", desc: "評分前先找出人在哪裡、有沒有被切掉。固定用 Cloudflare，耗用很少。", uses: ["課程教材影片封面", "Line雲端頻道影片封面"], files: ["core/cover-pick.ts"], route: "admin/cover-ai", routeLabel: "AI 挑封面" },
];

export const AI_MODELS: AiModel[] = [
  { id: "@cf/openai/whisper-large-v3-turbo", name: "Whisper Large v3 Turbo", vendor: "Cloudflare（OpenAI 模型）", kind: "speech", cost: "約 US$0.0005／音訊分鐘（1 小時約 US$0.03）；每天免費額度約可轉 200 分鐘", costLevel: "低", strengths: "速度快、支援中文等 90 多種語言，準確度高", bestFor: "課程逐字稿的首選", neurons: { perMinute: 46.63 }, needsKey: false },
  { id: "@cf/openai/whisper", name: "Whisper（標準版）", vendor: "Cloudflare（OpenAI 模型）", kind: "speech", cost: "約 US$0.0005／音訊分鐘；每天免費額度約可轉 240 分鐘", costLevel: "低", strengths: "較舊的版本，點數略省，中文準確度略低", bestFor: "免費額度快不夠、對準確度要求不高時", neurons: { perMinute: 41.14 }, needsKey: false },
  { id: "@cf/meta/llama-3.1-8b-instruct-fp8-fast", name: "Llama 3.1 8B（快速版）", vendor: "Cloudflare（Meta 模型）", kind: "text", cost: "約 US$0.045／百萬字進、US$0.384／百萬字出", costLevel: "低", strengths: "速度快、最省額度；中文理解普通，偶爾抓錯重點", bestFor: "大量、簡單的整理（短關鍵字）", neurons: { perMInput: 4119, perMOutput: 34868 }, needsKey: false },
  { id: "@cf/google/gemma-4-26b-a4b-it", name: "Gemma 4 26B（A4B）", vendor: "Cloudflare（Google 模型）", kind: "text", cost: "約 US$0.10／百萬字進、US$0.30／百萬字出（整理一張 EDM 約 US$0.0003）；每天免費額度約可整理 300 張以上", costLevel: "低", strengths: "多語言、中文理解與照格式輸出 JSON 的能力比 Llama 8B 穩，價格卻只有 70B 的三分之一以下", bestFor: "EDM 文字整理（預設）、關鍵字與 hashtag", neurons: { perMInput: 9091, perMOutput: 27273 }, needsKey: false },
  { id: "@cf/meta/llama-3.3-70b-instruct-fp8-fast", name: "Llama 3.3 70B", vendor: "Cloudflare（Meta 模型）", kind: "text", cost: "約 US$0.293／百萬字進、US$2.253／百萬字出", costLevel: "中", strengths: "理解力與中文表現比 8B 好很多，仍在 Cloudflare 內不需金鑰", bestFor: "關鍵字、hashtag、摘要（預設）", neurons: { perMInput: 26668, perMOutput: 204805 }, needsKey: false },
  { id: "claude-haiku-5-5", name: "Claude Haiku 5.5", vendor: "Anthropic", kind: "text", cost: "US$0.10／百萬 token 進、US$0.50／百萬 token 出（單次輸入超過 10 萬 token 為 $0.50／$2.50）；需另外申請金鑰，沒有每日免費額度", costLevel: "低", strengths: "中文整理與歸納品質高、速度快，Claude 裡最便宜", bestFor: "品質要求較高的摘要與關鍵字", usd: { perMInput: 0.1, perMOutput: 0.5, longInput: 0.5, longOutput: 2.5 }, needsKey: true },
  { id: "claude-sonnet-5-6", name: "Claude Sonnet 5.6", vendor: "Anthropic", kind: "text", cost: "US$2／百萬 token 進、US$10／百萬 token 出；需另外申請金鑰，沒有每日免費額度", costLevel: "中", strengths: "理解與寫作最細緻，能處理很長的逐字稿", bestFor: "重要課程的精修摘要；比 Haiku 貴 20 倍，日常不建議", usd: { perMInput: 2, perMOutput: 10 }, needsKey: true },
  { id: "@cf/meta/llama-3.2-11b-vision-instruct", name: "Llama 3.2 11B Vision", vendor: "Cloudflare（Meta 模型）", kind: "vision", cost: "約 US$0.0485／百萬字進、US$0.676／百萬字出（辨識一張 EDM 約 US$0.0004）；每天免費額度約可辨識 80 張", costLevel: "低", strengths: "最省額度的視覺模型，能讀海報上的文字與日期；中文小字偶爾漏字", bestFor: "最省額度，但繁體中文常看錯字（杜杜龍 2026-11-26 回報），已不再是預設；第一次使用會自動同意 Meta 授權", neurons: { perMInput: 4409, perMOutput: 61455 }, needsKey: false },
  { id: "@cf/google/gemma-3-12b-it", name: "Gemma 3 12B", vendor: "Cloudflare（Google 模型）", kind: "vision", cost: "約 US$0.345／百萬字進、US$0.556／百萬字出（辨識一張 EDM 約 US$0.001）；每天免費額度約可辨識 35 張", costLevel: "中", strengths: "多語言（140 多種）圖文理解，中文海報文字辨識比 Llama 3.2 穩", bestFor: "海報字多、版面複雜，Llama 3.2 讀不準時改用", neurons: { perMInput: 31371, perMOutput: 50560 }, needsKey: false },
  { id: "@cf/meta/llama-4-scout-17b-16e-instruct", name: "Llama 4 Scout 17B", vendor: "Cloudflare（Meta 模型）", kind: "vision", cost: "約 US$0.27／百萬字進、US$0.85／百萬字出（辨識一張 EDM 約 US$0.001）；每天免費額度約可辨識 40 張", costLevel: "中", strengths: "原生多模態，圖片與文字理解最強，長日期、表格排版也讀得準", bestFor: "要求辨識準確、張數不多時", neurons: { perMInput: 24545, perMOutput: 77273 }, needsKey: false },
  { id: "@cf/baai/bge-m3", name: "BGE-M3", vendor: "Cloudflare（BAAI 模型）", kind: "embedding", cost: "約 US$0.0118／百萬字", costLevel: "低", strengths: "多語言（100 多種），中文與中英混用表現好", bestFor: "語意搜尋的首選（預設）", neurons: { perMInput: 1073 }, needsKey: false },
];

const KEY = "ai_models";
const USAGE_KEY = "ai_settings";
export type AiSelection = Record<string, string>;

/** Cloudflare Workers AI 每天免費 10,000 點，UTC 00:00（台灣時間 08:00）重新計算。 */
export const FREE_DAILY_NEURONS = 10000;
export const CAP_CHOICES = [5000, 7000, 9000] as const;
export type AiMode = "claude" | "cloudflare";
export type AiSettings = {
  /** 目前的 AI 模式。 */
  mode: AiMode;
  dailyCap: number;
  capEnabled: boolean;
  /** Claude 額度用完被系統自動切回 Cloudflare 的時間（杜杜龍自己切的＝空）；有值才會每天試一次自動切回 Claude。 */
  autoOffAt: string;
  /** 自動切回 Cloudflare 的原因（Anthropic 回的訊息，給畫面看）。 */
  autoOffReason: string;
  /** 最近一次「試試看 Claude 恢復了沒」的時間。 */
  probeAt: string;
  /** 額度恢復時自動切回 Claude（杜杜龍 2026-12-16 同意，預設開）。 */
  autoReturn: boolean;
  /** Claude 的投入程度（杜杜龍 2026-12-16 可選 低／中／高／超高）：越高想得越仔細、越慢、越花錢。 */
  claudeEffort: ClaudeEffort;
};
export type ClaudeEffort = "low" | "medium" | "high" | "xhigh";
export const CLAUDE_EFFORTS: { key: ClaudeEffort; label: string }[] = [
  { key: "low", label: "低" },
  { key: "medium", label: "中" },
  { key: "high", label: "高" },
  { key: "xhigh", label: "超高" },
];
export const DEFAULT_AI_SETTINGS: AiSettings = { mode: "cloudflare", dailyCap: 9000, capEnabled: true, autoOffAt: "", autoOffReason: "", probeAt: "", autoReturn: true, claudeEffort: "low" };

/** Claude 模式統一用的模型：Sonnet 最新版（杜杜龍 2026-12-16：「凡是能使用 Claude 的功能，一律用 Sonnet 最新版」）。 */
export const CLAUDE_MODEL = "claude-sonnet-5-6";
/** 能交給 Claude 的工作（語音轉文字、語意搜尋 Claude 沒有，固定 Cloudflare）。 */
export const CLAUDE_JOBS = ["keywords", "edm_vision", "photo_scene", "photo_ocr", "edm_structure"] as const;
export const isClaudeModel = (id: string) => id.startsWith("claude-");

export function defaultSelection(): AiSelection {
  return Object.fromEntries(AI_JOBS.map((j) => [j.key, j.default]));
}

/** 只接受「該工作種類」的已知模型，其他退回預設。 */
export function normalizeSelection(raw: unknown): AiSelection {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const out = defaultSelection();
  for (const j of AI_JOBS) {
    const m = AI_MODELS.find((x) => x.id === r[j.key]);
    if (m && m.kind === j.kind) out[j.key] = m.id;
  }
  return out;
}

/** 杜杜龍在畫面上選的 Cloudflare 模型（Cloudflare 模式用；Claude 模型不放這裡，選到的退回預設）。 */
export async function loadStoredSelection(db: D1Database): Promise<AiSelection> {
  const row = await db.prepare("SELECT value FROM ui_settings WHERE key = ?").bind(KEY).first<{ value: string }>();
  let sel: AiSelection;
  try {
    sel = normalizeSelection(row ? JSON.parse(row.value) : {});
  } catch {
    sel = defaultSelection();
  }
  for (const j of AI_JOBS) if (isClaudeModel(sel[j.key] ?? "")) sel[j.key] = j.default;
  return sel;
}

/** 各工作「現在實際要用」的模型：Claude 模式時能交給 Claude 的工作一律 CLAUDE_MODEL，其他照杜杜龍選的 Cloudflare 模型。 */
export async function loadSelection(db: D1Database): Promise<AiSelection> {
  const [sel, st] = await Promise.all([loadStoredSelection(db), loadSettings(db)]);
  if (st.mode === "claude") for (const k of CLAUDE_JOBS) sel[k] = CLAUDE_MODEL;
  return sel;
}

export async function saveSelection(db: D1Database, sel: AiSelection): Promise<void> {
  await db
    .prepare("INSERT INTO ui_settings (key, value, updated_at) VALUES (?, ?, strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at")
    .bind(KEY, JSON.stringify(sel))
    .run();
}

// ───────────── 每日免費額度控管 ─────────────

export function normalizeSettings(raw: unknown, base: AiSettings = DEFAULT_AI_SETTINGS): AiSettings {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const str = (v: unknown, d: string) => (typeof v === "string" ? v : d);
  // 舊設定只有 freeOnly：false＝當時用 Claude，換成 Claude 模式；其他一律 Cloudflare。
  const mode: AiMode = r.mode === "claude" || r.mode === "cloudflare" ? r.mode : r.freeOnly === false ? "claude" : base.mode;
  return {
    mode,
    capEnabled: r.capEnabled === undefined ? base.capEnabled : r.capEnabled === true,
    dailyCap: (CAP_CHOICES as readonly number[]).includes(r.dailyCap as number) ? (r.dailyCap as number) : base.dailyCap,
    autoOffAt: str(r.autoOffAt, base.autoOffAt),
    autoOffReason: str(r.autoOffReason, base.autoOffReason),
    probeAt: str(r.probeAt, base.probeAt),
    autoReturn: r.autoReturn === undefined ? base.autoReturn : r.autoReturn === true,
    claudeEffort: CLAUDE_EFFORTS.some((e) => e.key === r.claudeEffort) ? (r.claudeEffort as ClaudeEffort) : base.claudeEffort,
  };
}

export async function loadSettings(db: D1Database): Promise<AiSettings> {
  const row = await db.prepare("SELECT value FROM ui_settings WHERE key = ?").bind(USAGE_KEY).first<{ value: string }>();
  try {
    return normalizeSettings(row ? JSON.parse(row.value) : {});
  } catch {
    return { ...DEFAULT_AI_SETTINGS };
  }
}

export async function saveSettings(db: D1Database, st: AiSettings): Promise<void> {
  await db
    .prepare("INSERT INTO ui_settings (key, value, updated_at) VALUES (?, ?, strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at")
    .bind(USAGE_KEY, JSON.stringify(st))
    .run();
}

/** 用日期（UTC）當帳；跟 Cloudflare 的每日重置同一時刻，所以隔天自然歸零、自動恢復。 */
export const usageDay = (now = new Date()): string => now.toISOString().slice(0, 10);

export type AiWork = { minutes?: number; inputTokens?: number; outputTokens?: number };

/** 估算這次工作會用掉幾點；外部模型（沒有點數）回傳 null。 */
export function estimateNeurons(modelId: string, w: AiWork): number | null {
  const n = AI_MODELS.find((m) => m.id === modelId)?.neurons;
  if (!n) return null;
  return Math.ceil((w.minutes ?? 0) * (n.perMinute ?? 0) + ((w.inputTokens ?? 0) / 1e6) * (n.perMInput ?? 0) + ((w.outputTokens ?? 0) / 1e6) * (n.perMOutput ?? 0));
}

export async function todayUsed(db: D1Database, day = usageDay()): Promise<number> {
  const row = await db.prepare("SELECT neurons FROM ai_usage WHERE day = ?").bind(day).first<{ neurons: number }>();
  return row?.neurons ?? 0;
}

export class AiStopped extends Error {
  constructor(message: string) {
    super(message);
  }
}

/**
 * 呼叫 AI 之前先「預扣」額度：今天已用＋這次估算超過上限就拒絕（等隔天 UTC 00:00＝台灣 08:00 自動恢復）。
 * 開啟「只用免費額度」時，沒有免費額度的外部模型一律拒絕。
 * 預扣是一個原子操作，同時多個工作也不會一起衝過上限。
 */
export async function reserveAi(db: D1Database, modelId: string, w: AiWork, now = new Date()): Promise<number> {
  const st = await loadSettings(db);
  const est = estimateNeurons(modelId, w);
  if (est === null) {
    if (st.mode !== "claude") throw new AiStopped("目前是 Cloudflare 模式，不會使用 Claude");
    return 0;
  }
  const day = usageDay(now);
  await db.prepare("INSERT OR IGNORE INTO ai_usage (day, neurons) VALUES (?, 0)").bind(day).run();
  if (!st.capEnabled) {
    // 額度限制已關閉：照常記錄用量，但不擋（超過免費額度時由 Cloudflare 依方案處理，付費方案會計費）
    await db.prepare("UPDATE ai_usage SET neurons = neurons + ? WHERE day = ?").bind(est, day).run();
    return est;
  }
  const r = await db.prepare("UPDATE ai_usage SET neurons = neurons + ? WHERE day = ? AND neurons + ? <= ?").bind(est, day, est, st.dailyCap).run();
  if (r.meta?.changes === 0) throw new AiStopped("今天的 AI 免費額度已用完（自動停止），明天早上 8:00（台灣時間）自動恢復");
  return est;
}

/** 工作失敗時把預扣的點數還回去（Cloudflare 沒扣的話）。 */
export async function refundAi(db: D1Database, est: number, now = new Date()): Promise<void> {
  if (est > 0) await db.prepare("UPDATE ai_usage SET neurons = MAX(0, neurons - ?) WHERE day = ?").bind(est, usageDay(now)).run();
}

/** Cloudflare 回報「今天免費額度已用完」（錯誤 3036）時，把今天直接記成用完，之後的工作在隔天前都不會再送出。 */
export async function markExhausted(db: D1Database, now = new Date()): Promise<void> {
  const day = usageDay(now);
  await db.prepare("INSERT OR IGNORE INTO ai_usage (day, neurons) VALUES (?, 0)").bind(day).run();
  await db.prepare("UPDATE ai_usage SET neurons = MAX(neurons, ?) WHERE day = ?").bind(FREE_DAILY_NEURONS, day).run();
}

export async function usageSummary(db: D1Database, now = new Date()) {
  const st = await loadSettings(db);
  const used = await todayUsed(db, usageDay(now));
  const next = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1));
  const month = monthKey(now);
  const [spent, total] = await Promise.all([monthSpentMicro(db, month), totalSpentMicro(db)]);
  const nextMonth = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1));
  // capUsd／stopped／capChoices、freeOnly、claudeMonthlyCapUsd：舊版「AI 模型」頁還在正式站時用（AI 中心上線後可刪）
  const claude = { month, spentUsd: spent / 1e6, totalUsd: total / 1e6, freeUsd: CLAUDE_FREE_USD, resetsAt: nextMonth.toISOString(), model: CLAUDE_MODEL, capUsd: 0, stopped: false, capChoices: [] as number[] };
  return { ...st, freeOnly: st.mode !== "claude", claudeMonthlyCapUsd: 0, claudeJobs: CLAUDE_JOBS, claudeEfforts: CLAUDE_EFFORTS, claude, day: usageDay(now), used: Math.round(used), freeDaily: FREE_DAILY_NEURONS, stopped: st.capEnabled && used >= st.dailyCap, resumesAt: next.toISOString(), capChoices: CAP_CHOICES };
}

// ───────────── 金鑰／連線狀態與測試 ─────────────
import type { Env } from "./d1.ts";

export type AiKeyStatus = { key: "workers_ai" | "anthropic"; label: string; ready: boolean; need: string; steps: string };

/** 只回報「有沒有設定」，絕不回傳金鑰內容。 */
export function keyStatuses(env: Env): AiKeyStatus[] {
  return [
    { key: "workers_ai", label: "Cloudflare Workers AI", ready: !!env.AI, need: "不需要金鑰，只需綁定", steps: "已在程式設定檔綁定（名稱 AI），部署後即可使用；用量計入 Cloudflare 帳號的每日免費額度。" },
    {
      key: "anthropic",
      label: "Anthropic（Claude）",
      ready: !!env.ANTHROPIC_API_KEY,
      need: "需要 API 金鑰（Secret，名稱 ANTHROPIC_API_KEY）",
      steps: "1. 到 Anthropic 後台建立 API 金鑰　2. 到 Cloudflare 後台 → Workers 和 Pages → learn → 設定 → 變數和密碼 → 新增，類型選「密碼（Secret）」，名稱 ANTHROPIC_API_KEY，貼上金鑰後儲存　3. 回到這裡按「測試連線」。金鑰請直接貼在 Cloudflare 後台，不要貼在對話或程式裡。",
    },
  ];
}

/** 測試連線：送一個極小的請求（照樣經過額度閘門，用量計入今日）。成功回傳說明文字，失敗丟出 Error。 */
export async function testConnection(env: Env, db: D1Database, target: string): Promise<string> {
  if (target === "workers_ai") {
    if (!env.AI) throw new Error("尚未綁定 Workers AI（需重新部署）");
    const est = await reserveAi(db, "@cf/baai/bge-m3", { inputTokens: 5 });
    try {
      await env.AI.run("@cf/baai/bge-m3", { text: ["hi"] });
    } catch (e) {
      const msg = String((e as Error)?.message ?? e);
      if (/3036|daily free allocation/i.test(msg)) await markExhausted(db);
      else await refundAi(db, est);
      throw new Error(`Workers AI 連線失敗：${msg.slice(0, 200)}`);
    }
    return "Workers AI 連線成功";
  }
  if (target === "anthropic") {
    await claudeRequest(env, "claude-haiku-5-5", { prompt: "hi", maxTokens: 16 });
    return "Claude 連線成功";
  }
  throw new Error("不明的測試目標");
}

// ───────────── Claude 用量記帳（不設上限：杜杜龍 2026-12-16「用光為止，用完才自動切回 Cloudflare」） ─────────────
// 單位用「微美元」整數（1 美元＝1,000,000），避免小數誤差。月份以 UTC 計。只記帳給畫面看，不會擋。

/** Claude 的免費額度總共 100 美元（杜杜龍 2026-12-23：「免費額度只有100美元，滿了會自動暫停，然後需要另外儲值付費」）。只給畫面顯示；真正停下來是 Anthropic 說沒有餘額的時候。 */
export const CLAUDE_FREE_USD = 100;
/** 從開始用 Claude 到現在總共花了多少（免費額度當成一筆總額來算，不是每月重算）。 */
export async function totalSpentMicro(db: D1Database): Promise<number> {
  return (await db.prepare("SELECT COALESCE(SUM(micro_usd), 0) AS n FROM ai_spend").first<{ n: number }>())?.n ?? 0;
}

export const monthKey = (now = new Date()): string => now.toISOString().slice(0, 7);

export async function monthSpentMicro(db: D1Database, month = monthKey()): Promise<number> {
  const row = await db.prepare("SELECT micro_usd FROM ai_spend WHERE month = ?").bind(month).first<{ micro_usd: number }>();
  return row?.micro_usd ?? 0;
}

/** 保守估算 token 數：英數約 3 字元 1 token，中文等其他字元一字最多 2 token。 */
export function estimateTokens(text: string): number {
  let ascii = 0;
  let other = 0;
  for (const ch of text) {
    if (ch.charCodeAt(0) < 128) ascii++;
    else other++;
  }
  return Math.ceil(ascii / 3 + other * 2);
}

export type ClaudeUsage = { input_tokens?: number | null; output_tokens?: number | null; cache_creation_input_tokens?: number | null; cache_read_input_tokens?: number | null };

/** 依牌價換算微美元（無條件進位）。快取讀寫的 token 一律當一般輸入計價（保守）。 */
export function costMicroUsd(modelId: string, inputTokens: number, outputTokens: number): number {
  const u = AI_MODELS.find((m) => m.id === modelId)?.usd;
  if (!u) return 0;
  const long = u.longInput !== undefined && inputTokens > 100_000;
  const pin = long ? u.longInput! : u.perMInput;
  const pout = long ? u.longOutput! : u.perMOutput;
  return Math.ceil(inputTokens * pin + outputTokens * pout); // 每百萬 token 的美元＝每 token 的微美元
}

async function addSpend(db: D1Database, micro: number, now = new Date()): Promise<void> {
  if (micro <= 0) return;
  const month = monthKey(now);
  await db.prepare("INSERT INTO ai_spend (month, micro_usd) VALUES (?, ?) ON CONFLICT(month) DO UPDATE SET micro_usd = micro_usd + excluded.micro_usd").bind(month, micro).run();
}

/** Claude 額度用完（帳號沒有餘額）：呼叫端照「額度用完」處理（這一張退回排隊、這一輪停），下一輪自動改用 Cloudflare。 */
export class ClaudeExhausted extends AiStopped {}

/** Anthropic 回的錯誤是不是「額度用完／帳單問題」。官方沒有專用錯誤類別，只能看訊息。 */
export function isCreditError(status: number | undefined, message: string): boolean {
  return (status === 400 || status === 402 || status === 403) && /credit balance|billing|insufficient|purchase credits/i.test(message);
}

export type ClaudeImage = { bytes: Uint8Array; type: string };
const CLAUDE_IMAGE_TYPES = /^image\/(jpeg|png|gif|webp)$/;

/** 真正送出請求（不檢查模式、不切換）。images 會放在文字前面（官方建議圖片在前）。 */
export async function claudeRequest(env: Env, modelId: string, opts: { prompt: string; system?: string; maxTokens: number; images?: ClaudeImage[]; effort?: ClaudeEffort }): Promise<{ text: string; usage: ClaudeUsage; refused: boolean }> {
  if (!env.ANTHROPIC_API_KEY) throw new Error("尚未設定 ANTHROPIC_API_KEY");
  const client = new Anthropic({ apiKey: env.ANTHROPIC_API_KEY, maxRetries: 2 });
  const imgs = (opts.images ?? []).filter((i) => CLAUDE_IMAGE_TYPES.test(i.type) && i.bytes.length);
  const content: Anthropic.Beta.BetaContentBlockParam[] = [
    ...imgs.map((i): Anthropic.Beta.BetaImageBlockParam => ({ type: "image", source: { type: "base64", media_type: i.type as "image/jpeg", data: toB64(i.bytes) } })),
    { type: "text", text: opts.prompt },
  ];
  const sonnet = modelId === "claude-sonnet-5-6";
  const msg = await client.beta.messages.create({
    model: modelId,
    // 思考也算在 max_tokens 裡：多留空間，避免答案被截斷
    max_tokens: opts.maxTokens + 4000,
    ...(opts.system ? { system: opts.system } : {}),
    // 投入程度由「AI 中心」設定（預設低：抄字、整理欄位不需要深思，省錢又快）
    output_config: { effort: opts.effort ?? "low" },
    // 安全審查誤擋時，伺服器自動換備用模型重做（官方建議 Sonnet 預設開啟）
    ...(sonnet ? { betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" as const } : {}),
    messages: [{ role: "user", content }],
  });
  const text = msg.content.map((b) => (b.type === "text" ? b.text : "")).join("");
  return { text, usage: msg.usage as ClaudeUsage, refused: msg.stop_reason === "refusal" };
}

function toB64(bytes: Uint8Array): string {
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

/**
 * 呼叫 Claude 的唯一入口：只在 Claude 模式下送出，記下花費；額度用完就自動切回 Cloudflare 模式、通知杜杜龍，並丟 ClaudeExhausted。
 * 之後所有用到 Claude 的功能都必須走這裡，不可直接 fetch。
 */
export async function callClaude(env: Env, db: D1Database, modelId: string, opts: { prompt: string; system?: string; maxTokens: number; images?: ClaudeImage[] }): Promise<{ text: string; usage: ClaudeUsage; refused: boolean }> {
  await reserveAi(db, modelId, {}); // 不是 Claude 模式時在這裡被擋
  const { claudeEffort } = await loadSettings(db);
  let out: Awaited<ReturnType<typeof claudeRequest>>;
  try {
    out = await claudeRequest(env, modelId, { ...opts, effort: claudeEffort });
  } catch (e) {
    const status = e instanceof Anthropic.APIError ? e.status : undefined;
    const message = String((e as Error)?.message ?? e);
    if (isCreditError(status, message)) {
      await switchOffClaude(env, db, message.slice(0, 300));
      throw new ClaudeExhausted("Claude 額度用完了，已自動切回 Cloudflare 模式");
    }
    if (status === 401) await import("./core/owner-watch.ts").then((m) => m.recordIncident(db, "claude-key", "Claude 回覆金鑰不正確，AI 功能暫時不能用；請到 Cloudflare 後台更新金鑰"));
    if (status === 401) throw new AiStopped("Claude 金鑰不正確，請到「設定 › AI 中心」檢查");
    throw new Error(`Claude 連線失敗${status ? `（${status}）` : ""}：${message.slice(0, 200)}`);
  }
  const u = out.usage;
  await addSpend(db, costMicroUsd(modelId, (u.input_tokens ?? 0) + (u.cache_creation_input_tokens ?? 0) + (u.cache_read_input_tokens ?? 0), u.output_tokens ?? 0));
  return out;
}

// ───────────── AI 模式切換 ─────────────

/** 杜杜龍手動切換模式（手動切回 Cloudflare＝不會自動切回 Claude）。 */
export async function setMode(db: D1Database, mode: AiMode): Promise<AiSettings> {
  const st = await loadSettings(db);
  const next: AiSettings = { ...st, mode, autoOffAt: "", autoOffReason: "" };
  await saveSettings(db, next);
  return next;
}

/** Claude 額度用完：自動切回 Cloudflare，記下時間與原因，並通知超級管理員（同一次只通知一次）。 */
async function switchOffClaude(env: Env, db: D1Database, reason: string): Promise<void> {
  const st = await loadSettings(db);
  if (st.mode !== "claude") return;
  await saveSettings(db, { ...st, mode: "cloudflare", autoOffAt: new Date().toISOString(), autoOffReason: reason, probeAt: "" });
  await notifyAiMode(env, db, "Claude 額度用完，已自動切回 Cloudflare 免費模型", st.autoReturn ? "之後每天會自動試一次，額度恢復就自動切回 Claude" : "要再用 Claude 請到「設定 › AI 中心」切換");
}

/** 每天試一次（排程呼叫）：被自動切走的才試；成功就切回 Claude 並通知。 */
export async function probeClaudeDaily(env: Env, db: D1Database, now = new Date()): Promise<void> {
  const st = await loadSettings(db);
  if (st.mode !== "cloudflare" || !st.autoOffAt || !st.autoReturn || !env.ANTHROPIC_API_KEY) return;
  if (st.probeAt && now.getTime() - Date.parse(st.probeAt) < 20 * 3600_000) return;
  await saveSettings(db, { ...st, probeAt: now.toISOString() });
  try {
    await claudeRequest(env, "claude-haiku-5-5", { prompt: "hi", maxTokens: 16 });
  } catch {
    return; // 還不能用，明天再試
  }
  await saveSettings(db, { ...st, mode: "claude", autoOffAt: "", autoOffReason: "", probeAt: now.toISOString() });
  await notifyAiMode(env, db, "Claude 額度恢復了，已自動切回 Claude 模式", "AI 功能改回使用 Claude Sonnet");
}

async function notifyAiMode(_env: Env, db: D1Database, title: string, body: string): Promise<void> {
  try {
    const { adminSubs, notifyEach } = await import("./core/base.ts");
    const stmts = notifyEach(db, await adminSubs(db), "system", title, body, "/admin/ai-models");
    if (stmts.length) await db.batch(stmts);
  } catch {
    // 通知失敗不影響切換
  }
}
