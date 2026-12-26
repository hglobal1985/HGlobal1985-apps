/** Cloudflare 執行環境內建的（本機和測試由 packages/devkit/src/hooks.mjs 假裝）。 */
declare module "cloudflare:workers" {
  import type { ExecutionContext } from "../../../packages/shared/src/cloud.ts";
  export class WorkerEntrypoint<E = unknown> {
    constructor(ctx: ExecutionContext, env: E);
    readonly ctx: ExecutionContext;
    readonly env: E;
    fetch?(req: Request): Promise<Response>;
  }
}
