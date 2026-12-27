/**
 * 【全站唯一出口】所有 Cloudflare AI 都要經過這裡的 runAi；別的檔案直接叫，測試不會過（tests/ai.test.ts 會掃描全部程式）。
 * 1. 先照「最多會用到多少」預扣，用一句有條件的 UPDATE 完成，扣成功才呼叫：同時跑很多件也不會一起衝過上限。
 * 2. 做完照實際用量修正；確定沒有執行的退回，不確定的（逾時、斷線）當成用掉了，不退。
 * 3. 讀不到上限、讀不到今天的用量、寫不進去：一律停，不放行。
 * 4. 超過免費額度的錢：先要後台「雲端花費」的開關打開（預設關著），再來才是杜杜龍調高的每日上限（另有每月上限），或他看過金額同意的那一次（ai_grants）。
 */
import { AI_FREE_DAILY, AI_JOBS, AI_USD_PER_1000, type AiJob, type AiWork, aiModel, neuronsOf } from "../../shared.ts";
import type { Base } from "../../kernel/base.ts";
import { row, run, st, write } from "../../kernel/db.ts";
import { logError } from "../../kernel/log.ts";
import { spendStop } from "../../kernel/spend.ts";

/** 同一件工作失敗後最多再試幾次。 */
export const RETRIES = 3;
export const WAIT_TEXT = "今天的免費額度用完了，明天早上 8 點後自動繼續";
const UNREADABLE = "讀不到今天的 AI 額度，先停下來，不會在不確定的時候使用 AI";

/** quota 今天用完、unreadable 讀不到額度、model 這個模型不能用、mode 現在不使用 Claude。 */
export type StopReason = "quota" | "unreadable" | "model" | "mode";
/** 沒有呼叫就停下來了：這件工作留在原地等，不算失敗，也不要一直重試。 */
export class AiStopped extends Error {
  reason: StopReason;
  constructor(message: string, reason: StopReason) {
    super(message);
    this.reason = reason;
  }
}
/** 呼叫了但沒有成功。gaveUp＝已經試滿，不要再試。 */
export class AiFailed extends Error {
  tries: number;
  gaveUp: boolean;
  constructor(message: string, tries = 0) {
    super(message);
    this.tries = tries;
    this.gaveUp = tries > RETRIES;
  }
}

export type AiRun = {
  /** 哪一項工作（packages/shared/src/ai-models.ts 的 AI_JOBS）。 */
  job: AiJob;
  /** 不寫＝後台替這項工作選的。 */
  model?: string;
  input: unknown;
  work: AiWork;
  /** 這件工作的名字（例 tr:影片:第幾段）：有給才會累計失敗次數。 */
  item?: string;
  /** 只能用到每日上限的百分之幾（逐字稿要留一些給別的功能）。 */
  share?: number;
  /** 可以用哪一個檔案的付費同意；免費額度用完才會用到。 */
  paidItem?: string;
};

/** 免費額度的日期（UTC）；台灣早上八點換日。 */
export const usageDay = (b: Pick<Base, "ms">): string => new Date(b.ms).toISOString().slice(0, 10);
export const resumesAt = (b: Pick<Base, "ms">): string => new Date((Math.floor(b.ms / 86_400_000) + 1) * 86_400_000).toISOString();
/** 這個月超過免費額度的點數。 */
const MONTH_OVER = `(SELECT COALESCE(SUM(MAX(0, m.neurons + m.paid - ${AI_FREE_DAILY})), 0) FROM ai_usage m WHERE m.day >= ?4 AND m.day <= ?2)`;
export const monthOver = async (b: Base): Promise<number> =>
  (await row<{ n: number }>(b.db, `SELECT COALESCE(SUM(MAX(0, neurons + paid - ${AI_FREE_DAILY})), 0) n FROM ai_usage WHERE day >= ? AND day <= ?`, `${usageDay(b).slice(0, 7)}-01`, usageDay(b)))?.n ?? 0;

