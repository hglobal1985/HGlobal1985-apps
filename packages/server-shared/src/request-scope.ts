/**
 * 每個請求自己的小抽屜（杜杜龍 2026-12-23，會員中心串接指令 2026-12-23.1 三、32；行動大學、繳作業系統、點餐系統共用）。
 *
 * 【為什麼】Cloudflare Workers 同一台機器會同時處理很多人的請求，而「還沒完成的等待（Promise）」只能在建立它的那個請求裡完成：
 * 發起的人一關掉頁面，那個等待就永遠不會有結果，其他一起等它的請求全部卡住或失敗，而且不會自己好。
 * 【規則】模組最外層的變數只能放「已經讀好的資料」（或時間記號這類純資料），不可以放 Promise。
 */
import { AsyncLocalStorage } from "node:async_hooks";

export type Background = (p: Promise<unknown>) => void;
const scope = new AsyncLocalStorage<{ background: Background | null }>();

/** 整個請求包在這裡面執行：裡面任何地方用 background() 拿到的，都是「這個請求自己的」背景執行器。 */
export const runInRequest = <T>(background: Background | null, fn: () => Promise<T>): Promise<T> => scope.run({ background }, fn);

/** 這個請求的背景執行器（ctx.waitUntil）；沒有就是 null，呼叫端改成當場等完。 */
export const background = (): Background | null => scope.getStore()?.background ?? null;

/**
 * 不必等結果的呼叫（例如回報串接版本）：一定要交給 ctx.waitUntil，否則 App 一回應完，連線就被切斷。
 * 沒有背景執行器（測試、排程）時當場等它做完。錯誤一律吞掉，不影響原本的功能。
 */
export async function inBackground(job: Promise<unknown>): Promise<void> {
  const safe = job.catch(() => undefined);
  const bg = background();
  if (bg) bg(safe);
  else await safe;
}

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/**
 * 輪流讀（取代「大家一起等同一個 Promise」）：同一份資料同一時間只讓一個請求去問，其他請求各自每隔一下看「讀好的資料」出現了沒有。
 * 只記「幾點幾分開始問的」這個時間，不放 Promise：發起的請求中途被取消，記號過期（staleMs）或等太久（waitMs）後，下一個就自己去問，不會卡住。
 */
export type Turn = {
  <T>(key: string, peek: () => { v: T } | undefined, load: () => Promise<T>): Promise<T>;
  /** 現在有沒有請求正在問這一份。 */
  busy(key: string): boolean;
  clear(): void;
};
export function createTurns(waitMs = 1500, staleMs = 3000): Turn {
  const since = new Map<string, number>();
  const busy = (key: string) => {
    const at = since.get(key);
    return at !== undefined && Date.now() - at <= staleMs;
  };
  const turn = async <T>(key: string, peek: () => { v: T } | undefined, load: () => Promise<T>): Promise<T> => {
    const t0 = Date.now();
    for (;;) {
      const ready = peek();
      if (ready) return ready.v;
      if (!busy(key) || Date.now() - t0 > waitMs) break;
      await sleep(20);
    }
    const mine = Date.now();
    since.set(key, mine);
    if (since.size > 2000) since.delete(since.keys().next().value!);
    try {
      return await load();
    } finally {
      if (since.get(key) === mine) since.delete(key);
    }
  };
  return Object.assign(turn, { busy, clear: () => since.clear() });
}
