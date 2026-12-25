/**
 * 三種登入：Google、LINE、Apple。這裡只負責「把人送過去」和「驗證回來的是誰」，不碰會員資料。
 * 沒有設定金鑰的登入方式就當作沒開通，按鈕不會出現。
 */
import type { Ctx, Env } from "../env.ts";
import { base64url, hashSecret, utf8 } from "../lib/crypto.ts";
import { type Claims, epoch, JwtError, NotConfigured, type PublicJwk, verifyJwt } from "../lib/jwt.ts";

export const PROVIDERS = ["google", "line", "apple"] as const;
export type Provider = (typeof PROVIDERS)[number];
export const PROVIDER_NAME: Record<Provider, string> = { google: "Google", line: "LINE", apple: "Apple" };
export const isProvider = (v: unknown): v is Provider => PROVIDERS.includes(v as Provider);

/** 對方驗證過的這個人。 */
export type Identity = {
  provider: Provider;
  /** 對方給的固定編號。認人只靠它；信箱、名字會變，只當線索。 */
  sub: string;
  email?: string;
  emailOk: boolean;
  /** Apple「隱藏我的電子郵件」的代轉信箱：不能拿來認人，也不當聯絡信箱。 */
  relay?: boolean;
  name?: string;
  picture?: string;
};
/** 對方那邊沒有成功（按取消、憑證不對、對方網站沒回答）。 */
export class SignInError extends Error {}

const GOOGLE = { auth: "https://accounts.google.com/o/oauth2/v2/auth", token: "https://oauth2.googleapis.com/token", keys: "https://www.googleapis.com/oauth2/v3/certs", issuers: ["https://accounts.google.com", "accounts.google.com"] };
const LINE = { auth: "https://access.line.me/oauth2/v2.1/authorize", token: "https://api.line.me/oauth2/v2.1/token", verify: "https://api.line.me/oauth2/v2.1/verify" };
const APPLE = { auth: "https://appleid.apple.com/auth/authorize", token: "https://appleid.apple.com/auth/token", keys: "https://appleid.apple.com/auth/keys", issuer: "https://appleid.apple.com" };
export const APPLE_ISSUER = APPLE.issuer;

/** 後台貼進來的金鑰常常多一個換行，一律先去掉。 */
const set = (...v: (string | undefined)[]): string[] | null => {
  const t = v.map((x) => x?.trim() ?? "");
  return t.every(Boolean) ? t : null;
};
const googleKeys = (e: Env) => set(e.GOOGLE_CLIENT_ID, e.GOOGLE_CLIENT_SECRET);
const lineKeys = (e: Env) => set(e.LINE_CHANNEL_ID, e.LINE_CHANNEL_SECRET);
const appleKeys = (e: Env) => set(e.APPLE_SERVICES_ID, e.APPLE_TEAM_ID, e.APPLE_KEY_ID, e.APPLE_PRIVATE_KEY);
/** 已經開通的（固定順序 Google、LINE、Apple；畫面要怎麼排由畫面決定）。 */
export function openProviders(env: Env): Provider[] {
  if (!env.OIDC_SIGNING_JWK) return [];
  return PROVIDERS.filter((p) => (p === "google" ? googleKeys(env) : p === "line" ? lineKeys(env) : appleKeys(env)) !== null);
}
const need = (keys: string[] | null): string[] => {
  if (!keys) throw new NotConfigured("這個登入方式還沒有設定");
  return keys;
};

/** 登入完回到會員中心的網址：在 Google、LINE、Apple 後台登記的就是這三個，不可以改。 */
export const callbackPath = (p: Provider): string => `/login/${p}/callback`;

export type Trip = { state: string; nonce: string; /** 多一道確認：拿到登入代碼的人，也要有這個才換得到（Google 用）。 */ verifier?: string };

/** 要把人送到哪個網址去登入。 */
export async function authorizeUrl(c: Ctx, p: Provider, t: Trip): Promise<string> {
  const back = `${c.issuer}${callbackPath(p)}`;
  const go = (base: string, q: Record<string, string>) => `${base}?${new URLSearchParams(q)}`;
  if (p === "google") {
    const pkce: Record<string, string> = t.verifier ? { code_challenge: await hashSecret(t.verifier), code_challenge_method: "S256" } : {};
    return go(GOOGLE.auth, { client_id: need(googleKeys(c.env))[0]!, redirect_uri: back, response_type: "code", scope: "openid email profile", state: t.state, nonce: t.nonce, ...pkce, prompt: "select_account" });
  }
  // bot_prompt：同一個畫面順便可以勾「加官方帳號好友」。不關自動登入，在 LINE 裡面按一下就好
  if (p === "line") return go(LINE.auth, { response_type: "code", client_id: need(lineKeys(c.env))[0]!, redirect_uri: back, state: t.state, scope: "openid profile email", nonce: t.nonce, bot_prompt: "normal" });
  // 要名字和信箱時，Apple 規定用 POST 把結果送回來
  return go(APPLE.auth, { response_type: "code", response_mode: "form_post", client_id: need(appleKeys(c.env))[0]!, redirect_uri: back, state: t.state, scope: "name email", nonce: t.nonce });
}

