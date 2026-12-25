/** 讓 Node 直接執行 Worker 程式：把 cloudflare:workers 換成假的。用法：node --import packages/devkit/src/hooks.mjs … */
import { registerHooks } from "node:module";

const FAKE = `
export class DurableObject { constructor(ctx, env) { this.ctx = ctx; this.env = env; } }
export class WorkerEntrypoint { constructor(ctx, env) { this.ctx = ctx; this.env = env; } }
export class RpcTarget {}
export const env = {};
`;
registerHooks({
  resolve(spec, ctx, next) {
    if (spec === "cloudflare:workers") return { url: `data:text/javascript,${encodeURIComponent(FAKE)}`, shortCircuit: true };
    return next(spec, ctx);
  },
});
