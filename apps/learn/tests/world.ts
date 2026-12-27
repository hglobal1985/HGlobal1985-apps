/**
 * 測試用的整套網站：真的伺服器程式＋假的雲端＋示範資料（dev/seed.ts）。
 *   const w = await world();
 *   const r = await w.as("partner").get("/courses/c-night");   // r.status、r.body
 *   await w.drain();                                          // 等回應後才做的事做完
 */
import { fileURLToPath } from "node:url";
import { type FakeD1, type FakeDo, type FakeSocket, bindTo, fakeCtx, fakeDo, fakeKV, fakeQueue, fakeR2, openD1 } from "../../../packages/devkit/src/index.ts";
import { FAKE_CARDS, type FakeOptions, fakeId, fakeRoster } from "../../../packages/member-kit/src/fake.ts";
import type { Card } from "../../../packages/member-kit/src/index.ts";
import type { Festival } from "../../../packages/shared/src/festival-set.ts";
import { saveSession } from "../../../packages/member-kit/src/session.ts";
import { seedDemo } from "../dev/seed.ts";
import { ChatInbox, ChatRoom } from "../src/domains/chat/rooms.ts";
import { domains } from "../src/domains/index.ts";
import { App } from "../src/kernel/app.ts";
import type { Deps } from "../src/kernel/base.ts";
import type { Domain } from "../src/kernel/domain.ts";
import type { Env } from "../src/kernel/env.ts";
import type { JobMsg } from "../src/kernel/jobs.ts";
import { Memory } from "../src/kernel/memory.ts";
import { cookieName } from "../src/kernel/session.ts";
import { lookNow } from "../src/shell/fest.ts";
import { page } from "../src/shell/index.ts";

const ROOT = fileURLToPath(new URL("../", import.meta.url));
export const FOLDERS = { db: `${ROOT}migrations`, watch: `${ROOT}migrations-watch`, events: `${ROOT}migrations-events`, chat: `${ROOT}migrations-chat` };
export const ORIGIN = "https://learn.test";
export type Reply<T> = { status: number; body: T; headers: Headers; res: Response };
export type Client = {
  get<T = any>(path: string, headers?: Record<string, string>): Promise<Reply<T>>;
  post<T = any>(path: string, body?: unknown, headers?: Record<string, string>): Promise<Reply<T>>;
  put<T = any>(path: string, body?: unknown, headers?: Record<string, string>): Promise<Reply<T>>;
  del<T = any>(path: string, body?: unknown, headers?: Record<string, string>): Promise<Reply<T>>;
  /** 完整的網址和請求（圖片、畫面、舊的 /api/v2）。 */
  raw(path: string, init?: RequestInit): Promise<Response>;
  token: string | null;
};
export type WorldOptions = {
  /** 換掉假名冊的內容（多幾個人、改獎銜）。 */
  roster?: FakeOptions;
  /** 假的會員中心會回答的路徑。 */
  id?: Parameters<typeof fakeId>[0];
  env?: Partial<Env>;
  /** 多登記幾區（測地基用）。 */
  more?: Domain[];
  /** 不要示範資料。 */
  empty?: boolean;
  /** 打包好的前台檔案（網址 → 內容），例如 "/shell.json"；沒給的都回 404。 */
  files?: Record<string, unknown>;
  /** 節日佈景的檔期（後台的設定）；沒寫就是沒有過節，測試才不會十二月跑和一月跑不一樣。 */
  fest?: Festival[];
  /** 不用假的名冊和會員中心，接這一組（tests/central.ts 接的是真的會員中心程式）。 */
  deps?: () => Deps;
};