async function post(c: Ctx, url: string, form: Record<string, string>): Promise<Record<string, unknown>> {
  let res: Response;
  try {
    res = await c.fetch(url, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams(form).toString(), signal: AbortSignal.timeout(8000) });
  } catch {
    throw new SignInError("對方沒有回答");
  }
  if (!res.ok) throw new SignInError(`對方回 ${res.status}`);
  return (await res.json()) as Record<string, unknown>;
}
const idToken = (t: Record<string, unknown>): string => {
  if (typeof t.id_token !== "string" || t.id_token.length > 8192) throw new SignInError("沒有拿到憑證");
  return t.id_token;
};
const text = (v: unknown): string | undefined => (typeof v === "string" && v ? v : undefined);
const https = (v: unknown): string | undefined => (typeof v === "string" && /^https:\/\/[^\s]{1,500}$/.test(v) ? v : undefined);
const mail = (v: unknown): string | undefined => (typeof v === "string" && v.includes("@") && v.length <= 254 ? v : undefined);
const subject = (v: unknown): string => {
  if (typeof v !== "string" || !v || v.length > 255) throw new SignInError("沒有拿到編號");
  return v;
};

// ---------- 對方的公開鑰匙（驗簽名用）：記著，不認得的時候再問一次 ----------
const kept = new Map<string, { keys: PublicJwk[]; until: number }>();
async function publicKeys(c: Ctx, url: string, again = false): Promise<PublicJwk[]> {
  const had = kept.get(url);
  if (!again && had && had.until > epoch(c.now)) return had.keys;
  let res: Response;
  try {
    res = await c.fetch(url, { signal: AbortSignal.timeout(5000) });
  } catch {
    throw new SignInError("拿不到對方的公開鑰匙");
  }
  if (!res.ok) throw new SignInError("拿不到對方的公開鑰匙");
  const keys = (((await res.json()) as { keys?: PublicJwk[] }).keys ?? []).filter((k) => k.kty === "RSA" && typeof k.kid === "string");
  const age = Number(/max-age=(\d+)/.exec(res.headers.get("cache-control") ?? "")?.[1] ?? 3600);
  kept.set(url, { keys, until: epoch(c.now) + Math.min(Math.max(age, 60), 86_400) });
  return keys;
}
/** 測試用：忘掉記著的鑰匙。 */
export const forgetKeys = (): void => kept.clear();

async function verified(c: Ctx, token: string, url: string, issuer: string | readonly string[], audiences: readonly string[]): Promise<Claims> {
  if (token.length > 8192 || !audiences.length) throw new SignInError("憑證不對");
  const check = async (again: boolean) => verifyJwt(token, await publicKeys(c, url, again), { issuer, now: epoch(c.now) });
  let claims: Claims;
  try {
    // 對方會換鑰匙：不認得這一把時，重新拿一次再試
    claims = await check(false).catch((e: unknown) => (e instanceof JwtError && e.message === "kid" ? check(true) : Promise.reject(e)));
  } catch (e) {
    throw e instanceof SignInError ? e : new SignInError("憑證不對");
  }
  if (typeof claims.aud !== "string" || !audiences.includes(claims.aud)) throw new SignInError("憑證是給別人的");
  return claims;
}
const yes = (v: unknown) => v === true || v === "true";
export type WithNonce = Identity & { nonce: string | null };

