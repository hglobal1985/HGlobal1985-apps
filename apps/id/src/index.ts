/** Cloudflare 的入口：公開網址、內部連線、排程。真正的程式在 app.ts、internal.ts、jobs/。 */
import { WorkerEntrypoint } from "cloudflare:workers";
import type { ExecutionContext } from "../../../packages/shared/src/cloud.ts";
import { publicFetch } from "./app.ts";
import type { Env } from "./env.ts";
import { internalFetch } from "./internal.ts";
import { runJobs } from "./jobs/index.ts";

export default {
  fetch: (req: Request, env: Env, exec: ExecutionContext) => publicFetch(req, env, exec),
  scheduled: (_event: unknown, env: Env, exec: ExecutionContext) => runJobs(env, exec),
};
/** 自己的 App 從內部連線叫的入口：公開網址沒有接到這裡，外面叫不到。 */
export class Internal extends WorkerEntrypoint<Env> {
  override fetch(req: Request): Promise<Response> {
    return internalFetch(req, this.env, this.ctx);
  }
}
