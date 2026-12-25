/** session/*（登入、登出、裝置）和 login/*（登入方式）。 */
import { isProvider, openProviders, PROVIDER_NAME } from "../auth/providers.ts";
import { fail } from "../lib/errors.ts";
import { myLogins, unlink } from "../auth/identity.ts";
import { check, close, devices, end, linkCode, makePass, redeem, upgrade } from "../auth/session.ts";
import { withQuery } from "../lib/page.ts";
import { anyone, app, bearer, me, type Routes } from "../route.ts";

export const SESSION_ROUTES: Routes = {
  /** 哪幾種登入開著（大門要畫哪幾顆）。 */
  "login/open": anyone(async (c) => ({ providers: openProviders(c.env).map((id) => ({ id, name: PROVIDER_NAME[id] })) })),
  "session/redeem": app((c) => redeem(c, c.app.id, c.body)),
  "session/upgrade": app((c) => upgrade(c, c.app.id, c.body)),
  "session/check": app((c) => check(c, c.app.id, bearer(c.req))),
  "session/close": app((c) => close(c, c.app.id, c.body)),
  "session/list": me(async (c) => ({ devices: await devices(c, c.me.login) })),
  "session/end": me((c) => end(c, c.me.login, c.body.which)),
  "session/pass": me((c) => makePass(c, c.me.login, c.app.id, c.body.for)),
  "login/list": me(async (c) => ({ logins: await myLogins(c, c.me.id), open: openProviders(c.env).map((id) => ({ id, name: PROVIDER_NAME[id] })) })),
  /** 要加一種登入方式：回要轉過去的網址（App 自己再補上 state 和 back）。 */
  "login/add": me(async (c) => {
    const p = isProvider(c.body.provider) ? c.body.provider : fail(400, "no_provider", "沒有這種登入方式");
    return { url: withQuery(`${c.issuer}/go/${p}`, { app: c.app.id, link: await linkCode(c, c.me.login, c.app.id) }) };
  }),
  "login/remove": me(async (c) => {
    await unlink(c, c.me.id, isProvider(c.body.provider) ? c.body.provider : fail(400, "no_provider", "沒有這種登入方式"), c.me.id);
    return { logins: await myLogins(c, c.me.id) };
  }),
};
