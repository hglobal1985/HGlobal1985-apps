/** 聊天室的小房間（Durable Object，類別名稱不可以改，正式站的聊天紀錄靠它找到）。內容由「5 說」從舊的 apps/launch/src/chat-do.ts 搬過來。 */
import type { DurableObjectState } from "cloudflare:workers";
import type { Env } from "../../kernel/env.ts";

class Room {
  protected readonly ctx: DurableObjectState;
  protected readonly env: Env;
  constructor(ctx: DurableObjectState, env: Env) {
    this.ctx = ctx;
    this.env = env;
  }
  async fetch(_req: Request): Promise<Response> {
    return new Response("聊天室還沒搬好", { status: 503 });
  }
}
export class ChatRoom extends Room {}
export class ChatInbox extends Room {}
