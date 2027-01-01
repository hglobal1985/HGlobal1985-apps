/**
 * 後台「問 AI」那一頁的全部設定（杜杜龍 2026-12-28：問 AI 的功能集中在同一個地方，每一項都可以自己改）。
 * 用哪一個 AI、一題讀幾個字、公告在 ai 設定；每一級獎銜一天幾次在 aiUses。
 */
import { twDay } from "./time.ts";

/** 這一題的次數怎麼算的：每一種在回答下面寫一句。空白＝以前問的，不寫。 */
export type AskHow = "" | "ai" | "new" | "gift" | "hit" | "paid" | "mine" | "old" | "fixed";
export type AskSays = { hit: string; paid: string; fresh: string; failed: string; done: string };
export type AskRules = {
  /** 全站可不可以問；關掉時會員看到 offWhy。 */
  on: boolean;
  offWhy: string;
  /** AI 讀哪些課：true＝提問的人不能看的也讀（大家拿到同一份答案）；false＝只讀他看得到的，答案依權限分開存。 */
  all: boolean;
  /** 一樣的問題用存好的答案；問影片、問整堂課也一樣。 */
  reuse: boolean;
  reuseCourse: boolean;
  /** 逐字稿改過字以後要重新回答。 */
  typo: boolean;
  /** 拿存好的答案也扣次數；有新內容重新回答要扣；次數用完還可以拿存好的。 */
  chargeHit: boolean;
  chargeNew: boolean;
  spentOk: boolean;
  /** 問的問題被別人用滿 GIFT_AT 次，多送他一次。 */
  gift: boolean;
  addon: boolean;
  course: boolean;
  listen: boolean;
  keep: boolean;
  vote: boolean;
  /** 他不能看的課，出處也寫出那一句話。 */
  quoteLocked: boolean;
  showLeft: boolean;
  showFree: boolean;
  /** 回答下面的小字；【次數】會換成還剩幾次。 */
  says: AskSays;
  /** 上台者要這個獎銜以上（獎銜代碼）才可以被問（杜杜龍 2026-12-28）；none＝不限。 */
  minRank: string;
  /** 問一位上台者時，他只是「主持」的教材也讀（杜杜龍 2026-12-31：平常不讀，主持串場不是他的分享）。 */
  host: boolean;
  /** 敏感話題：問題裡有這些詞就直接回 fixed，不問 AI、不扣次數。 */
  guard: boolean;
  words: string[];
  fixed: string;
  /** 收集「課裡沒講到」的問題。 */
  miss: boolean;
  /** 每天幾點（台灣時間）恢復次數，四種 AI 次數都照這個。 */
  hour: number;
  /** 不給 AI 讀的課（課程編號）。 */
  skip: string[];
  /** AI 出題（扭蛋和「全部題目」用的）：開了才自己出。要花 Claude 的額度，所以一開始是關的，杜杜龍看過估計多少錢自己打開。 */
  makes: boolean;
  /** 每一堂課的逐字稿至少出幾題。 */
  least: number;
  /** 搖一搖抽扭蛋：要搖多用力（1～5）、連續搖幾秒才抽，免得不小心就抽了（杜杜龍 2026-12-31）。 */
  shakeHard: number;
  shakeSec: number;
  /** 扭蛋的音樂、音效預設多大聲（百分比，杜杜龍 2027-01-01：音樂太大聲，兩個分開調）；100＝做好時的大小。 */
  songVol: number;
  sfxVol: number;
  /** 畫面上放幾顆扭蛋（杜杜龍 2027-01-01：25 顆）。 */
  eggs: number;
  /** 連點扭蛋送問 AI 的次數：每 tapPer 下送 tapGive 次，一天最多 tapDay 次；隔 tapGap 秒以內都算連續，每 tapBoom 下放一次煙火。 */
  tapGift: boolean;
  tapPer: number;
  tapGive: number;
  tapDay: number;
  tapGap: number;
  tapBoom: number;
  /** 扭蛋連點排行榜要不要開、列前幾名（杜杜龍 2027-01-01）。 */
  tapRank: boolean;
  tapTop: number;
  /** 每週前三名各送幾次問 AI（杜杜龍 2027-01-02）；0＝那一名不送。 */
  rankGift: boolean;
  rank1: number;
  rank2: number;
  rank3: number;
};
/** 第一、二、三名各送幾次；沒開就是空的。 */
export const rankPrizes = (r: Pick<AskRules, "tapRank" | "rankGift" | "rank1" | "rank2" | "rank3">): number[] => (r.tapRank && r.rankGift ? [r.rank1, r.rank2, r.rank3] : []);
/** 扭蛋那幾項可以調的範圍。 */
export const GACHA_RANGE = { eggs: [5, 40], tapPer: [5, 200], tapGive: [1, 10], tapDay: [1, 50], tapGap: [0.5, 3], tapBoom: [3, 50], tapTop: [3, 50], rank1: [0, 50], rank2: [0, 50], rank3: [0, 50] } as const;
/** 扭蛋聲音可以調的範圍、一格多少。 */
export const VOLUME = { max: 150, step: 5 } as const;
/** 扭蛋搖多用力：第幾級要搖到每秒平方幾公尺（拿著走路大約 3～6，用力甩 20 以上）。 */
export const SHAKE_FORCE = [12, 15, 18, 22, 27] as const;
export const SHAKE_SAY = ["輕輕搖", "一般", "用力", "很用力", "使盡全力"] as const;
export const SHAKE_SEC = [0.5, 5] as const;
/** 每一堂可以設成最少幾題、最多幾題。 */
export const ASK_LEAST = [3, 30] as const;
export const GIFT_AT = 5;
export const ASK_SAY_MAX = 80;
export const ASK_FIXED_MAX = 200;
export const ASK_WORDS_MAX = 100;
export const LEFT_MARK = "【次數】";
export const HOUR_MARK = "【時間】";
/** 次數算在哪一天：恢復的時間以前，還算前一天的。 */
export const aiDay = (ms: number, hour: number): string => twDay(ms - hour * 3600_000);
export const clockText = (h: number): string => (h === 0 ? "半夜 12 點" : h === 12 ? "中午 12 點" : h < 5 ? `凌晨 ${h} 點` : h < 12 ? `早上 ${h} 點` : h < 18 ? `下午 ${h - 12} 點` : `晚上 ${h - 12} 點`);
/** 句子裡的【時間】換成幾點恢復。 */
export const withHour = (text: string, hour: number): string => text.replaceAll(HOUR_MARK, clockText(hour));
export const ASK_RULES: AskRules = {
  on: true, offWhy: "「問 AI」暫停中，請稍後再回來",
  all: true, reuse: true, reuseCourse: true, typo: false,
  chargeHit: false, chargeNew: true, spentOk: true, gift: false,
  addon: true, course: true, listen: true, keep: true, vote: true, quoteLocked: false,
  showLeft: true, showFree: true,
  says: {
    hit: "此問題先前已有夥伴提問，本次優惠，不扣次數。今日尚可提問【次數】次。",
    paid: "本次提問使用 1 次。今日尚可提問【次數】次。",
    fresh: "講師有新的分享，本次重新整理回答，使用 1 次。今日尚可提問【次數】次。",
    failed: "本次未能順利回答，不扣次數。",
    done: "今日提問次數已使用完畢，【時間】恢復。",
  },
  minRank: "Percent_21", host: false,
  guard: true, words: ["收入", "保證", "治療", "療效"], fixed: "這類問題請向你的上線或公司正式管道確認。",
  miss: true, hour: 6, skip: [], makes: false, least: 10, shakeHard: 3, shakeSec: 1.5, songVol: 25, sfxVol: 100,
  eggs: 25, tapGift: true, tapPer: 20, tapGive: 1, tapDay: 3, tapGap: 1, tapBoom: 5, tapRank: true, tapTop: 10, rankGift: true, rank1: 10, rank2: 5, rank3: 3,
};
/** 後台可以改的五句：名稱照這裡，順序也是。 */
export const ASK_SAYS: Record<keyof AskSays, string> = { hit: "免扣次數", paid: "扣次數", fresh: "講師有新內容，重新回答", failed: "沒有回答成功", done: "次數用完" };