/** month＝這個月最多可以超過免費額度幾點；pay＝可以用他同意付費的那一份。 */
export type Limits = { daily: number; month: number; pay: boolean };
export async function limits(b: Base): Promise<Limits> {
  try {
    const [r, stop] = await Promise.all([b.settings("ai"), spendStop(b, "ai")]);
    return { daily: r.daily, month: stop ? 0 : Math.floor((r.monthUsd / AI_USD_PER_1000) * 1000), pay: !stop };
  } catch (e) {
    b.after(logError(b, "ai limits", e), "記錄錯誤");
    throw new AiStopped(UNREADABLE, "unreadable");
  }
}
/** 這項工作現在用哪個 Cloudflare 模型。 */
export const modelFor = async (b: Base, job: AiJob): Promise<string> => (await b.settings("ai")).models[job] ?? AI_JOBS[job].model;

type Hold = { day: string; est: number; grant: string | null };
type Usage = { neurons: number; warn_at: string; full_at: string };
/** 預扣：先用免費額度那一份，用完才看有沒有付費同意。扣不到就停。 */
async function reserve(b: Base, o: AiRun, est: number, lim: Limits): Promise<Hold> {
  const day = usageDay(b);
  const top = Math.floor((lim.daily * Math.max(0, Math.min(100, o.share ?? 100))) / 100);
  const free = () =>
    row<Usage>(
      b.db,
      `UPDATE ai_usage SET neurons = neurons + ?1 WHERE day = ?2 AND neurons + ?1 <= ?3 AND (neurons + paid + ?1 <= ${AI_FREE_DAILY} OR ${MONTH_OVER} + ?1 <= ?5) RETURNING neurons, warn_at, full_at`,
      est, day, top, `${day.slice(0, 7)}-01`, lim.month,
    );
  let got = await free();
  let used = 0;
  if (!got) {
    // 可能是今天的第一件（還沒有今天這一列），或早上八點剛過很多件同時來：看起來還放得下就再扣一次，不可以誤當成用完。
    const cur = await row<{ neurons: number }>(b.db, "SELECT neurons FROM ai_usage WHERE day = ?", day);
    if (!cur) await run(b.db, "INSERT OR IGNORE INTO ai_usage (day) VALUES (?)", day);
    used = cur?.neurons ?? 0;
    if (used + est <= top) got = await free();
  }
  if (got) {
    // 背景工作自己有「最多用到幾成」（share），照計劃用過八成不是要提醒的事，不然整批轉文字每天晚上都會通知一次。
    const line = lim.daily * 0.8;
    if (got.neurons >= line && got.neurons - est < line && (o.share ?? 100) >= 100) await mark(b, day, "warn_at");
    return { day, est, grant: null };
  }
  // 連一件小工作都放不下＝今天用完了；只是這件特別大、放不下的不算。
  // 只是用到它自己那幾成（share）的也不算：別的功能還有額度可以用。
  if (used + Math.min(est, 300) > lim.daily) await mark(b, day, "full_at");
  const paid = o.paidItem && lim.pay ? await reserveGrant(b, o.paidItem, est) : null;
  if (!paid) throw new AiStopped(WAIT_TEXT, "quota");
  await run(b.db, "UPDATE ai_usage SET paid = paid + ? WHERE day = ?", est, day);
  return { day, est, grant: paid };
}
/** 付費那一份：同意還有效、這個檔案在同意書裡、加上去不超過同意的金額，在同一句裡檢查。 */
async function reserveGrant(b: Base, item: string, est: number): Promise<string | null> {
  const r = await row<{ id: string }>(
    b.db,
    "UPDATE ai_grants SET used = used + ?1 WHERE id = (SELECT g.id FROM ai_grant_items i JOIN ai_grants g ON g.id = i.grant_id WHERE i.item = ?2 AND g.status = 'active' AND g.until_at > ?3 ORDER BY g.approved_at DESC LIMIT 1) AND used + ?1 <= max_neurons RETURNING id",
    est, item, b.now,
  );
  if (r) return r.id;
  await run(b.db, "UPDATE ai_grants SET status = 'spent' WHERE status = 'active' AND used + ?1 > max_neurons AND id IN (SELECT grant_id FROM ai_grant_items WHERE item = ?2)", est, item);
  return null;
}
/** 做完改成實際用量，並記下是哪一項工作用掉的。改不了就照預扣的算，不影響已經拿到的結果。 */
async function settle(b: Base, h: Hold, actual: number, job: AiJob | null): Promise<void> {
  const delta = actual - h.est;
  try {
    await write(b.db, [
      delta && h.grant ? st(b.db, "UPDATE ai_grants SET used = MAX(0, used + ?) WHERE id = ?", delta, h.grant) : null,
      delta ? st(b.db, `UPDATE ai_usage SET ${h.grant ? "paid = MAX(0, paid + ?)" : "neurons = MAX(0, neurons + ?)"} WHERE day = ?`, delta, h.day) : null,
      job ? st(b.db, "INSERT INTO ai_job_days (day, job, n, neurons) VALUES (?1, ?2, 1, ?3) ON CONFLICT(day, job) DO UPDATE SET n = n + 1, neurons = neurons + ?3", h.day, job, actual) : null,
    ]);
  } catch (e) {
    await logError(b, "ai settle", e);
  }
}
/** 今天第一次用到八成、第一次用完：記下時間，主動提醒會照這個發一次（index.ts 的 watches）。 */
const mark = async (b: Base, day: string, col: "warn_at" | "full_at"): Promise<void> => {
  await run(b.db, `UPDATE ai_usage SET ${col} = ?1${col === "full_at" ? ", warn_at = CASE WHEN warn_at = '' THEN '-' ELSE warn_at END" : ""} WHERE day = ?2 AND ${col} = ''`, b.now, day).catch(() => undefined);
};

