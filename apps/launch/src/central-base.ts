/** 中央會員串接：基礎連線（網址、App 代號、對中央的請求、背景工作、呼叫計時、短時效記憶體快取）（杜杜龍 2026-12-04 從 central.ts 拆出；其他程式照舊從 central.ts 匯入即可，central.ts 會全部轉出）。 */
import { createCentralFetch, type Fetch } from "../../../packages/server-shared/src/central-ask.ts";
import { background, createTurns } from "../../../packages/server-shared/src/request-scope.ts";

export const CENTRAL = "https://id.hglobal1985.com";
export const APP_ID = "learn";

export type { Fetch } from "../../../packages/server-shared/src/central-ask.ts";
export { isUnknown } from "../../../packages/server-shared/src/central-ask.ts";
export { background, inBackground, runInRequest } from "../../../packages/server-shared/src/request-scope.ts";
let inner: Fetch = (input, init) => fetch(input, init);
/**
 * 對中央的請求（三款 App 共用 packages/server-shared/src/central-ask.ts，串接指令 2026-12-23.1）：
 * 只是查詢的請求遇到 5xx／429／斷線會照 Retry-After 自動再問；會改資料的請求只送一次。回來仍是 5xx、429＝「暫時不知道」，不可以當成沒有權限。
 */
export const centralFetch = createCentralFetch(() => inner);
/** 替換對中央的網路請求（測試用；請用 central.ts 的 setCentralFetch，它會一起清快取）。 */
export function setFetch(f: Fetch): void {
  inner = f;
  centralFetch.reset();
  turn.clear();
}

/** 向中央每次呼叫花的時間（依會員 Token 分開記，handleApi 回應時取出寫進 Server-Timing，方便在瀏覽器 Network → Timing 看哪個慢）。 */
const callLog = new Map<string, { path: string; ms: number }[]>();
export function logCall(token: string, path: string, ms: number): void {
  const list = callLog.get(token) ?? [];
  if (list.length < 12) list.push({ path: path.split("?")[0], ms });
  callLog.set(token, list);
  if (callLog.size > 500) callLog.delete(callLog.keys().next().value!);
}
export function takeCentralTimings(token: string | undefined): string {
  if (!token) return "";
  const list = callLog.get(token);
  callLog.delete(token);
  return (list ?? []).map((c, i) => `central${i};desc="${c.path.replace(/[^\w/.-]/g, "")}";dur=${c.ms}`).join(", ");
}

/** 短時效記憶體快取（只在單一 Worker 執行個體內，不落地）。只放讀好的資料，不可以放還沒完成的等待（Promise）。at＝什麼時候讀到的。 */
export const memo = new Map<string, { value: unknown; until: number; at?: number }>();
const turn = createTurns();
export { turn as centralTurn };
/**
 * 查詢結果短暫放記憶體；同一時間同樣的查詢只讓一個請求去問、其他的等「讀好的資料」出現（request-scope.ts 的 createTurns）；查不到（undefined）不快取。
 * staleMs＞0＝「先給舊的、背景更新」（杜杜龍 2026-11-20）：過期後在 staleMs 內，這次先立刻回舊資料、背景去問中央換新的；
 * 超過 staleMs 才會站著等。
 */
export async function cached<T>(key: string, ttlMs: number, load: () => Promise<T>, staleMs = 0): Promise<T> {
  const peek = () => {
    const h = memo.get(key);
    return h && h.until > Date.now() ? { v: h.value as T } : undefined;
  };
  const ready = peek();
  if (ready) return ready.v;
  const run = async () => {
    const value = await load();
    if (value !== undefined) {
      memo.set(key, { value, until: Date.now() + ttlMs, at: Date.now() });
      if (memo.size > 2000) memo.delete(memo.keys().next().value!);
    }
    return value;
  };
  const old = memo.get(key);
  const bg = background();
  if (old && staleMs > 0 && old.until + staleMs > Date.now() && bg) {
    if (!turn.busy(key)) bg(turn(key, peek, run).catch(() => undefined));
    return old.value as T;
  }
  return turn(key, peek, run);
}

export async function callCentral(token: string, path: string, init: RequestInit = {}): Promise<Response | null> {
  const t0 = Date.now();
  try {
    return await centralFetch(`${CENTRAL}${path}`, {
      ...init,
      headers: { authorization: `Bearer ${token}`, ...(init.body ? { "content-type": "application/json" } : {}) },
      signal: AbortSignal.timeout(5000),
    });
  } catch {
    return null;
  } finally {
    logCall(token, path, Date.now() - t0);
  }
}
