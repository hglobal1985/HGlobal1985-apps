/**
 * AI 每日用量上限（杜杜龍 2026-12-24「避免語音轉文字一天突然多花一大筆錢」；規則見 docs/rules/ai-center.md「每日用量上限」）。
 *
 * 【全站唯一入口】所有 Cloudflare AI（env.AI.run）都要經過這裡的 runAi，不可以有例外；別的檔案直接呼叫，自動測試會不過（tests/ai-gate.test.ts）。
 * 1. 先照「最多會用到多少」預扣，用一個條件式 UPDATE 完成；扣成功才呼叫，所以同時跑很多件也不會一起衝過上限。
 * 2. 呼叫完照實際用量修正；確定沒有執行的退回，不確定的（逾時、斷線）當成有用掉，不退。
 * 3. 讀不到上限、讀不到今天用量、寫不進去：一律停下，不可以放行。
 * 4. 超過免費額度的錢只有兩種來源：杜杜龍把上限調到 10,000 以上（每月另有付費上限），或按「需付費」同意的那一次（ai_grants，用到同意的金額就停）。
 */
import { AiStopped, AI_MODELS, estimateNeurons, isClaudeModel, usageDay, type AiWork } from "../ai-models.ts";
import { AI_CAP_DEFAULT, AI_CAP_MAX, AI_FREE_DAILY, AI_NEURONS_PER_MINUTE, AI_USD_PER_1000, AI_WAIT_TEXT } from "../contract/ai-quota.ts";
import { DEFAULT_MEDIA_TR } from "../contract/transcribe.ts";
import type { D1Database, Env } from "../d1.ts";

export const QUOTA_KEY = "ai_quota";
/** 一張圖最多大約用掉幾個輸入 token（預扣用，寧可多估；呼叫完改成 AI 回報的實際用量）。 */
export const VISION_IMAGE_TOKENS = 4000;
/** 同一件工作失敗後最多再試幾次。 */
export const AI_RETRIES = 3;
/** 一分鐘錄音預扣幾點。 */
const ONE_MINUTE = Math.ceil(AI_NEURONS_PER_MINUTE);
const UNREADABLE = "讀不到今天的 AI 額度，先停下來，不會在不確定的時候使用 AI";

/** 這件工作失敗了。tries＝同一件累計失敗幾次；gaveUp＝已經試滿，不要再試。 */
export class AiFailed extends Error {
  tries: number;
  gaveUp: boolean;
  constructor(message: string, tries = 0) {
    super(message);
    this.tries = tries;
    this.gaveUp = tries > AI_RETRIES;
  }
}

export type AiRun = {
  model: string;
  input: unknown;
  /** 最多會用到多少（寧可多估）：分鐘數、輸入與輸出的 token、圖片張數。呼叫完會改成實際用量。 */
  work: AiWork;
  /** 這件工作的名字（例如 tr:來源:第幾段）：有給才會累計失敗次數，最多重試 3 次。 */
  item?: string;
  /** 只能用到每日上限的百分之幾（逐字稿留一些給別的 AI 功能）；不給＝100。 */
  share?: number;
  /** 可以用哪一個檔案的付費同意（ai_grant_items.item）；免費額度用完才會用到。 */
  paidItem?: string;
  now?: Date;
};

export type AiLimits = { cap: number; monthNeurons: number };
/** 讀每日上限與每月付費上限。沒存過＝預設；存的東西看不懂或讀不到＝停。 */
export async function readLimits(db: D1Database): Promise<AiLimits> {
  let rows: { key: string; value: string }[];
  try {
    rows = (await db.prepare("SELECT key, value FROM ui_settings WHERE key IN ('ai_quota', 'media_tr_settings')").all<{ key: string; value: string }>()).results;
    const of = (k: string) => {
      const r = rows.find((x) => x.key === k);
      return r ? (JSON.parse(r.value) as Record<string, unknown>) : null;
    };
    const q = of(QUOTA_KEY);
    const cap = q ? q.dailyCap : AI_CAP_DEFAULT;
    const usd = of("media_tr_settings")?.monthlyUsd ?? DEFAULT_MEDIA_TR.monthlyUsd;
    if (!okCap(cap) || typeof usd !== "number" || !(usd >= 0)) throw new Error("bad quota");
    return { cap, monthNeurons: Math.floor((usd / AI_USD_PER_1000) * 1000) };
  } catch (e) {
    console.error("ai quota", e instanceof Error ? e.message : "error");
    throw new AiStopped(UNREADABLE, "unreadable");
  }
}
export const okCap = (n: unknown): n is number => typeof n === "number" && Number.isInteger(n) && n >= 0 && n <= AI_CAP_MAX;

