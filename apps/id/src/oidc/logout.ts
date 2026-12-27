/**
 * 登出。外面的網站登出：只結束那個網站的登入，寰宇的 App 照舊登入著（登入永久維持，只有他自己在這裡或 App 裡按登出才算）。
 * 沒有說是哪個網站（舊的「登出」網址）：先問一次再登出，不然別人放一個連結就能把會員登出。
 */
import { browserLogin } from "../auth/browser.ts";
import { endGroups } from "../auth/logins.ts";
import type { Ctx } from "../env.ts";
import { batch, row, st } from "../lib/db.ts";
import { dropCookie, fromSelf, wasCookie } from "../lib/http.ts";
import { epoch, JwtError, signingKeys, verifyJwt } from "../lib/jwt.ts";
import { page, redirect, withQuery } from "../lib/page.ts";
import { refused } from "./authorize.ts";
import { clientOf } from "./client.ts";
import { SITES } from "../../../../packages/shared/src/sites.ts";

/** GET /oauth/logout */
export async function oauthLogout(c: Ctx, req: Request): Promise<Response> {
  const q = new URL(req.url).searchParams;
  const [hint, back] = [q.get("id_token_hint"), q.get("post_logout_redirect_uri")];
  let [client, sid] = [q.get("client_id"), ""];
  if (hint) {
    try {
      const x = await verifyJwt(hint, (await signingKeys(c.env)).all, { issuer: c.issuer, now: epoch(c.now), anyAge: true, typ: "JWT" });
      const aud = String([x.aud].flat()[0] ?? "");
      if (client && client !== aud) return refused();
      [client, sid] = [aud, String(x.sid ?? "")];
    } catch (e) {
      if (e instanceof JwtError) return refused();
      throw e;
    }
  }
  if (!client) return askLogout();
  const x = await clientOf(c, client);
  if (!x || (back && !x.leaves.includes(back))) return refused();
  // 有那個網站發的憑證才知道是誰；沒有的話就看這個瀏覽器登入的是誰
  const cur = sid ? await row<{ id: string; member_id: string }>(c.vault, "SELECT id, member_id FROM logins WHERE id = ?", sid) : await browserLogin(c, req);
  const [who, login] = [cur?.member_id, cur?.id];
  if (who && login) await batch(c.vault, [st("UPDATE oauth_tokens SET ended_at = ? WHERE member_id = ? AND client = ? AND login = ? AND ended_at IS NULL", c.at, who, x.id, login)]);
  return back ? redirect(withQuery(back, { state: q.get("state")?.slice(0, 512) })) : page({ title: "已經登出", body: "<h1>已經登出那個網站</h1><p>寰宇的 App 還是登入著。</p>" });
}
const askLogout = (): Response =>
  page({ title: "登出", body: `<h1>要登出嗎？</h1><p>這個瀏覽器上的每一款寰宇 App 都會一起登出。</p><form method="post" action="/oauth/logout"><button class="btn red">登出</button></form><a class="btn plain" href="${SITES.learn}">不要，回去</a>` });
/** POST /oauth/logout：在自己的頁面按的才算。 */
export async function postLogout(c: Ctx, req: Request): Promise<Response> {
  if (!fromSelf(req, c.issuer)) return refused();
  const cur = await browserLogin(c, req);
  if (cur) await endGroups(c, cur.member_id, [cur.shared ?? cur.id], "logout");
  return redirect(SITES.learn, [dropCookie(c.issuer, "sso"), dropCookie(c.issuer, "session"), wasCookie(c.issuer, false)], 303);
}
