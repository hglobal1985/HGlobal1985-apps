/**
 * 指紋、臉部（通行金鑰）的檢查，只用瀏覽器和 Worker 內建的加密，不用套件。
 * 會員登入不用這個；只有後台改鑰匙、改設定那幾項，要超級管理員再確認一次是本人。
 */
import { base64url, fromBase64url, utf8 } from "../lib/crypto.ts";

export const ES256 = -7;
export const RS256 = -257;
type Bytes = Uint8Array<ArrayBuffer>;
const sha = async (b: Bytes): Promise<Bytes> => new Uint8Array(await crypto.subtle.digest("SHA-256", b));
export const decode = (s: unknown): Bytes | null => {
  try {
    return typeof s === "string" && s.length < 8000 ? fromBase64url(s) : null;
  } catch {
    return null;
  }
};

export type AuthData = { count: number; credential: string | null };
/** 對方送來的「我按過指紋了」：種類、題目、網站、有沒有真的驗證本人，四樣都要對。 */
export async function checkCeremony(o: { type: "webauthn.create" | "webauthn.get"; client: Bytes; auth: Bytes; challenge: string; origin: string }): Promise<AuthData | null> {
  let said: { type?: unknown; challenge?: unknown; origin?: unknown };
  try {
    said = JSON.parse(new TextDecoder().decode(o.client)) as typeof said;
  } catch {
    return null;
  }
  if (said.type !== o.type || said.challenge !== o.challenge || said.origin !== o.origin || o.auth.length < 37) return null;
  const site = await sha(utf8(new URL(o.origin).hostname));
  if (!site.every((b, i) => b === o.auth[i])) return null;
  const flags = o.auth[32]!;
  // 1＝有人在；4＝驗證過本人（指紋、臉部、螢幕鎖）
  if (!(flags & 1) || !(flags & 4)) return null;
  const count = new DataView(o.auth.buffer, o.auth.byteOffset).getUint32(33);
  if (!(flags & 0x40)) return { count, credential: null };
  if (o.auth.length < 55) return null;
  const len = (o.auth[53]! << 8) | o.auth[54]!;
  return o.auth.length < 55 + len ? null : { count, credential: base64url(o.auth.slice(55, 55 + len)) };
}

export async function importKey(spki: Bytes, alg: number): Promise<CryptoKey | null> {
  try {
    if (alg === ES256) return await crypto.subtle.importKey("spki", spki, { name: "ECDSA", namedCurve: "P-256" }, false, ["verify"]);
    if (alg === RS256) return await crypto.subtle.importKey("spki", spki, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["verify"]);
  } catch {
    // 公鑰格式不對
  }
  return null;
}
/** 指紋晶片的簽章是另一種排法（DER），先換成 64 個位元組。 */
function plainSignature(der: Bytes): Bytes | null {
  if (der.length === 64) return der;
  let i = 0;
  if (der[i++] !== 0x30) return null;
  if (der[i]! & 0x80) i += der[i]! & 0x7f;
  i++;
  const read = (): Bytes | null => {
    if (der[i++] !== 0x02) return null;
    const len = der[i++]!;
    let v = der.slice(i, i + len);
    i += len;
    while (v.length > 32 && v[0] === 0) v = v.slice(1);
    if (v.length > 32) return null;
    const out = new Uint8Array(32);
    out.set(v, 32 - v.length);
    return out;
  };
  const [r, s] = [read(), read()];
  if (!r || !s) return null;
  const out = new Uint8Array(64);
  out.set(r);
  out.set(s, 32);
  return out;
}
export async function verify(o: { key: CryptoKey; alg: number; auth: Bytes; client: Bytes; signature: Bytes }): Promise<boolean> {
  const hash = await sha(o.client);
  const signed = new Uint8Array(o.auth.length + hash.length);
  signed.set(o.auth);
  signed.set(hash, o.auth.length);
  try {
    if (o.alg === RS256) return await crypto.subtle.verify("RSASSA-PKCS1-v1_5", o.key, o.signature, signed);
    const raw = plainSignature(o.signature);
    return !!raw && (await crypto.subtle.verify({ name: "ECDSA", hash: "SHA-256" }, o.key, raw, signed));
  } catch {
    return false;
  }
}