/** 這個月（UTC，和免費額度同一個時鐘）超過免費額度的點數；days 走主鍵範圍，不掃整張表。 */
export const MONTH_OVER_SQL = `(SELECT COALESCE(SUM(MAX(0, m.neurons + m.paid - ${AI_FREE_DAILY})), 0) FROM ai_usage m WHERE m.day >= ?M AND m.day <= ?D)`;
const monthStart = (day: string) => `${day.slice(0, 7)}-01`;

type Hold = { day: string; est: number; grant: string | null };
type UsageRow = { neurons: number; paid: number; warn_at: string; full_at: string };

/** 預扣：先用免費額度那一份，用完了才看有沒有付費同意。扣不到就丟 AiStopped。 */
async function reserve(env: Env, db: D1Database, o: AiRun, est: number, lim: AiLimits, now: Date): Promise<Hold> {
  const day = usageDay(now);
  const top = Math.floor((lim.cap * Math.max(0, Math.min(100, o.share ?? 100))) / 100);
  const free = () =>
    db
      .prepare(
        `UPDATE ai_usage SET neurons = neurons + ?1 WHERE day = ?2 AND neurons + ?1 <= ?3 AND (neurons + paid + ?1 <= ${AI_FREE_DAILY} OR ${MONTH_OVER_SQL.replace("?M", "?4").replace("?D", "?2")} + ?1 <= ?5) RETURNING neurons, paid, warn_at, full_at`,
      )
      .bind(est, day, top, monthStart(day), lim.monthNeurons)
      .first<UsageRow>();
  let row = await free();
  let used = 0;
  if (!row) {
    // 沒扣到：可能是今天的第一件（還沒有今天這一列）。早上 8 點剛過會有很多工作同時來，所以只要看起來還放得下就再扣一次，不可以誤當成用完。
    const cur = await db.prepare("SELECT neurons FROM ai_usage WHERE day = ?").bind(day).first<{ neurons: number }>();
    if (!cur) await db.prepare("INSERT OR IGNORE INTO ai_usage (day, neurons) VALUES (?, 0)").bind(day).run();
    used = cur?.neurons ?? 0;
    if (used + est <= top) row = await free();
  }
  if (row) {
    if (row.neurons >= lim.cap * 0.8 && !row.warn_at) await mark(env, db, day, "warn_at", now);
    return { day, est, grant: null };
  }
  // 連一分鐘錄音（或這件小工作）都放不下＝今天用完了，通知一次；只是這件特別大、放不下的不算用完
  if (used + Math.min(est, 300) > top) await mark(env, db, day, "full_at", now);
  const paid = o.paidItem ? await reserveGrant(db, o.paidItem, est, now) : null;
  if (!paid) throw new AiStopped(AI_WAIT_TEXT, "quota");
  try {
    await db.prepare("UPDATE ai_usage SET paid = paid + ? WHERE day = ?").bind(est, day).run();
  } catch (e) {
    await db.prepare("UPDATE ai_grants SET used = MAX(0, used - ?) WHERE id = ?").bind(est, paid).run().catch(() => undefined);
    throw e;
  }
  return { day, est, grant: paid };
}

/** 付費那一份：同意還有效、這個檔案在同意書裡、加上去不超過同意的金額，三件事在同一個 UPDATE 裡檢查。 */
async function reserveGrant(db: D1Database, item: string, est: number, now: Date): Promise<string | null> {
  const at = now.toISOString();
  const r = await db
    .prepare(
      "UPDATE ai_grants SET used = used + ?1 WHERE id = (SELECT g.id FROM ai_grant_items i JOIN ai_grants g ON g.id = i.grant_id WHERE i.item = ?2 AND g.status = 'active' AND g.until_at > ?3 ORDER BY g.approved_at DESC LIMIT 1) AND status = 'active' AND until_at > ?3 AND used + ?1 <= max_neurons RETURNING id",
    )
    .bind(est, item, at)
    .first<{ id: string }>();
  if (r) return r.id;
  // 這次同意的金額用到了：結束這一份，剩下的排隊等明天的免費額度
  await db
    .prepare("UPDATE ai_grants SET status = 'spent' WHERE status = 'active' AND used + ?1 > max_neurons AND id IN (SELECT grant_id FROM ai_grant_items WHERE item = ?2)")
    .bind(est, item)
    .run();
  return null;
}

