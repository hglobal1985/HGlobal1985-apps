/**
 * 登入、登出、舊登入換新、換帳號（負責：1 會員中心）。
 * 登入的正本在會員中心，合約寫在 apps/id/README.md；認人的程式在 kernel/session.ts。
 */
import type { Domain } from "../../kernel/domain.ts";
import { get, post } from "../../kernel/router.ts";
import { callback, start } from "./go.ts";
import { end, jobs, redeem, upgrade } from "./keep.ts";
import { tables } from "./tables.ts";
import { ways } from "./ways.ts";

export const session: Domain = {
  name: "session",
  tables,
  jobs,
  routes: [
    get("/session/ways", "open", ways),
    get("/session/start", "open", start),
    get("/session/callback", "open", callback),
    post("/session/redeem", "open", redeem),
    post("/session/upgrade", "open", upgrade),
    post("/session/end", "open", end),
    /** 登入中的裝置：同一支手機的好幾款 App 算一台，自己這台排第一。 */
    get("/session/list", "member", (c) => c.id.call("session/list", {}, c.token)),
  ],
};