/** AI 回報的實際用量；沒寫就是 null（照預扣的算）。 */
function actualOf(model: string, res: unknown): number | null {
  const r = (res ?? {}) as { transcription_info?: { duration?: unknown }; usage?: { prompt_tokens?: unknown; completion_tokens?: unknown } };
  const sec = r.transcription_info?.duration;
  if (typeof sec === "number" && sec > 0) return neuronsOf(model, { minutes: sec / 60 });
  const u = r.usage;
  return u && typeof u.prompt_tokens === "number" && typeof u.completion_tokens === "number" && u.prompt_tokens + u.completion_tokens > 0 ? neuronsOf(model, { input: u.prompt_tokens, output: u.completion_tokens }) : null;
}
/** 還沒開始做就被擋下（額度、太忙、參數或模型不對）：確定沒有用掉。 */
const NOT_RUN = /\b(?:3003|3006|3036|3039|3040|3042|5004|5005|5007|5016|5018|5028)\b|daily free allocation|capacity temporarily/i;
const USED_UP = /\b3036\b|daily free allocation/i;
const NO_ACCESS = /\b5018\b|not allowed to access/i;
const NO_AGREE = /\b5016\b|model (?:agreement|terms)|must agree|not agreed/i;

export const triesOf = async (b: Base, item: string): Promise<number> => (await row<{ n: number }>(b.db, "SELECT n FROM ai_tries WHERE item = ?", item))?.n ?? 0;
export const noteFail = async (b: Base, item: string, why: string): Promise<number> =>
  (await row<{ n: number }>(b.db, "INSERT INTO ai_tries (item, n, note, at) VALUES (?1, 1, ?2, ?3) ON CONFLICT(item) DO UPDATE SET n = n + 1, note = excluded.note, at = excluded.at RETURNING n", item, why.slice(0, 200), b.now))?.n ?? 1;
/** 清掉失敗次數（按「重試」時）；prefix＝名字開頭一樣的全部清掉。 */
export const clearTries = (b: Base, item: string, prefix = false) => (prefix ? run(b.db, "DELETE FROM ai_tries WHERE item >= ?1 AND item < ?2", item, `${item}\uffff`) : run(b.db, "DELETE FROM ai_tries WHERE item = ?", item));

