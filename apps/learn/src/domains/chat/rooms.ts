/**
 * 聊天的兩種小房間（Durable Object）。類別名稱不可以改：正式站的聊天紀錄靠它找到（wrangler 的 chat-v1）。
 * - ChatRoom：一個對話一間，訊息存在裡面（邏輯在 room.ts）。名字＝ c＋對話編號。
 * - ChatInbox：一位會員一個信箱（名字＝會員編號；@secretary 是總部的）：
 *     ① 旗子＝「隨機代號:次數」，有任何變化就加一；清單帶著它來問，沒變就不用重抓。
 *     ② 即時連線：App 在前景時連著一條，有新訊息馬上送過去；沒人說話時這裡會睡著，不花錢。
 * 斷線、連不上都沒關係：前台會退回定時帶著旗子來問，訊息本來就在房間裡，不會漏。
 */
import type { DurableObjectState } from "cloudflare:workers";
import type { ChatEvent, ChatPacket } from "../../shared.ts";
import { Room, RoomError } from "./room.ts";

const json = (v: unknown) => new Response(JSON.stringify(v), { headers: { "content-type": "application/json" } });
const opOf = (req: Request) => new URL(req.url).pathname.slice(1);

export class ChatRoom {
  private readonly room: Room;
  constructor(ctx: DurableObjectState) {
    const sql = ctx.storage.sql;
    this.room = new Room({ all: <T,>(q: string, ...v: unknown[]) => sql.exec<T>(q, ...v).toArray(), run: (q, ...v) => void sql.exec(q, ...v) });
  }
  async fetch(req: Request): Promise<Response> {
    const body = ((await req.json().catch(() => null)) ?? {}) as Record<string, unknown>;
    try {
      return json({ data: this.room.handle(opOf(req), body) ?? null });
    } catch (e) {
      if (e instanceof RoomError) return json({ err: { status: e.status, code: e.code, message: e.message } });
      // 只記錯誤本身，不可以把訊息內容寫進紀錄。
      console.error("聊天室出錯：", e instanceof Error ? e.message.slice(0, 200) : "不明");
      return json({ err: { status: 500, code: "chat_room_error", message: "聊天室暫時有問題，請稍後再試" } });
    }
  }
}

/** 一條連線：哪一筆登入、什麼時候連的、正在看哪一間（0＝沒有在看聊天室）。 */
type Seat = { sid: string; at: number; look: number };
type Live = WebSocket & { serializeAttachment(v: unknown): void; deserializeAttachment(): Seat | null };
const MAX_SEATS = 10;
/** 連了這麼久就請它重連一次，順便重新確認還是不是登入中。 */
const SEAT_LIFE = 12 * 3600_000;

export class ChatInbox {
  private readonly ctx: DurableObjectState;
  constructor(ctx: DurableObjectState) {
    this.ctx = ctx;
    // 「還在嗎」由平台直接回答，不用把這裡叫醒。
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair("ping", "pong"));
  }
  async fetch(req: Request): Promise<Response> {
    const op = opOf(req);
    if (op === "live") return this.live(req);
    const body = op === "tell" || op === "kick" ? (((await req.json().catch(() => null)) ?? {}) as { list?: ChatEvent[]; sid?: string }) : {};
    if (op === "kick") {
      for (const ws of this.seats()) if (!body.sid || seatOf(ws).sid === body.sid) close(ws, 4001, "signout");
      return json({ data: null });
    }
    const v = await this.version(op === "tell");
    return json({ data: { v, looking: op === "tell" ? this.tell({ v, list: body.list ?? [] }) : [] } });
  }
  /** 旗子的代號是隨機的：萬一這裡的資料被重設，代號也會不同，畫面不會誤以為沒變化。 */
  private async version(add: boolean): Promise<string> {
    const st = this.ctx.storage;
    let e = await st.get<string>("e");
    if (!e) await st.put("e", (e = crypto.randomUUID().slice(0, 8)));
    let n = (await st.get<number>("n")) ?? 0;
    if (add) await st.put("n", ++n);
    return `${e}:${n}`;
  }
  private seats(): Live[] {
    return this.ctx.getWebSockets() as Live[];
  }
  /** 送給每一條連線；回正在看哪幾間（伺服器就不用再響他的手機）。 */
  private tell(p: ChatPacket): number[] {
    if (!p.list.length) return [];
    const text = JSON.stringify(p);
    const looking = new Set<number>();
    for (const ws of this.seats()) {
      const seat = seatOf(ws);
      if (Date.now() - seat.at > SEAT_LIFE) {
        close(ws, 4000, "again");
        continue;
      }
      try {
        ws.send(text);
        if (seat.look) looking.add(seat.look);
      } catch {
        /* 已經斷了，等它自己重連 */
      }
    }
    return [...looking];
  }
  private async live(req: Request): Promise<Response> {
    if (req.headers.get("upgrade") !== "websocket") return new Response("這裡只接即時連線", { status: 426 });
    const v = await this.version(false);
    const [mine, theirs] = Object.values(new WebSocketPair()) as [WebSocket, Live];
    const old = this.seats().sort((a, b) => seatOf(a).at - seatOf(b).at);
    for (const ws of old.slice(0, Math.max(0, old.length - MAX_SEATS + 1))) close(ws, 4000, "again");
    this.ctx.acceptWebSocket(theirs);
    theirs.serializeAttachment({ sid: req.headers.get("x-sid") ?? "", at: Date.now(), look: 0 } satisfies Seat);
    theirs.send(JSON.stringify({ v, list: [] } satisfies ChatPacket));
    return new Response(null, { status: 101, webSocket: mine } as ResponseInit);
  }
  /** 前台只會說一種話：「look:對話編號」＝正在前景看這一間，0＝沒有在看了。 */
  webSocketMessage(ws: WebSocket, msg: unknown): void {
    const m = typeof msg === "string" ? /^look:(\d{1,15})$/.exec(msg) : null;
    if (m) (ws as Live).serializeAttachment({ ...seatOf(ws as Live), look: Number(m[1]) } satisfies Seat);
  }
  webSocketClose(ws: WebSocket): void {
    close(ws as Live, 1000, "");
  }
  webSocketError(ws: WebSocket): void {
    close(ws as Live, 1011, "");
  }
}
const seatOf = (ws: Live): Seat => ws.deserializeAttachment() ?? { sid: "", at: 0, look: 0 };
function close(ws: Live, code: number, why: string): void {
  try {
    ws.close(code, why);
  } catch {
    /* 已經關了 */
  }
}
