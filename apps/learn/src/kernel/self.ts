/** 這支伺服器自己（App 啟動時登記）：背景工作要「照會員打開網站的方式試一次」時用，不另外連線。 */
import type { ExecutionContext } from "../shared.ts";
import type { Base } from "./base.ts";
import type { Env } from "./env.ts";

type Self = { fetch(req: Request, env: Env, exec: ExecutionContext): Promise<Response> };
let self: Self | null = null;
export const knowSelf = (a: Self): void => void (self = a);
export const SITE = "https://learn.hglobal1985.com";
/** 用沒登入的人打開這個網址會怎樣。 */
export function askSelf(b: Base, path: string): Promise<Response> {
  if (!self) throw new Error("網站還沒有啟動");
  return self.fetch(new Request(SITE + path, { headers: { "user-agent": "hg-self-test", "x-guest-id": "self-test" } }), b.env, b.exec);
}
