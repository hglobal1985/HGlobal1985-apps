/** ws 沒有附型別：只寫本機伺服器用到的幾個。 */
declare module "ws" {
  import type { IncomingMessage } from "node:http";
  import type { Duplex } from "node:stream";
  export class WebSocket {
    send(data: unknown): void;
    close(code?: number, reason?: string): void;
    on(type: "message", fn: (data: Buffer, binary: boolean) => void): void;
    on(type: "close", fn: (code: number, reason: Buffer) => void): void;
    on(type: "error", fn: (e: Error) => void): void;
  }
  export class WebSocketServer {
    constructor(o: { noServer: true });
    handleUpgrade(rq: IncomingMessage, socket: Duplex, head: Buffer, done: (ws: WebSocket) => void): void;
  }
}
