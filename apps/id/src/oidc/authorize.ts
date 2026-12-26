/**
 * 標準登入第一步：外面的網站把人轉過來，登入好就帶著一次性代碼轉回去。
 * 不另外問「同意嗎？」（那個網站的登入按鈕下面會寫清楚會拿到什麼，杜杜龍 2026-12-25 定的）。
 */
import { browserLogin } from "../auth/browser.ts";
import { peekCode, putCode } from "../auth/codes.ts";
import type { Login } from "../auth/logins.ts";
import { type Ctx, later } from "../env.ts";
import { hashSecret, randomToken } from "../lib/crypto.ts";
import { batch, st } from "../lib/db.ts";
import { page, redirect, withQuery } from "../lib/page.ts";
import { clientOf, words } from "./client.ts";

/** 代碼一分鐘內要換、只能換一次。 */
const CODE_SECONDS = 60;
/** 登入到一半（要去 LINE 轉一圈）：原本的要求先收著，網址才不會太長、內容也改不了。since＝要重新登入，這個時間以後的才算。 */
type Kept = { oidc: true; q: Record<string, string>; since: string | null };

export const refused = (): Response => page({ title: "無法登入", status: 400, body: "<h1>無法登入</h1><p>登入要求無效，請回到原本的 App 或網站，再按一次登入。</p>" });

/** GET /oauth/authorize */
export async function authorize(c: Ctx, req: Request): Promise<Response> {
  const asked = new URL(req.url).searchParams;
  const k = asked.get("k");
  const kept = k ? (await peekCode<Kept>(c, "challenge", k))?.data : null;
  if (k && kept?.oidc !== true) return refused();
  // 同一個參數寫兩次：每一家讀到的可能不一樣，整個不收
  if (!kept && [...asked.keys()].length !== new Set(asked.keys()).size) return refused();
  const q: Record<string, string> = kept ? kept.q : Object.fromEntries(asked);

  // 網站沒登記、轉回的網址不是一字不差：只能顯示錯誤，絕對不可以轉過去
  const client = await clientOf(c, q.client_id);
  const back = q.redirect_uri;
  if (!client || !back || !client.returns.includes(back)) return refused();
  const no = (error: string, error_description: string): Response => redirect(withQuery(back, { error, error_description, state: q.state?.slice(0, 512), iss: c.issuer }));

  if (q.request || q.request_uri) return no("request_not_supported", "Request objects are not supported");
  if (q.response_type !== "code") return no("unsupported_response_type", "Only response_type=code is supported");
  if (q.response_mode && q.response_mode !== "query") return no("invalid_request", "Only response_mode=query is supported");
  const scopes = words(q.scope);
  if (!scopes.includes("openid")) return no("invalid_scope", "openid scope is required");
  const over = scopes.find((s) => !client.scopes.includes(s));
  if (over) return no("invalid_scope", `Scope not allowed: ${over.slice(0, 60)}`);
  if (!/^[A-Za-z0-9_-]{43}$/.test(q.code_challenge ?? "") || q.code_challenge_method !== "S256") return no("invalid_request", "PKCE with code_challenge_method=S256 is required");
  if (!q.state || q.state.length > 512) return no("invalid_request", "state is required");
  if (q.nonce !== undefined && q.nonce.length > 512) return no("invalid_request", "nonce is too long");
  const prompts = words(q.prompt);
  if (prompts.some((p) => !["none", "login", "consent", "select_account"].includes(p)) || (prompts.includes("none") && prompts.length > 1)) return no("invalid_request", "Unsupported prompt value");
  if (q.max_age !== undefined && !/^\d{1,9}$/.test(q.max_age)) return no("invalid_request", "max_age must be a non-negative integer");

  const login = await browserLogin(c, req);
  const again = (x: Login): boolean =>
    kept ? !!kept.since && x.auth_at < kept.since : prompts.includes("login") || prompts.includes("select_account") || (q.max_age !== undefined && c.now.getTime() - Date.parse(x.auth_at) > Number(q.max_age) * 1000);
  if (!login || again(login)) {
    if (prompts.includes("none")) return no("login_required", "Sign-in is required");
    const key = k ?? (await putCode(c, { kind: "challenge", seconds: 7200, data: { oidc: true, q, since: login ? c.at : null } satisfies Kept }));
    return redirect(withQuery("/login", { return_to: `/oauth/authorize?k=${encodeURIComponent(key)}` }));
  }
  const code = randomToken();
  await batch(c.vault, [
    st(
      "INSERT INTO oauth_codes (hash, client, member_id, login, return_url, scope, challenge, nonce, auth_at, created_at, expires_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
      await hashSecret(code), client.id, login.member_id, login.id, back, scopes.join(" "), q.code_challenge!, q.nonce ?? null, login.auth_at, c.at, later(c, CODE_SECONDS),
    ),
  ]);
  return redirect(withQuery(back, { code, state: q.state, iss: c.issuer }));
}
