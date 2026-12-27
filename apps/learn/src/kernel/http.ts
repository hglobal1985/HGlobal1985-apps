/** HTTP 小工具：錯誤、JSON、Cookie、雜湊、編號。 */
import { IdError, RosterDown } from "../../../../packages/member-kit/src/types.ts";
import { IDENTITY_BUSY, UPGRADING_MSG } from "../shared.ts";

export class HttpError extends Error {
  status: number;
  code: string;
  extra?: Record<string, unknown>;
  constructor(status: number, code: string, message: string, extra?: Record<string, unknown>) {
    super(message);
    this.status = status;
    this.code = code;
    this.extra = extra;
  }
}
/** 丟出錯誤：message 是給會員看的一句話（中文、白話）。extra 會一起放進 error 裡。 */
export const fail = (status: number, code: string, message: string, extra?: Record<string, unknown>): never => {
  throw new HttpError(status, code, message, extra);
};
export const notFound = (what = "這一頁"): never => fail(404, "not_found", `找不到${what}，可能已經移除`);
/** 會員中心暫時沒有回答：前台會自己再送一次。 */
export const busy = (): never => fail(503, IDENTITY_BUSY, UPGRADING_MSG);

/**
 * 會員中心、名冊窗口丟出來的錯誤 → 給會員看的錯誤；不是它們的回 null。
 * 它們說的原因照原樣給；問不到就是「忙線中」，不記成網站壞掉，也不可以說成沒有權限。
 */
export function centralError(e: unknown): HttpError | null {
  if (e instanceof IdError) return new HttpError(e.status, e.code, e.message);
  return e instanceof RosterDown ? new HttpError(503, IDENTITY_BUSY, UPGRADING_MSG) : null;
}

/** 資料庫、機房那一刻的事（斷線、太忙、正在換機器），再試一次就好；不是程式寫錯。 */
export const passing = (e: unknown): boolean => /Network connection lost|overloaded|object to be reset|D1 DB (?:reset|is overloaded)|(?:exceeded|timed) ?(?:its )?(?:timeout|out)|Internal error in D1/i.test(e instanceof Error ? e.message : String(e));

export const json = (data: unknown, status = 200, headers: Record<string, string> = {}): Response =>
  new Response(JSON.stringify(data ?? null), { status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "private, no-store", ...headers } });
export const errorResponse = (e: HttpError): Response =>
  json({ error: { code: e.code, message: e.message, ...e.extra } }, e.status, e.status === 503 ? { "retry-after": "2" } : {});
export const redirect = (to: string, status: 301 | 302 | 303 | 307 | 308 = 302, headers: Record<string, string> = {}): Response =>
  new Response(null, { status, headers: { location: to, ...(status === 301 || status === 308 ? {} : { "cache-control": "no-store" }), ...headers } });

export function cookies(req: Request): Map<string, string> {
  const out = new Map<string, string>();
  for (const part of (req.headers.get("cookie") ?? "").split(";")) {
    const i = part.indexOf("=");
    if (i > 0) out.set(part.slice(0, i).trim(), part.slice(i + 1).trim());
  }
  return out;
}
export const setCookie = (name: string, value: string, o: { maxAge: number; httpOnly?: boolean; secure?: boolean; domain?: string; sameSite?: "Lax" | "Strict" | "None" }): string =>
  `${name}=${value}; Path=/; Max-Age=${o.maxAge}; SameSite=${o.sameSite ?? "Lax"}${o.secure === false ? "" : "; Secure"}${o.httpOnly === false ? "" : "; HttpOnly"}${o.domain ? `; Domain=${o.domain}` : ""}`;

const hex = (b: ArrayBuffer | Uint8Array): string => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join("");
export const sha256 = async (text: string | ArrayBuffer | Uint8Array): Promise<string> => hex(await crypto.subtle.digest("SHA-256", typeof text === "string" ? new TextEncoder().encode(text) : (text as ArrayBuffer)));
export async function hmac(secret: string, text: string, how: "hex" | "base64" = "hex"): Promise<string> {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(text));
  return how === "hex" ? hex(sig) : btoa(String.fromCharCode(...new Uint8Array(sig)));
}
/** 讀內文。超過 max 個位元組就停：不可以整包讀進記憶體才說太大（一台機器的記憶體大家一起用）。 */
export async function readBytes(req: Request, max: number, text = "送出的內容太大了"): Promise<ArrayBuffer> {
  const big = (): never => fail(413, "too_big", text);
  const size = Number(req.headers.get("content-length") ?? 0);
  if (size > max) return big();
  if (size > 0) return req.arrayBuffer(); // 有說多大的，實際送來的不會比它多
  const reader = req.body?.getReader();
  const list: Uint8Array[] = [];
  let n = 0;
  for (let x = await reader?.read(); x && !x.done; x = await reader!.read()) {
    if ((n += x.value.length) > max) return await reader!.cancel().catch(() => undefined), big();
    list.push(x.value);
  }
  const out = new Uint8Array(n);
  let at = 0;
  for (const x of list) out.set(x, at), (at += x.length);
  return out.buffer;
}
export const readText = async (req: Request, max: number): Promise<string> => new TextDecoder().decode(await readBytes(req, max));
/** 比對兩個字串，花的時間和內容無關。 */
export function sameText(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

const LETTERS = "0123456789abcdefghijkmnpqrstuvwxyz"; // 沒有容易看錯的 l、o
export function randomText(n: number): string {
  let s = "";
  for (const b of crypto.getRandomValues(new Uint8Array(n))) s += LETTERS[b % LETTERS.length];
  return s;
}
/** 新的編號：前綴＋16 個字。 */
export const newId = (prefix = ""): string => prefix + randomText(16);
/** 秘密的隨機碼（分享密碼、登入串）：猜不到。 */
export const randomToken = (bytes = 32): string => btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(bytes)))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
