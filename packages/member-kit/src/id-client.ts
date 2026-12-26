/**
 * 叫會員中心做事（登入、改資料、審核…）。只走同一個帳號裡的內部連線；會員中心自己核對登入憑證和權限。
 * 請求：`https://id/<路徑>`，標頭 `x-hg-app` 是哪款 App、`authorization: Bearer <登入串>` 是誰。
 * 回答：JSON；錯誤是 `{ error: { code, message } }`，這裡會變成 IdError。
 * forward 多帶 `x-hg-via: web`＝前台網頁送來的：只能用「我」和「誰都可以」的路徑，App 自己才能叫的一律擋下。
 */
import { type Binding, type IdClient, IdError } from "./types.ts";

export type IdOptions = {
  app: string;
  /** 最多等多久（毫秒）。改資料要寫兩個資料庫，比查名冊久。 */
  wait?: number;
};
const PATH = /^[a-z0-9][\w./-]{0,120}$/i;
const okPath = (path: string): string => {
  if (!PATH.test(path) || path.includes("..")) throw new IdError(404, "not_found", "沒有這個功能");
  return path;
};
const busy = (): IdError => new IdError(503, "identity_busy", "會員中心忙線中，請稍後再試");
/** 圖片、檔案原樣轉送時要留著的標頭。 */
const KEEP = ["content-type", "content-length", "accept", "accept-language", "user-agent", "cf-connecting-ip", "x-client-platform"];

export function idClient(binding: Binding, o: IdOptions): IdClient {
  const wait = o.wait ?? 8000;
  const send = async (url: string, init: RequestInit): Promise<Response> => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const late = new Promise<never>((_, no) => {
      timer = setTimeout(() => no(busy()), wait);
    });
    const go = binding.fetch(url, init);
    go.catch(() => undefined); // 逾時以後才失敗的，不要變成沒人接的錯誤
    try {
      return await Promise.race([go, late]);
    } catch (e) {
      throw e instanceof IdError ? e : busy();
    } finally {
      clearTimeout(timer);
    }
  };
  const who = (token: string | null | undefined): Record<string, string> => ({ "x-hg-app": o.app, ...(token ? { authorization: `Bearer ${token}` } : {}) });
  return {
    async call<T>(path: string, body?: unknown, token?: string | null): Promise<T> {
      const res = await send(`https://id/${okPath(path)}`, { method: "POST", headers: { "content-type": "application/json", ...who(token) }, body: JSON.stringify(body ?? {}) });
      const data = (await res.json().catch(() => null)) as { error?: { code?: string; message?: string } } | null;
      if (res.ok) return data as T;
      // 會員中心自己壞掉（5xx）一律當成「忙線中」，不可以讓畫面說成沒有權限。
      if (res.status >= 500) throw busy();
      throw new IdError(res.status, data?.error?.code ?? "error", data?.error?.message ?? "會員中心沒有說明原因");
    },
    async forward(path, req, token) {
      const headers = new Headers({ ...who(token), "x-hg-via": "web" });
      for (const k of KEEP) {
        const v = req.headers.get(k);
        if (v) headers.set(k, v);
      }
      const body = req.method === "GET" || req.method === "HEAD" ? undefined : await req.arrayBuffer();
      try {
        const res = await send(`https://id/${okPath(path)}${new URL(req.url).search}`, { method: req.method, headers, body });
        return res.status < 500 ? res : errorOf(busy());
      } catch (e) {
        return errorOf(e instanceof IdError ? e : busy());
      }
    },
  };
}
const errorOf = (e: IdError): Response => Response.json({ error: { code: e.code, message: e.message } }, { status: e.status, headers: e.status === 503 ? { "retry-after": "2" } : undefined });