/** 呼叫完把預扣改成實際用量（delta 可正可負）。改不了就照預扣的算，不影響已經拿到的結果。 */
async function settle(db: D1Database, h: Hold, actual: number): Promise<void> {
  const delta = actual - h.est;
  if (!delta) return;
  try {
    if (h.grant) await db.prepare("UPDATE ai_grants SET used = MAX(0, used + ?) WHERE id = ?").bind(delta, h.grant).run();
    await db.prepare(`UPDATE ai_usage SET ${h.grant ? "paid = MAX(0, paid + ?)" : "neurons = MAX(0, neurons + ?)"} WHERE day = ?`).bind(delta, h.day).run();
  } catch (e) {
    console.error("ai settle", e instanceof Error ? e.message : "error");
  }
}

/** 今天第一次用到 80%、第一次用完：各通知超級管理員一次（同一天只會搶到一次；一口氣就用完的，80% 那一次記成「-」不再另外通知）。通知失敗不影響工作，每小時的主動提醒會補發。 */
async function mark(env: Env, db: D1Database, day: string, col: "warn_at" | "full_at", now: Date): Promise<void> {
  try {
    const r = await db.prepare(`UPDATE ai_usage SET ${col} = ?1${col === "full_at" ? ", warn_at = CASE WHEN warn_at = '' THEN '-' ELSE warn_at END" : ""} WHERE day = ?2 AND ${col} = ''`).bind(now.toISOString(), day).run();
    if (r.meta?.changes) await import("./owner-watch.ts").then((m) => m.runWatch({ env, db, now, only: [col === "warn_at" ? "ai-80" : "ai-100"] }));
  } catch (e) {
    console.error("ai quota notice", e instanceof Error ? e.message : "error");
  }
}

/** AI 回的實際用量；沒寫就回 null（照預扣的算）。 */
function actualNeurons(model: string, res: unknown): number | null {
  const r = (res ?? {}) as { transcription_info?: { duration?: unknown }; usage?: { prompt_tokens?: unknown; completion_tokens?: unknown } };
  const sec = r.transcription_info?.duration;
  if (typeof sec === "number" && sec > 0) return estimateNeurons(model, { minutes: sec / 60 });
  const u = r.usage;
  if (u && typeof u.prompt_tokens === "number" && typeof u.completion_tokens === "number" && u.prompt_tokens + u.completion_tokens > 0) return estimateNeurons(model, { inputTokens: u.prompt_tokens, outputTokens: u.completion_tokens });
  return null;
}

/** 這些錯誤是還沒開始做就被擋下（額度、太忙、參數或模型不對），確定沒有用掉點數。 */
const NOT_RUN = /\b(?:3003|3006|3036|3039|3040|3042|5004|5005|5007|5016|5018|5028)\b|daily free allocation|capacity temporarily/i;
const NO_ACCESS = /\b5018\b|not allowed to access/i;
const NO_AGREE = /\b5016\b|model (?:agreement|terms)|must agree|not agreed/i;

/** 失敗次數：讀、加一、清掉。 */
export const clearTries = (db: D1Database, item: string) => db.prepare("DELETE FROM ai_tries WHERE item = ?").bind(item).run();
/** 清掉某一類工作全部的失敗次數（按「重試」「開始」時）；item 開頭相同的都清。 */
export const clearTriesOf = (db: D1Database, prefix: string) => db.prepare("DELETE FROM ai_tries WHERE item >= ?1 AND item < ?2").bind(prefix, `${prefix}\uffff`).run();
export async function noteFail(db: D1Database, item: string, note: string, now = new Date()): Promise<number> {
  const r = await db
    .prepare("INSERT INTO ai_tries (item, n, note, at) VALUES (?1, 1, ?2, ?3) ON CONFLICT(item) DO UPDATE SET n = ai_tries.n + 1, note = excluded.note, at = excluded.at RETURNING n")
    .bind(item, note.slice(0, 200), now.toISOString())
    .first<{ n: number }>();
  return r?.n ?? 1;
}
export const triesOf = async (db: D1Database, item: string) => (await db.prepare("SELECT n FROM ai_tries WHERE item = ?").bind(item).first<{ n: number }>())?.n ?? 0;

/**
 * 呼叫 Cloudflare AI。成功回傳 AI 的原始回答。
 * 丟 AiStopped＝沒有呼叫（額度用完、讀不到額度、模型不能用）：這件要留在原地排隊，不算失敗；丟 AiFailed＝呼叫了但沒成功。
 */
