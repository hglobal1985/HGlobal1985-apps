/** 內部路徑的寫法：每一條都要寫明誰可以叫。 */
import type { Viewer } from "../../../packages/shared/src/member.ts";
import type { App } from "./apps.ts";
import type { Login } from "./auth/logins.ts";
import type { Ctx } from "./env.ts";

export type Body = Record<string, unknown>;
/** 每個內部請求的工具箱：app＝哪款 App 叫的。 */
export type In = Ctx & { app: App; req: Request; url: URL; body: Body };
/** 有登入的請求多了 me：他的名片和職務（剛從名冊拿的，不是抄本）、這次的登入。 */
export type Mine = In & { me: Viewer & { login: Login } };
export type Route = { who: "app" | "anyone"; run: (c: In) => Promise<unknown> } | { who: "me"; run: (c: Mine) => Promise<unknown> };
export type Routes = Record<string, Route>;
/** 只有 App 的伺服器自己可以叫（換登入、通知別的 App…）；從前台網頁轉過來的一律擋下。 */
export const app = (run: (c: In) => Promise<unknown>): Route => ({ who: "app", run });
/** 誰都可以，沒登入也可以：只能回大家本來就看得到的。 */
export const anyone = (run: (c: In) => Promise<unknown>): Route => ({ who: "anyone", run });
/** 登入的人才可以叫；他能做什麼由每一條自己檢查。 */
export const me = (run: (c: Mine) => Promise<unknown>): Route => ({ who: "me", run });

export const bearer = (req: Request): string => /^Bearer ([\w.-]{20,300})$/.exec(req.headers.get("authorization") ?? "")?.[1] ?? "";
