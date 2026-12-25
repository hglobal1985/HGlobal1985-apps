/** 登入憑證（JWT）的簽名和驗證。只認 RS256 一種，其他算法一律不收。 */
import type { Env } from "../env.ts";
import { base64url, fromBase64url, utf8 } from "./crypto.ts";

export type Claims = Record<string, unknown> & { iss?: string; sub?: string; aud?: string | string[]; exp?: number; iat?: number; nbf?: number };
export type PublicJwk = { kty: "RSA"; kid: string; n: string; e: string; alg?: string; use?: string };
export type SigningKey = { kid: string; key: CryptoKey; pub: PublicJwk };
export type Keys = { current: SigningKey; all: PublicJwk[] };

const RS256 = { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" } as const;
export const epoch = (d: Date): number => Math.floor(d.getTime() / 1000);

/** 機密沒有設定：登入暫時不能用，不是會員的問題。 */
export class NotConfigured extends Error {}
export class JwtError extends Error {}

export async function importKey(json: string): Promise<SigningKey> {
  const jwk = JSON.parse(json) as JsonWebKey & { kid?: string };
  if (jwk.kty !== "RSA" || !jwk.d || !jwk.n || !jwk.e || !jwk.kid) throw new NotConfigured("簽登入憑證的鑰匙格式不對");
  const key = await crypto.subtle.importKey("jwk", { ...jwk, alg: "RS256", ext: false }, RS256, false, ["sign"]);
  return { kid: jwk.kid, key, pub: { kty: "RSA", kid: jwk.kid, n: jwk.n, e: jwk.e, alg: "RS256", use: "sig" } };
}

let kept: { raw: string; keys: Keys } | null = null;
/** 現在用的鑰匙，和全部要公開的（換鑰匙那段時間，舊的也要留著）。 */
export async function signingKeys(env: Env): Promise<Keys> {
  const raw = env.OIDC_SIGNING_JWK?.trim();
  if (!raw) throw new NotConfigured("沒有設定簽登入憑證的鑰匙");
  const prev = env.OIDC_SIGNING_JWK_PREVIOUS?.trim() ?? "";
  if (kept?.raw === `${raw}\n${prev}`) return kept.keys;
  const current = await importKey(raw);
  const old = prev ? await importKey(prev) : null;
  const keys: Keys = { current, all: old && old.kid !== current.kid ? [current.pub, old.pub] : [current.pub] };
  kept = { raw: `${raw}\n${prev}`, keys };
  return keys;
}

export async function signJwt(claims: Claims, key: SigningKey, typ = "JWT"): Promise<string> {
  const input = `${base64url(utf8(JSON.stringify({ alg: "RS256", typ, kid: key.kid })))}.${base64url(utf8(JSON.stringify(claims)))}`;
  return `${input}.${base64url(new Uint8Array(await crypto.subtle.sign(RS256, key.key, utf8(input))))}`;
}

export type Check = {
  issuer: string | readonly string[];
  audience?: string;
  /** 現在（秒）。 */
  now: number;
  /** 不看有沒有過期（只有登出時的 id_token_hint 用）。 */
  anyAge?: boolean;
  /** 兩邊的時鐘可以差幾秒。 */
  skew?: number;
  typ?: string;
};
const part = (text: string): Record<string, unknown> => JSON.parse(new TextDecoder().decode(fromBase64url(text))) as Record<string, unknown>;

/** 驗簽名、簽發者、對象、期限；任何一樣不對就丟 JwtError（訊息是哪一項）。 */
export async function verifyJwt(token: string, keys: readonly PublicJwk[], o: Check): Promise<Claims> {
  const [h, p, s, extra] = token.split(".");
  if (!h || !p || !s || extra !== undefined) throw new JwtError("malformed");
  let head: Record<string, unknown>;
  let claims: Claims;
  let sig: Uint8Array<ArrayBuffer>;
  try {
    [head, claims, sig] = [part(h), part(p), fromBase64url(s)];
  } catch {
    throw new JwtError("malformed");
  }
  if (head.alg !== "RS256") throw new JwtError("alg");
  if (o.typ && head.typ !== o.typ) throw new JwtError("typ");
  const jwk = keys.find((k) => k.kid === head.kid && k.kty === "RSA");
  if (!jwk) throw new JwtError("kid");
  const key = await crypto.subtle.importKey("jwk", { kty: "RSA", n: jwk.n, e: jwk.e, alg: "RS256", ext: true }, RS256, false, ["verify"]);
  if (!(await crypto.subtle.verify(RS256, key, sig, utf8(`${h}.${p}`)))) throw new JwtError("signature");
  const skew = o.skew ?? 60;
  const issuers = typeof o.issuer === "string" ? [o.issuer] : o.issuer;
  if (typeof claims.iss !== "string" || !issuers.includes(claims.iss)) throw new JwtError("iss");
  if (o.audience !== undefined && ![claims.aud].flat().includes(o.audience)) throw new JwtError("aud");
  if (!o.anyAge && (typeof claims.exp !== "number" || claims.exp + skew < o.now)) throw new JwtError("exp");
  if (typeof claims.nbf === "number" && claims.nbf - skew > o.now) throw new JwtError("nbf");
  return claims;
}
/** 只看內容、不驗證（先判斷是誰簽的，再決定用哪一種驗法）。 */
export function peekJwt(token: string): Claims | null {
  try {
    return part(token.split(".")[1] ?? "") as Claims;
  } catch {
    return null;
  }
}
