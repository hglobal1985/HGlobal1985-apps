/** 會員用的 AI：每一種一天可以用幾次。照獎銜設定，也可以單獨給某一位（後台「AI 使用次數」）。 */
import type { AiJob, AskBy } from "./ai-models.ts";
import type { Card, RankStep } from "./member.ts";
import { isSuper } from "./member.ts";

/**
 * 會員自己按的 AI 功能。新增一種一定要登記在這裡：沒登記的，伺服器不會放行，後台也看不到。
 * years＝年資每多一年多給一點（目前只有轉逐字稿有）。
 */
export const AI_USES = {
  askCourse: { label: "問這堂課", unit: "次", desc: "用這堂課講過的話回答，附上是哪一段說的", years: false },
  askPerson: { label: "問 AI 講師", unit: "次", desc: "用這位講師分享過的內容回答", years: false },
  cards: { label: "做重點卡和小測驗", unit: "次", desc: "每堂課只做一次，做好大家都看得到；按的人算一次", years: false },
  transcribe: { label: "雲端檔案轉逐字稿", unit: "分鐘", desc: "照聲音的長度算", years: true },
} as const satisfies Record<string, { label: string; unit: "次" | "分鐘"; desc: string; years: boolean }>;
export type AiUse = keyof typeof AI_USES;
export const isAiUse = (k: unknown): k is AiUse => typeof k === "string" && Object.hasOwn(AI_USES, k);

/** 一天可以用多少（0＝不能用）。ranks 沒寫的獎銜跟比他低的最近一級一樣，"*"＝最低的起點；others＝非寰宇的會員，guest＝沒有登入。 */
export type AiUseRule = { ranks: Record<string, number>; others: number; guest: number; perYear: number };
export type AiUseRules = Record<AiUse, AiUseRule>;
/** 單獨給某一位時寫 -1＝不限。 */
export const NO_LIMIT = -1;

/** 滿幾年（台灣日期）；和頭像旁邊的年資泡泡同一個算法。 */
export function yearsSince(since: string | null | undefined, today: string): number {
  if (!since || !/^\d{4}-\d{2}-\d{2}/.test(since)) return 0;
  return Math.max(0, Number(today.slice(0, 4)) - Number(since.slice(0, 4)) - (today.slice(5) < since.slice(5, 10) ? 1 : 0));
}
/** 這一級獎銜填多少；沒填就往下找最近一級，都沒有＝0。 */
export function ruleAt(rule: AiUseRule, level: number, steps: readonly Pick<RankStep, "code" | "level">[]): number {
  let best = { level: -1, n: rule.ranks["*"] ?? 0 };
  for (const s of steps) {
    const n = rule.ranks[s.code];
    if (n !== undefined && s.level <= level && s.level > best.level) best = { level: s.level, n };
  }
  return best.n;
}
/** 這個人一天可以用多少；null＝不限（杜杜龍、創辦人、單獨設成不限的）。extra＝單獨多給他的。 */
export function aiAllowance(rule: AiUseRule, who: Pick<Card, "kind" | "rankLevel" | "since" | "founder" | "roles"> | null, steps: readonly Pick<RankStep, "code" | "level">[], extra: number, today: string): number | null {
  if (!who) return rule.guest;
  if (extra === NO_LIMIT || who.founder || isSuper(who)) return null;
  const base = who.kind === "partner" ? ruleAt(rule, who.rankLevel, steps) : rule.others;
  return base + (base > 0 && who.kind === "partner" ? yearsSince(who.since, today) * rule.perYear : 0) + Math.max(0, extra);
}

/** 按之前就看得到的「今天還剩幾次」。left null＝不限；unsure＝會員中心暫時沒回答，不可以說他不能用。 */
export type AiLeft = { use: AiUse; label: string; unit: "次" | "分鐘"; max: number | null; used: number; left: number | null; unsure: boolean };

/** GET /admin/ai/uses：後台「AI 使用次數」整頁要的。 */
export type AiUsesView = {
  /** 存的時候一起送回來：不一樣＝有人先改過了。 */
  ver: number;
  uses: { key: AiUse; label: string; unit: "次" | "分鐘"; desc: string; years: boolean; /** 今天大家總共用了多少、幾個人用。 */ today: number; people: number }[];
  ranks: { code: string; name: string }[];
  rules: AiUseRules;
  /** 單獨給的：n＝每天多給多少，-1＝不限。 */
  extras: AiExtra[];
};
export type AiExtra = { member: string; name: string; avatar: string | null; rank: string; center: string; use: AiUse; n: number; note: string };

/** GET /admin/ai：後台「AI 中心」。調高每日或每月上限時，要把畫面上寫的「最多可能多花」一起送回來（agree），對得上才會改。 */
export type AiView = {
  ver: number;
  mode: "claude" | "cloudflare";
  effort: "low" | "medium" | "high" | "xhigh";
  autoReturn: boolean;
  /** Claude 額度用完、金鑰不對時自動換成 Cloudflare 的時間和原因；空白＝沒有。 */
  offAt: string;
  offWhy: string;
  claudeReady: boolean;
  /** 會員問 AI：用哪一個、一題最多讀幾個字；rest＝現在問不了的原因（空白＝可以問）。 */
  ask: { by: AskBy; chars: number; rest: string; notice: string };
  daily: { cap: number; used: number; paid: number; free: number; full: boolean; /** 讀不到額度＝全部停下來。 */ readable: boolean; resumesAt: string };
  /** off＝免費額度以外的 AI 關著的原因（空白＝打開了）：關著就不會多花錢，上限是打開以後才用到。 */
  month: { usd: number; capUsd: number; off: string };
  claude: { month: number; total: number; free: number };
  /** now＝現在實際用的模型名稱；model＝選的 Cloudflare 模型；today＝今天做了幾次、用掉幾點。 */
  jobs: { key: AiJob; label: string; desc: string; now: string; model: string; claude: boolean; choices: { id: string; name: string; note: string }[]; today: { n: number; neurons: number } }[];
};
