/**
 * 聊天的 Durable Object（杜杜龍 2026-12-19：聊天擴充到 20 萬人，第一優先是穩定）。
 * 只由 src/index.ts 匯出給 Cloudflare；邏輯都在 core/chat-room-core.ts（測試直接跑那一份）。
 * - ChatRoom：一個對話一個房間，訊息存在房間內建的 SQLite（每間 10 GB、房間數沒有上限）。
 * - ChatInbox：一個人一個「信箱旗子」，只記版本號（core/chat-rooms.ts）。
 * 這裡不用即時連線（WebSocket）：杜杜龍 2026-12-19「不一定要即時，第一優先是穩定」，畫面照舊定時詢問、只是問得更省。
 */
import { RoomCore, RoomError } from "./core/chat-room-core.ts";

type SqlCursor = { toArray(): Record<string, unknown>[] };
type DoState = {
  storage: {
    sql: { exec(query: string, ...binds: unknown[]): SqlCursor };
    get<T>(key: string): Promise<T | undefined>;
    put(key: string, value: unknown): Promise<void>;
  };
};
const json = (v: unknown) => new Response(JSON.stringify(v), { headers: { "content-type": "application/json" } });
const opOf = (req: Request) => new URL(req.url).pathname.slice(1);

export class ChatRoom {
  private readonly core: RoomCore;
  constructor(state: DoState) {
    const sql = state.storage.sql;
    this.core = new RoomCore({ all: <T,>(q: string, ...b: unknown[]) => sql.exec(q, ...b).toArray() as T[], run: (q, ...b) => void sql.exec(q, ...b) });
  }
  async fetch(req: Request): Promise<Response> {
    const body = ((await req.json().catch(() => ({}))) ?? {}) as Record<string, unknown>;
    try {
      return json({ data: this.core.handle(opOf(req), body) ?? null });
    } catch (e) {
      if (e instanceof RoomError) return json({ err: { status: e.status, code: e.code, message: e.message } });
      console.error("chat room do", e instanceof Error ? e.message : "error");
      return json({ err: { status: 500, code: "chat_room_error", message: "聊天室暫時有問題，請稍後再試" } });
    }
  }
}

export class ChatInbox {
  private readonly state: DoState;
  constructor(state: DoState) {
    this.state = state;
  }
  async fetch(req: Request): Promise<Response> {
    const st = this.state.storage;
    // 版本＝「這個旗子的隨機代號:次數」：萬一旗子資料被重設，代號也會不同，畫面不會誤以為沒變化。
    let e = await st.get<string>("e");
    if (!e) (e = crypto.randomUUID().slice(0, 8)), await st.put("e", e);
    let n = (await st.get<number>("n")) ?? 0;
    if (opOf(req) === "bump") (n += 1), await st.put("n", n);
    return json({ data: `${e}:${n}` });
  }
}