export async function runAi<T>(env: Env, db: D1Database, o: AiRun, agreed = false): Promise<T> {
  if (!env.AI) throw new AiStopped("這個環境沒有 AI 可以用", "model");
  const est = isClaudeModel(o.model) ? null : estimateNeurons(o.model, o.work);
  if (est === null || !(est > 0)) throw new AiStopped(`「${AI_MODELS.find((m) => m.id === o.model)?.name ?? o.model}」沒有登記用量，先不使用`, "model");
  const now = o.now ?? new Date();
  let hold: Hold;
  let tries = 0;
  try {
    const lim = await readLimits(db);
    if (o.item) tries = await triesOf(db, o.item);
    if (tries > AI_RETRIES) throw new AiFailed("已經重試 3 次都沒有成功", tries);
    hold = await reserve(env, db, o, est, lim, now);
  } catch (e) {
    if (e instanceof AiStopped || e instanceof AiFailed) throw e;
    console.error("ai reserve", e instanceof Error ? e.message : "error");
    throw new AiStopped(UNREADABLE, "unreadable");
  }
  let res: unknown;
  try {
    res = await env.AI.run(o.model, o.input);
  } catch (e) {
    const msg = String((e as Error)?.message ?? e);
    if (NOT_RUN.test(msg)) await settle(db, hold, 0);
    if (/\b3036\b|daily free allocation/i.test(msg)) {
      // Cloudflare 自己說今天的免費額度用完（別的程式也在用）：今天直接記成用完
      await db.prepare("UPDATE ai_usage SET neurons = MAX(neurons, ?) WHERE day = ?").bind(AI_FREE_DAILY, hold.day).run().catch(() => undefined);
      await mark(env, db, hold.day, "full_at", now);
      throw new AiStopped(AI_WAIT_TEXT, "quota");
    }
    if (NO_ACCESS.test(msg)) throw new AiStopped("這個帳號不能使用所選的 AI 模型，請到「設定 › AI 中心」改選別的模型", "model");
    if (NO_AGREE.test(msg)) {
      // 有些模型第一次使用要先同意條款（送一次 agree）；同意完馬上再試一次，還是不行就停
      if (agreed) throw new AiStopped("這個 AI 模型還沒同意使用條款，請到「設定 › AI 中心」改選別的模型", "model");
      await runAi(env, db, { model: o.model, input: { prompt: "agree" }, work: { inputTokens: 50, outputTokens: 300 }, share: o.share, now }, true).catch((x) => {
        if (x instanceof AiStopped && x.reason !== "model") throw x;
      });
      return runAi<T>(env, db, o, true);
    }
    const n = o.item ? await noteFail(db, o.item, msg, now).catch(() => tries + 1) : 0;
    throw new AiFailed(msg.slice(0, 300), n);
  }
  const real = actualNeurons(o.model, res);
  if (real !== null) await settle(db, hold, real);
  if (tries && o.item) await clearTries(db, o.item).catch(() => undefined);
  return res as T;
}

/** 今天用了多少、上限多少、是不是用完了（畫面用）。讀不到上限＝當成用完（實際上也真的會停）。 */
export async function aiToday(db: D1Database, now = new Date()): Promise<{ cap: number; used: number; out: boolean }> {
  const [cap, row] = await Promise.all([readLimits(db).then((l) => l.cap, () => 0), db.prepare("SELECT neurons FROM ai_usage WHERE day = ?").bind(usageDay(now)).first<{ neurons: number }>()]);
  const used = Math.round(row?.neurons ?? 0);
  return { cap, used, out: used >= cap };
}

/**
 * 現在還做不做得了（至少放得下一分鐘錄音）：開始準備聲音、整批辨識之前先看一眼，沒額度就不要白做前面的工作。
 * 沒有了就順便記下「今天用完」並通知一次。真正的把關仍是 runAi 的預扣；讀不到額度＝當成沒有。
 */
export async function aiRoom(env: Env, db: D1Database, share = 100, now = new Date()): Promise<boolean> {
  try {
    const day = usageDay(now);
    const [lim, row] = await Promise.all([readLimits(db), db.prepare("SELECT neurons, full_at FROM ai_usage WHERE day = ?").bind(day).first<{ neurons: number; full_at: string }>()]);
    if ((row?.neurons ?? 0) + ONE_MINUTE <= Math.floor((lim.cap * share) / 100)) return true;
    if (!row) await db.prepare("INSERT OR IGNORE INTO ai_usage (day, neurons) VALUES (?, 0)").bind(day).run();
    if (!row?.full_at) await mark(env, db, day, "full_at", now);
    return false;
  } catch {
    return false;
  }
}