/** 呼叫 Cloudflare AI，回原始的回答。丟 AiStopped＝沒有呼叫（留在原地等）；丟 AiFailed＝叫了但沒成功。 */
export async function runAi<T>(b: Base, o: AiRun, agreed = false): Promise<T> {
  const ai = b.env.AI;
  if (!ai) throw new AiStopped("這裡沒有 AI 可以用", "model");
  let hold: Hold;
  let model: string;
  let tries = 0;
  try {
    const lim = await limits(b);
    model = o.model ?? (await modelFor(b, o.job));
    const est = aiModel(model)?.kind === AI_JOBS[o.job].kind ? neuronsOf(model, o.work) : null;
    if (!est) throw new AiStopped(`「${aiModel(model)?.name ?? model}」沒有登記用量，先不使用`, "model");
    if (o.item) tries = await triesOf(b, o.item);
    if (tries > RETRIES) throw new AiFailed("已經重試 3 次都沒有成功", tries);
    hold = await reserve(b, o, est, lim);
  } catch (e) {
    if (e instanceof AiStopped || e instanceof AiFailed) throw e;
    await logError(b, "ai reserve", e);
    throw new AiStopped(UNREADABLE, "unreadable");
  }
  let res: unknown;
  try {
    res = await ai.run(model, o.input);
  } catch (e) {
    const msg = String((e as Error)?.message ?? e);
    if (NOT_RUN.test(msg)) await settle(b, hold, 0, null);
    if (USED_UP.test(msg)) {
      // Cloudflare 自己說今天的免費額度用完（別款 App 也在用）：今天直接記成用完。
      await run(b.db, "UPDATE ai_usage SET neurons = MAX(neurons, ?) WHERE day = ?", AI_FREE_DAILY, hold.day).catch(() => undefined);
      await mark(b, hold.day, "full_at");
      throw new AiStopped(WAIT_TEXT, "quota");
    }
    if (NO_ACCESS.test(msg)) throw new AiStopped("這個帳號不能用這個 AI 模型，請到「AI 中心」改選別的", "model");
    if (NO_AGREE.test(msg)) {
      // 有些模型第一次用要先同意條款（送一次 agree）：同意完馬上再試一次，還是不行就停。
      if (agreed) throw new AiStopped("這個 AI 模型還沒同意使用條款，請到「AI 中心」改選別的", "model");
      await runAi(b, { job: o.job, model, input: { prompt: "agree" }, work: { input: 50, output: 300 }, share: o.share }, true).catch((x) => {
        if (x instanceof AiStopped && x.reason !== "model") throw x;
      });
      return runAi<T>(b, { ...o, model }, true);
    }
    throw new AiFailed(msg.slice(0, 300), o.item ? await noteFail(b, o.item, msg).catch(() => tries + 1) : 0);
  }
  await settle(b, hold, actualOf(model, res) ?? hold.est, o.job);
  if (tries && o.item) await clearTries(b, o.item).catch(() => undefined);
  return res as T;
}

/** 今天用了多少（畫面用）。讀不到＝當成用完，實際上也真的會停。 */
export async function today(b: Base): Promise<{ cap: number; used: number; paid: number; full: boolean; readable: boolean }> {
  try {
    const [lim, r] = await Promise.all([limits(b), row<{ neurons: number; paid: number }>(b.db, "SELECT neurons, paid FROM ai_usage WHERE day = ?", usageDay(b))]);
    const used = Math.round(r?.neurons ?? 0);
    return { cap: lim.daily, used, paid: Math.round(r?.paid ?? 0), full: used >= lim.daily, readable: true };
  } catch {
    return { cap: 0, used: 0, paid: 0, full: true, readable: false };
  }
}
/** 開始準備之前先看一眼還放不放得下（一分鐘聲音那麼多）：沒額度就不要白做前面的工作。真正把關的仍然是預扣。 */
export async function hasRoom(b: Base, share = 100): Promise<boolean> {
  const t = await today(b);
  if (!t.readable) return false;
  if (t.used + 47 <= Math.floor((t.cap * share) / 100)) return true;
  // 只有全站的額度真的用完才記「今天用完了」（會通知杜杜龍）；只是用到自己那幾成的不算。
  if (t.used + 47 > t.cap) {
    const day = usageDay(b);
    await run(b.db, "INSERT OR IGNORE INTO ai_usage (day) VALUES (?)", day);
    await mark(b, day, "full_at");
  }
  return false;
}
