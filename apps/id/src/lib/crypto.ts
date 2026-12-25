/** 亂數、雜湊、編碼。只用瀏覽器標準的 Web Crypto，Cloudflare 和測試都能跑。 */
const enc = new TextEncoder();
export const utf8 = (text: string): Uint8Array<ArrayBuffer> => enc.encode(text) as Uint8Array<ArrayBuffer>;

export function base64url(bytes: Uint8Array): string {
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
export function fromBase64url(text: string): Uint8Array<ArrayBuffer> {
  if (!/^[A-Za-z0-9_-]*$/.test(text)) throw new Error("不是 base64url");
  const bin = atob(text.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((text.length + 3) % 4));
  return Uint8Array.from(bin, (ch) => ch.charCodeAt(0)) as Uint8Array<ArrayBuffer>;
}

/** 猜不到的一串字（預設 32 個位元組，寫出來是 43 個字）。 */
export const randomToken = (bytes = 32): string => base64url(crypto.getRandomValues(new Uint8Array(bytes)));
export const sha256 = async (text: string): Promise<Uint8Array> => new Uint8Array(await crypto.subtle.digest("SHA-256", utf8(text)));
/** 鑰匙一律只存這個，看得到資料庫的人也沒辦法拿去用。 */
export const hashSecret = async (text: string): Promise<string> => base64url(await sha256(text));
export const sha256Hex = async (text: string): Promise<string> => [...(await sha256(text))].map((b) => b.toString(16).padStart(2, "0")).join("");

/** 比對兩串字，花的時間固定：不會因為「前幾個字對了」就比較久。 */
export function same(a: string, b: string): boolean {
  const x = utf8(a);
  const y = utf8(b);
  let diff = x.length ^ y.length;
  for (let i = 0; i < Math.max(x.length, y.length); i++) diff |= (x[i] ?? 0) ^ (y[i] ?? 0);
  return diff === 0;
}

export async function hmacHex(key: string, text: string): Promise<string> {
  return [...(await hmac(utf8(key), text))].map((b) => b.toString(16).padStart(2, "0")).join("");
}
export async function hmac(key: Uint8Array<ArrayBuffer>, text: string): Promise<Uint8Array> {
  const k = await crypto.subtle.importKey("raw", key, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return new Uint8Array(await crypto.subtle.sign("HMAC", k, utf8(text)));
}

/** 編號：前半是時間、後半是亂數（UUID 第 7 版），照編號排就是照先後排。 */
export function newUuid(ms = Date.now()): string {
  const b = crypto.getRandomValues(new Uint8Array(16));
  const t = BigInt(ms);
  for (let i = 0; i < 6; i++) b[i] = Number((t >> BigInt(8 * (5 - i))) & 0xffn);
  b[6] = (b[6]! & 0x0f) | 0x70;
  b[8] = (b[8]! & 0x3f) | 0x80;
  const h = [...b].map((x) => x.toString(16).padStart(2, "0")).join("");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}
export const UUID7 = /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
export const SECRET = /^[A-Za-z0-9_-]{43}$/;
/** 「編號.密碼」拆開；格式不對是 null。 */
export function splitToken(token: unknown): { id: string; secret: string } | null {
  if (typeof token !== "string" || token.length > 200) return null;
  const dot = token.indexOf(".");
  const [id, secret] = [token.slice(0, dot), token.slice(dot + 1)];
  return dot > 0 && UUID7.test(id) && SECRET.test(secret) ? { id, secret } : null;
}
