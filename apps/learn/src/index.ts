/** Cloudflare 的入口：把請求、排程、佇列、聊天室接到 App。真正的程式在 kernel/app.ts 和 domains/。 */
import { WorkerEntrypoint } from "cloudflare:workers";
import { files } from "hg:front";
import { realDeps } from "./deps.ts";
import { domains } from "./domains/index.ts";
import { App } from "./kernel/app.ts";
import type { Env } from "./kernel/env.ts";
import type { JobMsg } from "./kernel/jobs.ts";
import type { ExecutionContext, QueueBatch } from "./shared.ts";
import { page } from "./shell/index.ts";
import { packedFiles } from "./shell/packed.ts";

const app = new App({ domains, deps: realDeps, page });
const ASSETS = packedFiles(files);

export default {
  fetch: (req: Request, env: Env, exec: ExecutionContext) => app.fetch(req, { ...env, ASSETS }, exec),
  scheduled: (_e: unknown, env: Env, exec: ExecutionContext) => app.scheduled(env, exec),
  queue: (batch: QueueBatch<JobMsg>, env: Env, exec: ExecutionContext) => app.queue(batch, env, exec),
};
/** 自己的其他程式（會員中心…）從內部連線叫的入口：多了 need: "internal" 的網址。 */
export class Internal extends WorkerEntrypoint<Env> {
  override fetch(req: Request): Promise<Response> {
    return app.fetch(req, { ...this.env, ASSETS }, this.ctx, { internal: true });
  }
}
export { ChatInbox, ChatRoom } from "./domains/chat/rooms.ts";
