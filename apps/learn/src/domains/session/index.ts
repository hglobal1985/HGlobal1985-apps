/** 登入、登出、舊登入換新、換帳號（負責：1 會員中心）。 */
import type { Domain } from "../../kernel/domain.ts";
import { tables } from "./tables.ts";

export const session: Domain = { name: "session", tables };
