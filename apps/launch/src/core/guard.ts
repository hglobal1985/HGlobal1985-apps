/**
 * 用量保全（杜杜龍 2026-12-24；會員中心串接指令 2026-12-24.1 三、33）。
 *
 * 保全本身是會員中心做的 Worker「hglobal-guard」：每 5 分鐘看整個 Cloudflare 帳號的用量，快要多花錢時就請行動大學先停下來。
 * 這裡只負責「問一下現在可不可以做」，不另外計算用量。
 *
 * 【規則】
 * - 只有背景工作可以問：佇列 learn-jobs（src/queue-jobs.ts）、每 10 分鐘的整理（src/worker.ts 的 heavy）、逐字稿批次裡的每一小批。
 * - 會員登入、看課程、讀內容、報名、會員自己按下去正在等的 AI：一律不可以問，也不會因為暫停而失敗。
 *   會員畫面要顯示「已暫停」時，讀資料庫裡記下來的那一筆（pauseState），不問保全。
 * - 查不到（沒接上、逾時、出錯）＝當作沒有暫停，照常做，但寫進日誌。
 * - 模組最外層只放「已經拿到的結果」，最多記 30 秒；不可以放還沒完成的 Promise（串接指令三、32）。
 */
import { AsyncLocalStorage } from "node:async_hooks";
import type { D1Database, Env } from "../d1.ts";
import type { GuardPause } from "../contract/guard.ts";

const APP = "learn";
/** 結果最多記住多久。 */
export const GUARD_KEEP_MS = 30_000;
/** 保全多久沒回答就算查不到。 */
const GUARD_WAIT_MS = 5_000;
const STATE_KEY = "guard_pause";
/** 記在資料庫的「暫停中」：這麼久沒有再確認過就不算數（排程每 10 分鐘會再確認一次）。 */
const STATE_STALE_MS = 35 * 60_000;
const STATE_TOUCH_MS = 8 * 60_000;

let seen: { at: number; value: GuardPause | null } | null = null;
let warned = false;
/** 測試用：忘掉記住的結果。 */
export const forgetGuard = () => {
  seen = null;
  warned = false;
};

/** 現在要不要停下背景工作。null＝可以做；{ at, reason }＝已暫停。查不到＝null（照常做）。 */
export async function guardPaused(env: Env, now = Date.now()): Promise<GuardPause | null> {
  if (!env.GUARD) {
    if (!warned) console.warn("usage guard", "沒有接上用量保全，照常運作");
    warned = true;
    return null;
  }
  if (seen && now - seen.at >= 0 && now - seen.at < GUARD_KEEP_MS) return seen.value;
  let value: GuardPause | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const r = await Promise.race([env.GUARD.paused(APP), new Promise<never>((_, no) => void (timer = setTimeout(() => no(new Error("太久沒有回答")), GUARD_WAIT_MS)))]);
    if (r?.at) value = { at: Number(r.at) || now, reason: String(r.reason ?? "").slice(0, 300) };
  } catch (e) {
    console.error("usage guard", `查不到用量保全的狀態，照常運作（${e instanceof Error ? e.message : "error"}）`);
  } finally {
    clearTimeout(timer);
  }
  seen = { at: now, value };
  await saveState(env.DB, value, now).catch((e) => console.error("usage guard state", e instanceof Error ? e.message : "error"));
  return value;
}

type Saved = GuardPause & { seen: number };
const readState = async (db: D1Database): Promise<Saved | null> => {
  const r = await db.prepare("SELECT value FROM ui_settings WHERE key = ?").bind(STATE_KEY).first<{ value: string }>();
  try {
    return r?.value ? (JSON.parse(r.value) as Saved) : null;
  } catch {
    return null;
  }
};
/** 把暫停狀態記進資料庫（畫面顯示用）。沒有變化就不寫。 */
async function saveState(db: D1Database, value: GuardPause | null, now: number): Promise<void> {
  const old = await readState(db);
  if (!value) return void (old && (await db.prepare("DELETE FROM ui_settings WHERE key = ?").bind(STATE_KEY).run()));
  if (old && old.at === value.at && old.reason === value.reason && now - old.seen < STATE_TOUCH_MS) return;
  await db
    .prepare("INSERT INTO ui_settings (key, value, updated_at) VALUES (?1, ?2, ?3) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at")
    .bind(STATE_KEY, JSON.stringify({ ...value, seen: now } satisfies Saved), new Date(now).toISOString())
    .run();
}
/** 畫面用：現在是不是暫停中。只讀資料庫，不問保全（會員的畫面也可以用）。 */
export async function pauseState(db: D1Database, now = Date.now()): Promise<GuardPause | null> {
  const s = await readState(db).catch(() => null);
  return s && now - s.seen < STATE_STALE_MS ? { at: s.at, reason: s.reason } : null;
}

// ---------- 背景工作的範圍 ----------
const scope = new AsyncLocalStorage<Env>();
/** 把一件背景工作包起來：裡面的批次每做一小批，就用 pausedNow() 再問一次。 */
export const inJob = <T>(env: Env, run: () => Promise<T>): Promise<T> => scope.run(env, run);
/**
 * 批次迴圈每做一小批問一次：已暫停就停在這裡，剩下的留在資料庫等恢復。
 * 不在背景工作裡（會員或後台自己按的、正在畫面上等的）一律回 null，連保全都不會問。
 */
export async function pausedNow(): Promise<GuardPause | null> {
  const env = scope.getStore();
  return env ? guardPaused(env) : null;
}
