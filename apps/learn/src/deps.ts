/** 正式站連到的外面：名冊窗口、會員中心（都是同一個帳號裡的內部連線）。 */
import { idClient, rosterClient } from "../../../packages/member-kit/src/index.ts";
import type { Deps } from "./kernel/base.ts";
import type { Env } from "./kernel/env.ts";

export function realDeps(env: Env): Deps {
  if (!env.ROSTER || !env.ID) throw new Error("少了名冊窗口或會員中心的連線（wrangler.jsonc 的 services）");
  return { roster: rosterClient(env.ROSTER, { app: "learn" }), id: idClient(env.ID, { app: "learn" }) };
}
