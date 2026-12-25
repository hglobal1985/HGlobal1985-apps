/** 名冊窗口的程式入口（Worker hglobal-roster）。沒有公開網址，只有自己帳號裡的 App 用內部連線叫得到。 */
import { type RosterEnv, rosterFetch } from "./handler.ts";

export default { fetch: (req: Request, env: RosterEnv): Promise<Response> => rosterFetch(req, env) };
