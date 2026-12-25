/** Cloudflare 執行環境內建的（本機和測試由 packages/devkit/src/hooks.mjs 假裝）。 */
declare module "cloudflare:workers" {
  import type { ExecutionContext } from "../../../packages/shared/src/cloud.ts";
  export class WorkerEntrypoint<E = unknown> {
    constructor(ctx: ExecutionContext, env: E);
    readonly ctx: ExecutionContext;
    readonly env: E;
    fetch?(req: Request): Promise<Response>;
  }
  export class DurableObject<E = unknown> {
    constructor(ctx: DurableObjectState, env: E);
    readonly ctx: DurableObjectState;
    readonly env: E;
  }
  export interface DurableObjectState extends ExecutionContext {
    readonly id: { toString(): string; name?: string };
    readonly storage: {
      sql: { exec<T = Record<string, unknown>>(q: string, ...v: unknown[]): { toArray(): T[]; one(): T } & Iterable<T> };
      get<T>(k: string): Promise<T | undefined>;
      put(k: string, v: unknown): Promise<void>;
      delete(k: string | string[]): Promise<boolean | number>;
      deleteAll(): Promise<void>;
      setAlarm(at: number | Date): Promise<void>;
      getAlarm(): Promise<number | null>;
      deleteAlarm(): Promise<void>;
      transactionSync<T>(fn: () => T): T;
    };
    blockConcurrencyWhile<T>(fn: () => Promise<T>): Promise<T>;
    acceptWebSocket(ws: WebSocket, tags?: string[]): void;
    getWebSockets(tag?: string): WebSocket[];
    setWebSocketAutoResponse(pair?: unknown): void;
    getTags(ws: WebSocket): string[];
  }
}
/** 即時連線的一對（一頭給瀏覽器、一頭留在 Durable Object）。 */
declare class WebSocketPair {
  0: WebSocket;
  1: WebSocket;
}
/** 收到 ask 就自動回 answer，不用叫醒 Durable Object。 */
declare class WebSocketRequestResponsePair {
  constructor(ask: string, answer: string);
}
