/**
 * 假的 Durable Object：同一個程式類別、每個名字一份自己的 SQLite，一次只做一個請求（和正式站一樣）。
 * 即時連線（WebSocket）也在這裡：休眠、附在連線上的資料、自動回 pong 都照正式站的樣子。
 */
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import type { DoNamespace } from "../../shared/src/cloud.ts";

type Listener = (e: { data?: unknown; code?: number; reason?: string }) => void;
/** 一條連線的其中一頭。accept 之前收到的先排隊，才不會漏掉一連上就送來的第一句。 */
export class FakeSocket {
  readyState = 1;
  peer!: FakeSocket;
  /** 被聊天室接走的那一頭：話直接交給它，不用掛監聽。 */
  owner: { message(d: unknown): void; close(code: number, reason: string): void } | null = null;
  private early: (() => void)[] | null = [];
  private kept: unknown = null;
  private readonly on = new Map<string, Listener[]>();
  addEventListener(type: string, fn: Listener): void {
    this.on.set(type, [...(this.on.get(type) ?? []), fn]);
  }
  accept(): void {
    const list = this.early;
    this.early = null;
    for (const f of list ?? []) f();
  }
  serializeAttachment(v: unknown): void {
    this.kept = structuredClone(v);
  }
  deserializeAttachment(): unknown {
    return structuredClone(this.kept);
  }
  send(data: unknown): void {
    if (this.readyState !== 1) throw new Error("連線已經關了");
    this.peer.later(() => (this.peer.owner ? this.peer.owner.message(data) : this.peer.fire("message", { data })));
  }
  close(code = 1000, reason = ""): void {
    if (this.readyState === 3) return;
    this.readyState = 3;
    this.peer.later(() => {
      if (this.peer.readyState === 3) return;
      if (this.peer.owner) return this.peer.owner.close(code, reason);
      this.peer.readyState = 3;
      this.peer.fire("close", { code, reason });
    });
  }
  private later(f: () => void): void {
    if (this.early && !this.owner) this.early.push(f);
    else f();
  }
  private fire(type: string, e: Parameters<Listener>[0]): void {
    for (const f of this.on.get(type) ?? []) f(e);
  }
}
class FakePair {
  0 = new FakeSocket();
  1 = new FakeSocket();
  constructor() {
    this[0].peer = this[1];
    this[1].peer = this[0];
  }
}
/** Node 的 Response 不准回 101，正式站可以：補上，並帶著那一條連線。 */
function allowLive(): void {
  const g = globalThis as unknown as { Response: typeof Response & { live?: true }; WebSocketPair?: unknown; WebSocketRequestResponsePair?: unknown };
  g.WebSocketPair ??= FakePair;
  g.WebSocketRequestResponsePair ??= class {
    request: string;
    response: string;
    constructor(request: string, response: string) {
      this.request = request;
      this.response = response;
    }
  };
  if (g.Response.live) return;
  const Real = g.Response;
  g.Response = class extends Real {
    static live = true as const;
    /** 系統自己做出來的回應也要認得（不是這個類別做的，但一樣是 Response）。 */
    static override [Symbol.hasInstance](x: unknown): boolean {
      return x instanceof Real;
    }
    readonly webSocket?: FakeSocket;
    constructor(body?: BodyInit | null, init?: ResponseInit & { webSocket?: FakeSocket }) {
      const up = init?.status === 101;
      super(body, up ? { ...init, status: 200 } : init);
      if (!up) return;
      Object.defineProperty(this, "status", { value: 101 });
      this.webSocket = init.webSocket;
    }
  } as never;
}

type Thing = { fetch(req: Request): Promise<Response>; webSocketMessage?(ws: unknown, m: unknown): unknown; webSocketClose?(ws: unknown, code: number, why: string, clean: boolean): unknown };
export type ThingClass = new (ctx: never, env: never) => Thing;
export type FakeDo = DoNamespace & {
  /** 換成新的程式，裡面存的東西都留著（部署新版就是這樣）。 */
  use(cls: ThingClass): void;
  /** 全部睡著再醒來：記憶體清空，資料和連線還在。 */
  sleep(): void;
  /** 直接看某一間的資料庫。 */
  raw(name: string): DatabaseSync;
  names(): string[];
};
type Cell = { db: DatabaseSync; one: Thing | null; socks: FakeSocket[]; auto: { request: string; response: string } | null; turn: Promise<unknown> };

