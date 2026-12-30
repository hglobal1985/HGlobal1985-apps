/**
 * 連伺服器。畫面用：
 *   await api("POST", "/centers/1/follow");
 *   const r = await api<{ id: string }>("POST", "/lists", { name });
 * 讀資料請用 useApi（query.ts），不要自己在 useEffect 裡抓。
 */
import { IDENTITY_BUSY } from "../../../shared/src/errors.ts";
import { createStore } from "../store/store.ts";
import { cancelledError, errorFrom, networkError, RequestError } from "./errors.ts";
import { fullPath } from "./path.ts";

export type Method = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
export type ApiOptions = {
  signal?: AbortSignal;
  headers?: Record<string, string>;
  /** 最久等幾毫秒；預設讀 20 秒、寫 60 秒。 */
  timeout?: number;
  /** 正要離開這一頁：關掉分頁也要送完（內容不能超過 64 KB）。 */
  keepalive?: boolean;
};

/** 開機時由登入模組接上：每次要帶什麼、遇到什麼要通知誰。 */
type Wires = {
  /** 網址前面要不要加網域（網頁同一個網域，不用；手機 App 要）。 */
  base: string;
  headers: () => Record<string, string>;
  /** 送出前的檢查：用別人的身分看畫面時，任何修改都先擋下來。 */
  allow: (method: Method) => void;
  /** 會員中心這一刻沒有回答：回應是照最後一次的名片給的，過一會兒要再問一次。 */
  unsure: (path: string) => void;
  /** 伺服器這一次認到的是誰：會員編號；`-` 沒有登入；`?` 這一刻不知道。 */
  who: (id: string) => void;
  /** 現在看到的內容算誰的：會員編號；`-`＝訪客；null＝還不知道，或正在用別人的身分看（不可以存）。 */
  mine: () => string | null;
  /** 伺服器說「要先登入」：請登入模組重新確認是誰（不可以自己當成登出）。回一句話＝還不知道是誰，用這一句，不可以叫他登入。 */
  needLogin: () => string | null;
};
const wires: Wires = { base: "", headers: () => ({}), allow: () => undefined, unsure: () => undefined, who: () => undefined, mine: () => null, needLogin: () => null };
export const wireApi = (part: Partial<Wires>): void => void Object.assign(wires, part);
export const apiUrl = (path: string): string => {
  const p = fullPath(path);
  return p.startsWith("/") ? wires.base + p : p;
};
export const apiHeaders = (): Record<string, string> => wires.headers();
export const mine = (): string | null => wires.mine();
/** 剛剛連不上，畫面上是手機裡存的那一份（最上面的提示條看這裡）；下一次連得上就收掉。 */
export const showingOld = createStore(false);
/** 會員中心沒有回答時給的答案（照最後一次的名片）：畫面照用，但是不存進手機裡蓋掉上次完整的那一份。 */
const shaky = new Set<string>();
export const isSure = (path: string): boolean => !shaky.has(path);
export const checkAllowed = (method: Method): void => wires.allow(method);

/**
 * 伺服器說「要先填好基本資料」的那一刻：會員那一區看到就跳出怎麼解決（features/account/watch.tsx）。
 * 寫在這裡，每一種送法（一般的、上傳檔案的）都會說到；以前上傳檔案的沒有接到，只看得到一句「請先填好基本資料」。
 */
export const askedSetup = createStore<RequestError | null>(null);
export function noteSetup(e: RequestError, method: Method): RequestError {
  // 只有「按了要做什麼」才問；打開頁面讀資料的，那一頁自己會寫清楚
  if (e.code === "needs_setup" && method !== "GET") askedSetup.set(e);
  return e;
}

const wait = (ms: number, signal?: AbortSignal) =>
  new Promise<void>((ok, no) => {
    const t = setTimeout(ok, ms);
    signal?.addEventListener("abort", () => (clearTimeout(t), no(cancelledError())), { once: true });
  });

/** 送一次；回傳原始回應。連不上、逾時、取消都變成 RequestError。 */
async function send(method: Method, path: string, body: unknown, opt: ApiOptions): Promise<Response> {
  if (opt.signal?.aborted) throw cancelledError();
  const stop = new AbortController();
  const onAbort = () => stop.abort();
  opt.signal?.addEventListener("abort", onAbort, { once: true });
  const timer = setTimeout(onAbort, opt.timeout ?? (method === "GET" ? 20_000 : 60_000));
  const raw = typeof FormData !== "undefined" && body instanceof FormData ? body : typeof Blob !== "undefined" && body instanceof Blob ? body : undefined;
  const headers: Record<string, string> = { ...wires.headers(), ...opt.headers };
  if (body !== undefined && !raw) headers["content-type"] = "application/json";
  try {
    return await fetch(apiUrl(path), { method, headers, credentials: "same-origin", signal: stop.signal, keepalive: opt.keepalive, body: raw ?? (body === undefined ? undefined : JSON.stringify(body)) });
  } catch {
    throw opt.signal?.aborted ? cancelledError() : networkError();
  } finally {
    clearTimeout(timer);
    opt.signal?.removeEventListener("abort", onAbort);
  }
}

async function open(method: Method, path: string, body: unknown, opt: ApiOptions): Promise<Response> {
  wires.allow(method);
  for (let round = 0; ; round++) {
    const res = await send(method, path, body, opt);
    const who = res.headers.get("x-hg-who");
    if (who) wires.who(who);
    showingOld.set(false);
    if (res.ok) {
      if (method !== "GET") return res;
      if (!res.headers.has("x-identity-unsure")) shaky.delete(path);
      else {
        shaky.add(path);
        wires.unsure(path);
      }
      return res;
    }
    const err = errorFrom(res.status, await res.json().catch(() => null));
    // 會員中心忙：這件事還沒做，等一下自動再送，不用叫會員重按。
    if (err.code === IDENTITY_BUSY && round < 2) {
      const after = Number(res.headers.get("retry-after"));
      await wait(Math.min(5000, Math.max(1200, (Number.isFinite(after) ? after : 2) * 1000)), opt.signal);
      continue;
    }
    const asking = res.status === 401 ? wires.needLogin() : null;
    if (asking) throw new RequestError(asking, 401, err.code);
    throw noteSetup(err, method);
  }
}

export async function api<T = void>(method: Method, path: string, body?: unknown, opt: ApiOptions = {}): Promise<T> {
  const res = await open(method, path, body, opt);
  if (res.status === 204) return undefined as T;
  const text = await res.text();
  if (!text) return undefined as T;
  try {
    return JSON.parse(text) as T;
  } catch {
    // 拿到的不是資料（例如被中間的網路換成別的網頁）：當成網站升級中。
    throw errorFrom(502, null);
  }
}
/** 拿檔案（圖片、試算表、PDF）。 */
export const apiBlob = async (path: string, opt: ApiOptions = {}): Promise<Blob> => (await open("GET", path, undefined, opt)).blob();
export { RequestError };