export async function world(o: WorldOptions = {}) {
  const db = openD1({ folders: [FOLDERS.db] });
  if (!o.empty) await seedDemo(db);
  db.raw.prepare("INSERT INTO settings (key, value_json, updated_at) VALUES ('festivals', ?, '')").run(JSON.stringify({ list: o.fest ?? [] }));
  const flags = { down: false };
  const cards: Card[] = o.roster?.cards ?? FAKE_CARDS.map((c) => structuredClone(c));
  const roster = fakeRoster({ ...o.roster, cards, down: () => flags.down || !!o.roster?.down?.() });
  const id = fakeId(o.id);
  const exec = fakeCtx();
  const jobs = fakeQueue<JobMsg>();
  const push = fakeQueue<JobMsg>();
  const env = {
    DB: db, WATCH: openD1({ folders: [FOLDERS.watch] }), EVENTS: openD1({ folders: [FOLDERS.events] }), CHAT: openD1({ folders: [FOLDERS.chat] }),
    MEDIA: fakeR2(), SHARED: fakeKV(), MEMORY: new Memory(), JOBS: jobs, PUSH_JOBS: push, GIT_SHA: "test",
    CHAT_ROOM: fakeDo(ChatRoom), CHAT_INBOX: fakeDo(ChatInbox),
    ASSETS: bindTo((r) => {
      const f = o.files?.[new URL(r.url).pathname];
      return f === undefined ? new Response("沒有這個檔案", { status: 404 }) : Response.json(f);
    }),
    ...o.env,
  } as Env & { DB: FakeD1; WATCH: FakeD1; EVENTS: FakeD1; CHAT: FakeD1; CHAT_ROOM: FakeDo; CHAT_INBOX: FakeDo };
  const app = new App({ domains: [...domains, ...(o.more ?? [])], deps: o.deps ?? (() => ({ roster, id })), page, look: lookNow });

  const clients = new Map<string, Client>();
  /** 用這個人的身分（代號見 packages/member-kit/src/fake.ts）；"guest"＝沒登入。 */
  const as = (who: string): Client => {
    const had = clients.get(who);
    if (had) return had;
    const token = who === "guest" ? null : `${who}.test-token-for-${who.padEnd(20, "x")}`;
    let ready: Promise<void> | null = null;
    const login = async () => {
      if (!token) return;
      const down = flags.down;
      flags.down = false;
      const answer = await roster.viewer(who);
      flags.down = down;
      if (!answer) throw new Error(`假名冊裡沒有「${who}」這位會員`);
      await saveSession({ db: env.DB, roster, id, now: "2026-12-01T00:00:00.000Z", after: () => undefined }, token, `s-${who}`, answer, "測試", "web");
    };
    const raw = async (path: string, init: RequestInit = {}) => {
      await (ready ??= login());
      const h = new Headers(init.headers);
      if (token && !h.has("cookie") && !h.has("authorization")) h.set("cookie", `${cookieName(env)}=${token}`);
      if (!token && !h.has("x-guest-id")) h.set("x-guest-id", "guest-test-0001");
      if ((init.method ?? "GET") !== "GET" && !h.has("origin")) h.set("origin", ORIGIN);
      return app.fetch(new Request(ORIGIN + path, { ...init, headers: h }), env, exec);
    };
    const call = async (method: string, path: string, body?: unknown, headers: Record<string, string> = {}): Promise<Reply<any>> => {
      const res = await raw(path.startsWith("/api/") ? path : `/api/v3${path}`, { method, headers: { ...(body === undefined ? {} : { "content-type": "application/json" }), ...headers }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
      const text = await res.clone().text();
      let out: unknown = text;
      try {
        out = JSON.parse(text);
      } catch {
        /* 不是 JSON 就給原文 */
      }
      return { status: res.status, body: out, headers: res.headers, res };
    };
    const c: Client = { token, raw, get: (p, h) => call("GET", p, undefined, h), post: (p, b, h) => call("POST", p, b ?? {}, h), put: (p, b, h) => call("PUT", p, b ?? {}, h), del: (p, b, h) => call("DELETE", p, b, h) };
    clients.set(who, c);
    return c;
  };
  /** 打開即時連線（App 在前景時連著的那一條）；got＝收到的每一包。 */
  const live = async (who: string, headers: Record<string, string> = {}) => {
    const res = (await as(who).raw("/api/v3/chat/live", { headers: { upgrade: "websocket", origin: ORIGIN, ...headers } })) as Response & { webSocket?: FakeSocket };
    const got: { v: string; list: Record<string, any>[] }[] = [];
    const state = { status: res.status, got, closed: null as { code?: number; reason?: string } | null, events: () => got.flatMap((x) => x.list), say: (t: string) => res.webSocket!.send(t), close: () => res.webSocket!.close(1000) };
    res.webSocket?.addEventListener("message", (e) => void (e.data !== "pong" && got.push(JSON.parse(String(e.data)))));
    res.webSocket?.addEventListener("close", (e) => (state.closed = e));
    res.webSocket?.accept();
    return state;
  };
  return {
    app, env, exec, roster, cards, id, as, live, jobs, push,
    /** 假裝會員中心、名冊問不到。 */
    down: (on = true) => void (flags.down = on),
    /** 等回應後才做的事做完；run＝連佇列裡的工作也做完。 */
    drain: async (run = false) => {
      await exec.drain();
      for (let i = 0; run && i < 50; i++) {
        const list = [...jobs.sent.splice(0), ...push.sent.splice(0)];
        if (!list.length) break;
        await app.queue({ messages: list.map((body) => ({ id: "", body, attempts: 1, timestamp: new Date(), ack() {}, retry() {} })) } as never, env, exec);
        await exec.drain();
      }
    },
    /** 讀寫資料庫（看結果用）。 */
    one: <T = any>(sql: string, ...v: unknown[]): T => ({ ...(db.raw.prepare(sql).get(...(v as never[])) as object) }) as T,
    all: <T = any>(sql: string, ...v: unknown[]): T[] => db.raw.prepare(sql).all(...(v as never[])).map((r) => ({ ...(r as object) })) as T[],
    /** 改名片（換中心、換獎銜、加職務）。 */
    card: (who: string, change: Partial<Card>) => {
      const c = cards.find((x) => x.id === who)!;
      Object.assign(c, change, { ver: c.ver + 1 });
      env.MEMORY!.notes.clear();
    },
  };
}
export type World = Awaited<ReturnType<typeof world>>;