/** folder＝存成檔案（重開還在）；不給就只放記憶體。 */
export function fakeDo(cls: ThingClass, o: { env?: unknown; folder?: string } = {}): FakeDo {
  allowLive();
  let now = cls;
  const cells = new Map<string, Cell>();
  if (o.folder) mkdirSync(o.folder, { recursive: true });
  const cell = (name: string): Cell => {
    let c = cells.get(name);
    if (!c) {
      const db = new DatabaseSync(o.folder ? join(o.folder, `${encodeURIComponent(name)}.sqlite`) : ":memory:");
      db.exec("CREATE TABLE IF NOT EXISTS _cf_KV (key TEXT PRIMARY KEY, value TEXT)");
      cells.set(name, (c = { db, one: null, socks: [], auto: null, turn: Promise.resolve() }));
    }
    return c;
  };
  const exec = (db: DatabaseSync, sql: string, v: unknown[]) => {
    if (v.length > 100) throw new Error("too many SQL variables（一句最多 100 個參數）");
    if (/\b(LIKE|GLOB)\s*\?/i.test(sql) && v.some((x) => typeof x === "string" && /^%|%$/.test(x) && Buffer.byteLength(x) > 50)) throw new Error("LIKE or GLOB pattern too complex（比對字最多 50 個位元組）");
    const list = db.prepare(sql).all(...(v as never[])).map((r) => ({ ...(r as object) }));
    return { toArray: () => list, one: () => (list.length === 1 ? list[0] : (() => { throw new Error(`要剛好一筆，結果有 ${list.length} 筆`); })()), [Symbol.iterator]: () => list[Symbol.iterator]() };
  };
  const state = (c: Cell, name: string) => ({
    id: { toString: () => name, name },
    storage: {
      sql: { exec: (sql: string, ...v: unknown[]) => exec(c.db, sql, v) },
      get: async (k: string) => {
        const r = c.db.prepare("SELECT value FROM _cf_KV WHERE key = ?").get(k) as { value: string } | undefined;
        return r && (JSON.parse(r.value) as unknown);
      },
      put: async (k: string, v: unknown) => void c.db.prepare("INSERT INTO _cf_KV VALUES (?1, ?2) ON CONFLICT(key) DO UPDATE SET value = ?2").run(k, JSON.stringify(v)),
      delete: async (k: string) => c.db.prepare("DELETE FROM _cf_KV WHERE key = ?").run(k).changes > 0,
      transactionSync: <T,>(f: () => T): T => {
        c.db.exec("BEGIN");
        try {
          const r = f();
          c.db.exec("COMMIT");
          return r;
        } catch (e) {
          c.db.exec("ROLLBACK");
          throw e;
        }
      },
    },
    blockConcurrencyWhile: async <T,>(f: () => Promise<T>) => f(),
    waitUntil: (p: Promise<unknown>) => void p,
    acceptWebSocket: (ws: FakeSocket) => {
      c.socks.push(ws);
      ws.owner = {
        message: (d) => (c.auto && d === c.auto.request ? ws.send(c.auto.response) : void wake(c, name).webSocketMessage?.(ws, d)),
        close: (code, why) => {
          c.socks = c.socks.filter((x) => x !== ws);
          wake(c, name).webSocketClose?.(ws, code, why, true);
          ws.readyState = 3;
        },
      };
    },
    getWebSockets: () => c.socks.filter((x) => x.readyState === 1),
    setWebSocketAutoResponse: (p?: Cell["auto"]) => void (c.auto = p ?? null),
  });
  const wake = (c: Cell, name: string): Thing => (c.one ??= new now(state(c, name) as never, (o.env ?? {}) as never));
  return {
    idFromName: (name) => name,
    get: (id) => {
      const name = String(id);
      const c = cell(name);
      return {
        fetch: (input: string | Request, init?: RequestInit) => {
          const job = c.turn.then(() => wake(c, name).fetch(typeof input === "string" ? new Request(input, init) : input));
          c.turn = job.catch(() => undefined);
          return job;
        },
      } as never;
    },
    use: (next) => {
      now = next;
      for (const c of cells.values()) c.one = null;
    },
    sleep: () => {
      for (const c of cells.values()) c.one = null;
    },
    raw: (name) => cell(name).db,
    names: () => [...cells.keys()],
  };
}