const line = (v: unknown, def: string, max: number): string => (typeof v === "string" && v.trim() ? v.trim().slice(0, max) : def);
const volume = (v: unknown, def: number): number => (typeof v === "number" && Number.isFinite(v) ? Math.min(VOLUME.max, Math.max(0, Math.round(v))) : def);
/** 範圍裡的數字；沒填、看不懂的用建議值。 */
const between = (v: unknown, def: number, min: number, max: number, whole: boolean): number => (typeof v === "number" && Number.isFinite(v) ? Math.min(max, Math.max(min, whole ? Math.round(v) : Math.round(v * 10) / 10)) : def);
const words = (v: unknown, def: string[], max: number, size: number): string[] => (Array.isArray(v) ? [...new Set(v.filter((x): x is string => typeof x === "string").map((x) => x.trim().slice(0, size)).filter(Boolean))].slice(0, max) : def);
/** 整理成合法的值：空白的句子回到建議的那一句。 */
export function askRules(v: unknown): AskRules {
  const s = (v && typeof v === "object" ? v : {}) as Partial<AskRules>;
  const out = { ...ASK_RULES } as Record<string, unknown>;
  for (const [k, def] of Object.entries(ASK_RULES)) if (typeof def === "boolean" && typeof s[k as keyof AskRules] === "boolean") out[k] = s[k as keyof AskRules];
  const says = (s.says ?? {}) as Partial<AskSays>;
  return {
    ...(out as AskRules),
    minRank: typeof s.minRank === "string" && /^[\w-]{1,40}$/.test(s.minRank) ? s.minRank : ASK_RULES.minRank,
    hour: Number.isInteger(s.hour) && s.hour! >= 0 && s.hour! <= 23 ? s.hour! : ASK_RULES.hour,
    offWhy: line(s.offWhy, ASK_RULES.offWhy, ASK_SAY_MAX),
    says: Object.fromEntries(Object.entries(ASK_RULES.says).map(([k, def]) => [k, line(says[k as keyof AskSays], def, ASK_SAY_MAX)])) as AskSays,
    fixed: line(s.fixed, ASK_RULES.fixed, ASK_FIXED_MAX),
    words: words(s.words, ASK_RULES.words, ASK_WORDS_MAX, 20),
    skip: words(s.skip, ASK_RULES.skip, 500, 60),
    shakeHard: Number.isInteger(s.shakeHard) && s.shakeHard! >= 1 && s.shakeHard! <= SHAKE_FORCE.length ? s.shakeHard! : ASK_RULES.shakeHard,
    shakeSec: typeof s.shakeSec === "number" && Number.isFinite(s.shakeSec) ? Math.min(SHAKE_SEC[1], Math.max(SHAKE_SEC[0], s.shakeSec)) : ASK_RULES.shakeSec,
    songVol: volume(s.songVol, ASK_RULES.songVol),
    sfxVol: volume(s.sfxVol, ASK_RULES.sfxVol),
    ...(Object.fromEntries(Object.entries(GACHA_RANGE).map(([k, [min, max]]) => [k, between(s[k as keyof typeof GACHA_RANGE], ASK_RULES[k as keyof typeof GACHA_RANGE], min, max, k !== "tapGap")])) as Record<keyof typeof GACHA_RANGE, number>),
    least: Number.isInteger(s.least) ? Math.min(ASK_LEAST[1], Math.max(ASK_LEAST[0], s.least!)) : ASK_RULES.least,
  };
}
/** 這個問題碰到哪一個敏感的詞；沒有就空白。 */
export const guardWord = (r: Pick<AskRules, "guard" | "words">, question: string): string => {
  const q = question.replace(/\s+/g, "").toLowerCase();
  return r.guard ? (r.words.find((w) => q.includes(w.replace(/\s+/g, "").toLowerCase())) ?? "") : "";
};
/**
 * 回答下面那一句。left：還剩幾次（null＝不限）；undefined＝不寫次數（不是最新的那一題、暫時查不到、後台關掉）。
 * 有【次數】的那一句，不寫次數時整句拿掉。
 */
export function howSay(how: AskHow, says: AskSays, left: number | null | undefined): string {
  const tail = `今日尚可提問${LEFT_MARK}次。`;
  const said: Record<AskHow, string> = {
    "": "", ai: says.paid, paid: says.paid, hit: says.hit, new: says.fresh,
    gift: `講師有新的分享，本次重新整理回答，不扣次數。${tail}`,
    mine: `這一題你之前問過，不扣次數。${tail}`,
    old: "這是之前整理的回答，不扣次數。講師已有新的分享，次數恢復後可取得更新版本。",
    fixed: "本次為固定回覆，不扣次數。",
  };
  const parts = said[how].split(/(?<=[。！？!?])/);
  return parts
    .flatMap((x) => (!x.includes(LEFT_MARK) ? [x] : left === undefined ? [] : left === null ? ["今日提問不限次數。"] : [x.replaceAll(LEFT_MARK, String(left))]))
    .join("")
    .trim();
}
