/**
 * 內部連線：同一個雲端帳號裡的 App 叫會員中心做事（不經過公開網路，外面連不到）。
 *   POST https://id/<路徑>，標頭 x-hg-app 是哪款 App、authorization: Bearer <登入串> 是誰。
 * 回 JSON；錯誤是 { error: { code, message } }，message 可以直接給會員看。標頭 x-hg-news：now＝名冊有要馬上做的事件、soon＝有新的通知（十秒後可以拿）。
 * 路徑名單和格式寫在 apps/id/README.md（寫畫面的人照那一份接）。新增路徑兩邊要一起改，測試會對。
 */
import type { ExecutionContext } from "../../../packages/shared/src/cloud.ts";
import { appOf } from "./apps.ts";
import { whoHas } from "./auth/session.ts";
import { closedInside, isClosed } from "./closed.ts";
import { type Deps, type Env, makeCtx } from "./env.ts";
import { fail, failBody } from "./lib/errors.ts";
import { type Body, bearer, type In, type Mine, type Routes } from "./route.ts";
import { CARD_ROUTES } from "./routes/card.ts";
import { MAIL_ROUTES } from "./routes/mail.ts";
import { ME_ROUTES } from "./routes/me.ts";
import { OFFICE_ROUTES } from "./routes/office.ts";
import { ORG_ROUTES } from "./routes/org.ts";
import { PEOPLE_ROUTES } from "./routes/people.ts";
import { REVIEW_ROUTES } from "./routes/review.ts";
import { SESSION_ROUTES } from "./routes/session.ts";
import { WORD_ROUTES } from "./routes/words.ts";

export const INTERNAL: Routes = { ...SESSION_ROUTES, ...ME_ROUTES, ...CARD_ROUTES, ...REVIEW_ROUTES, ...PEOPLE_ROUTES, ...ORG_ROUTES, ...WORD_ROUTES, ...OFFICE_ROUTES, ...MAIL_ROUTES };

export async function internalFetch(req: Request, env: Env, exec: ExecutionContext, deps?: Deps): Promise<Response> {
  if (isClosed(env)) return closedInside();
  const c = makeCtx(env, exec, deps);
  try {
    const url = new URL(req.url);
    const path = url.pathname.slice(1);
    const route = Object.hasOwn(INTERNAL, path) ? INTERNAL[path] : null;
    // App 自己才能叫的，從前台網頁轉過來一律當作沒有這個功能
    if (!route || (route.who === "app" && req.headers.get("x-hg-via"))) return fail(404, "not_found", "會員中心沒有這個功能");
    const from = await appOf(c, req.headers.get("x-hg-app"));
    if (!from) return fail(403, "unknown_app", "這款 App 還沒有在會員中心登記");
    if (from.state === "off") return fail(403, "app_off", "這款 App 已經停用");
    const json = (req.headers.get("content-type") ?? "").includes("json");
    const input: In = { ...c, app: from, req, url, body: json ? (((await req.json().catch(() => null)) ?? {}) as Body) : {} };
    const out = route.who === "me" ? await route.run(await signedIn(input)) : await route.run(input);
    const res = out instanceof Response ? out : Response.json({ ...(out ?? { ok: true }), ...(c.did.undo ? { undo: c.did.undo } : {}) });
    if (c.news.size) res.headers.set("x-hg-news", [...c.news].join(","));
    return res;
  } catch (e) {
    const { status, ...error } = failBody(e);
    return Response.json({ error }, { status, headers: status === 503 ? { "retry-after": "2" } : {} });
  }
}
/** 這個登入串是誰。登出了才說 401；會員中心自己忙，一律 503，不可以把人說成沒登入。 */
async function signedIn(c: In): Promise<Mine> {
  const token = bearer(c.req);
  const x = token ? await whoHas(c, c.app.id, token) : null;
  if (!x || x.answer.card.state !== "ok") return fail(401, "signed_out", "請先登入");
  return { ...c, me: { ...x.answer.card, sid: x.login.id, unsure: false, needsSetup: x.answer.needsSetup, waiting: x.answer.waiting, badgeSet: x.answer.badgeSet, login: x.login } };
}
