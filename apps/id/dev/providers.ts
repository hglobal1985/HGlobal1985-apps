/**
 * 假的 LINE／Google／Apple：測試和本機用，不連到外面。
 * 「登入代碼」裡面直接寫著是誰（JSON），換憑證時照著簽一張，格式和真的一樣。
 */
import { base64url, fromBase64url, randomToken, utf8 } from "../src/lib/crypto.ts";
import { epoch, importKey, signJwt } from "../src/lib/jwt.ts";

export type FakePerson = { sub: string; name?: string; email?: string; picture?: string; nonce: string; /** Apple 的代轉信箱。 */ relay?: boolean };
export const codeOf = (p: FakePerson): string => base64url(utf8(JSON.stringify(p)));
const whoIn = (code: string): FakePerson => JSON.parse(new TextDecoder().decode(fromBase64url(code))) as FakePerson;

/** 做一把簽憑證用的 RSA 鑰匙（JSON 文字）。 */
export async function newSigningKey(kid: string): Promise<string> {
  const pair = await crypto.subtle.generateKey({ name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" }, true, ["sign", "verify"]);
  return JSON.stringify({ ...(await crypto.subtle.exportKey("jwk", pair.privateKey)), kid });
}
/** Apple 用的 .p8 私鑰。 */
export async function newApplePem(): Promise<string> {
  const pair = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]);
  const der = new Uint8Array(await crypto.subtle.exportKey("pkcs8", pair.privateKey));
  return `-----BEGIN PRIVATE KEY-----\n${btoa(String.fromCharCode(...der))}\n-----END PRIVATE KEY-----`;
}

export async function fakeProviders(o: { google: string; line: string; apple: string; now: () => Date }) {
  const key = await importKey(await newSigningKey("provider-1"));
  /** 測試用：叫過哪些網址、要不要假裝壞掉。 */
  const calls: { url: string; form: Record<string, string> }[] = [];
  const state = { down: false };
  const times = () => ({ iat: epoch(o.now()), exp: epoch(o.now()) + 3600 });
  const answer = async (url: string, form: Record<string, string>): Promise<Response> => {
    if (url === "https://oauth2.googleapis.com/token") {
      const p = whoIn(form.code!);
      return Response.json({ id_token: await signJwt({ iss: "https://accounts.google.com", aud: o.google, sub: p.sub, nonce: p.nonce, email: p.email, email_verified: !!p.email, name: p.name, picture: p.picture, ...times() }, key) });
    }
    if (url === "https://appleid.apple.com/auth/token") {
      const p = whoIn(form.code!);
      return Response.json({ id_token: await signJwt({ iss: "https://appleid.apple.com", aud: o.apple, sub: p.sub, nonce: p.nonce, email: p.email, email_verified: "true", is_private_email: p.relay ? "true" : undefined, ...times() }, key) });
    }
    if (url === "https://api.line.me/oauth2/v2.1/token") return Response.json({ id_token: form.code, access_token: randomToken() });
    if (url === "https://api.line.me/oauth2/v2.1/verify") {
      const p = whoIn(form.id_token!);
      return p.nonce === form.nonce ? Response.json({ aud: form.client_id, sub: p.sub, nonce: p.nonce, name: p.name, picture: p.picture, email: p.email }) : Response.json({ error: "invalid_request" }, { status: 400 });
    }
    if (url === "https://www.googleapis.com/oauth2/v3/certs" || url === "https://appleid.apple.com/auth/keys") return Response.json({ keys: [key.pub] }, { headers: { "cache-control": "max-age=3600" } });
    throw new Error(`沒有預期到的對外連線：${url}`);
  };
  const doFetch = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input instanceof Request ? input.url : input);
    const form = Object.fromEntries(new URLSearchParams(String(init?.body ?? "")));
    calls.push({ url, form });
    return state.down ? new Response("壞掉了", { status: 500 }) : answer(url, form);
  }) as typeof fetch;
  return { fetch: doFetch, calls, state, sign: (claims: Record<string, unknown>) => signJwt({ ...claims, ...times() }, key) };
}