/** Google 給的憑證（App 直接送來的也用它驗）。nonce 由叫的人自己比對。 */
export async function verifyGoogle(c: Ctx, token: string, extra: readonly string[] = []): Promise<WithNonce> {
  const x = await verified(c, token, GOOGLE.keys, GOOGLE.issuers, [need(googleKeys(c.env))[0]!, ...extra]);
  return { provider: "google", sub: subject(x.sub), email: mail(x.email), emailOk: x.email_verified === true, name: text(x.name), picture: https(x.picture), nonce: text(x.nonce) ?? null };
}
/** Apple 給的憑證；audiences＝網頁版的 Services ID，或 iPhone App 的 Bundle ID。 */
export async function verifyApple(c: Ctx, token: string, audiences: readonly string[]): Promise<WithNonce> {
  const x = await verified(c, token, APPLE.keys, APPLE.issuer, audiences);
  const email = mail(x.email);
  return { provider: "apple", sub: subject(x.sub), email, emailOk: !!email && yes(x.email_verified), relay: yes(x.is_private_email) || !!email?.toLowerCase().endsWith("@privaterelay.appleid.com"), nonce: text(x.nonce) ?? null };
}
/** Apple 只有第一次會給名字，而且放在表單裡。中文名字是「姓＋名」。 */
export function appleName(json: string | undefined): string | undefined {
  if (!json || json.length > 2000) return undefined;
  try {
    const n = (JSON.parse(json) as { name?: { firstName?: unknown; lastName?: unknown } }).name;
    const [first, last] = [text(n?.firstName)?.trim() ?? "", text(n?.lastName)?.trim() ?? ""];
    const name = (/[\u3400-\u9fff]/.test(first + last) ? `${last}${first}` : `${first} ${last}`).trim().replace(/\p{Cc}/gu, "");
    return name.slice(0, 100) || undefined;
  } catch {
    return undefined;
  }
}

let appleSigner: { pem: string; key: CryptoKey } | null = null;
/** Apple 的密碼不是固定的：每次用 .p8 私鑰現簽一張，5 分鐘有效。 */
async function appleSecret(c: Ctx): Promise<string> {
  const [client, team, kid, pem] = need(appleKeys(c.env)) as [string, string, string, string];
  if (appleSigner?.pem !== pem) {
    const der = Uint8Array.from(atob(pem.replace(/-----[A-Z ]+-----/g, "").replace(/\s+/g, "")), (ch) => ch.charCodeAt(0));
    appleSigner = { pem, key: await crypto.subtle.importKey("pkcs8", der, { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]) };
  }
  const iat = epoch(c.now);
  const input = [{ alg: "ES256", kid }, { iss: team, iat, exp: iat + 300, aud: APPLE.issuer, sub: client }].map((x) => base64url(utf8(JSON.stringify(x)))).join(".");
  return `${input}.${base64url(new Uint8Array(await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, appleSigner.key, utf8(input))))}`;
}

/** 只拿 Google 的憑證，不看內容（舊接法：憑證交給 App，App 再送回來驗）。 */
export async function googleToken(c: Ctx, code: string, verifier?: string): Promise<string> {
  const [id, secret] = need(googleKeys(c.env)) as [string, string];
  return idToken(await post(c, GOOGLE.token, { grant_type: "authorization_code", code, redirect_uri: `${c.issuer}${callbackPath("google")}`, client_id: id, client_secret: secret, ...(verifier ? { code_verifier: verifier } : {}) }));
}

/** 用對方給的一次性代碼換到「這是誰」。nonce 對不上＝這張憑證不是為這一次登入發的。 */
export async function whoIs(c: Ctx, p: Provider, code: string, t: Omit<Trip, "state">, user?: string): Promise<Identity> {
  const back = `${c.issuer}${callbackPath(p)}`;
  if (p === "line") {
    const [id, secret] = need(lineKeys(c.env)) as [string, string];
    const token = idToken(await post(c, LINE.token, { grant_type: "authorization_code", code, redirect_uri: back, client_id: id, client_secret: secret }));
    // LINE 的憑證請 LINE 自己驗：簽名、頻道、期限、nonce 一次看完
    const x = await post(c, LINE.verify, { id_token: token, client_id: id, nonce: t.nonce });
    if (x.aud !== id || x.nonce !== t.nonce) throw new SignInError("憑證不對");
    const email = mail(x.email);
    return { provider: "line", sub: subject(x.sub), email, emailOk: !!email, name: text(x.name), picture: https(x.picture) };
  }
  const { nonce, ...who } =
    p === "google"
      ? await verifyGoogle(c, await googleToken(c, code, t.verifier))
      : await verifyApple(c, idToken(await post(c, APPLE.token, { grant_type: "authorization_code", code, redirect_uri: back, client_id: need(appleKeys(c.env))[0]!, client_secret: await appleSecret(c) })), [need(appleKeys(c.env))[0]!]);
  if (nonce !== t.nonce) throw new SignInError("憑證不是這一次登入的");
  return p === "apple" ? { ...who, name: appleName(user) } : who;
}
