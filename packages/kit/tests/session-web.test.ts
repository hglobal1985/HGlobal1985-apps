/** 網頁打開時怎麼認人：舊網站的登入換新、會員中心還認得這個瀏覽器就接回來；會員中心忙的時候不可以叫他登入。 */
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { registerHooks } from "node:module";
import { type TestContext, test } from "node:test";
import { fileURLToPath } from "node:url";

// 這裡要測網頁那一份：「./old」拿 old.web.ts（其他測試拿手機那一份）
registerHooks({
  resolve(name, context, next) {
    const web = /^\.\.?\/[^?]*$/.test(name) && !/\.\w+$/.test(name) && context.parentURL?.includes("/packages/kit/src/") ? new URL(`${name}.web.ts`, context.parentURL) : null;
    return next(web && existsSync(fileURLToPath(web)) ? web.href : name, context);
  },
});
const ID = "https://id.hglobal1985.com/go/ask";
const REFRESH = "hglobal.learn.refresh";
type Said = { status?: number; body?: object };
type Me = { id: string | null };
type Server = Record<string, (body: Record<string, unknown>, me: Me) => Said | Promise<never>>;
/** 舊網站另外存在 IndexedDB 的那一份備份。 */
const keepBox = (token: string) => {
  const later = (r: { onsuccess?: () => void }) => (queueMicrotask(() => r.onsuccess?.()), r);
  return { open: () => later({ result: { close: () => undefined, transaction: () => ({ objectStore: () => ({ get: () => later({ result: token } as object) }) }) } } as object) };
};
let n = 0;
/** 一個瀏覽器：存了什麼、Cookie 有什麼、伺服器怎麼回。who＝現在是誰（換好登入以後會變）；keep＝localStorage 被清掉、只剩備份。 */
async function browser(t: TestContext, o: { saved?: Record<string, string>; keep?: string; cookie?: string; host?: string; who?: string; on?: Server }) {
  t.mock.timers.enable({ apis: ["setTimeout", "Date"], now: Date.parse("2026-12-27T00:00:00Z") });
  const saved = new Map(Object.entries(o.saved ?? {}));
  const box = { getItem: (k: string) => saved.get(k) ?? null, setItem: (k: string, v: string) => void saved.set(k, v), removeItem: (k: string) => void saved.delete(k) };
  const me: Me = { id: o.who ?? null };
  const calls: string[] = [];
  const on: Server = {
    "/session/upgrade": () => ((me.id = "partner"), { body: {} }),
    "/session/redeem": () => ((me.id = "partner"), { body: {} }),
    "/session/end": () => ((me.id = null), { body: {} }),
    [ID]: () => ({ body: { code: null } }),
    ...o.on,
  };
  Object.assign(globalThis, {
    window: { indexedDB: o.keep && keepBox(o.keep), localStorage: box, sessionStorage: { getItem: () => null, setItem: () => undefined, removeItem: () => undefined }, location: { hostname: o.host ?? "learn.hglobal1985.com", pathname: "/", search: "" }, addEventListener: () => undefined },
    document: { cookie: o.cookie ?? "", addEventListener: () => undefined },
    fetch: async (url: string, init: RequestInit) => {
      const path = url.replace(/^\/api\/v3/, "");
      if (path === "/boot") return Response.json({ viewer: me.id && { id: me.id, unsure: false } });
      calls.push(path);
      const { status = 200, body = {} } = await on[path]!(JSON.parse(String(init.body ?? "{}")) as Record<string, unknown>, me);
      return Response.json(body, { status });
    },
  });
  const s = (await import(`../src/session/session.ts?n=${n++}`)) as typeof import("../src/session/session.ts");
  /** 等手上的事都做完；ms＝時鐘再走多久。 */
  const pass = async (ms = 0) => {
    for (let left = ms; left >= 0; left -= 1000) {
      t.mock.timers.tick(Math.min(1000, Math.max(left, 0)));
      for (let i = 0; i < 40; i++) await new Promise((ok) => setImmediate(ok));
    }
  };
  return { s, saved, calls, pass, state: () => [s.sessionStore.get().state, s.sessionStore.get().viewer?.id ?? null] };
}
const guest = { viewer: null } as never;

test("瀏覽器把舊網站存的登入清掉了、會員中心還認得他：在背後接回來，不用再登入", async (t) => {
  let state = "";
  // 比較舊的 iPhone（15.4 以前）沒有這個函式，也要接得回來
  Object.defineProperty(globalThis.crypto, "randomUUID", { value: undefined, configurable: true });
  const b = await browser(t, { on: { [ID]: (x) => ((state = String(x.state)), { body: { code: "one-time" } }) } });
  b.s.startSession(guest);
  assert.deepEqual(b.state(), ["guest", null], "畫面不用等");
  await b.pass();
  assert.deepEqual([b.state(), b.calls], [["member", "partner"], [ID, "/session/redeem"]]);
  assert.match(state, /^[0-9a-f]{32}$/);
});

test("沒登入過的訪客：每個瀏覽器只問一次；之後要有「在別款寰宇 App 登入過」的小記號才再問", async (t) => {
  const b = await browser(t, {});
  b.s.startSession(guest);
  await b.pass();
  assert.deepEqual([b.state(), b.calls], [["guest", null], [ID]]);
  const saved = Object.fromEntries(b.saved);
  t.mock.timers.reset();
  const again = await browser(t, { saved });
  again.s.startSession(guest);
  await again.pass();
  assert.deepEqual(again.calls, []);
  t.mock.timers.reset();
  const other = await browser(t, { saved, cookie: "a=1; hg_was=1", on: { [ID]: () => ({ body: { code: "one-time" } }) } });
  other.s.startSession(guest);
  await other.pass();
  assert.deepEqual(other.state(), ["member", "partner"]);
});

test("這一刻問不到會員中心：照訪客畫，下次打開再問；不是寰宇的網域不問", async (t) => {
  const b = await browser(t, { on: { [ID]: () => ({ status: 503 }) } });
  b.s.startSession(guest);
  await b.pass();
  assert.deepEqual([b.state(), b.saved.has("hg:old-login-checked")], [["guest", null], false]);
  t.mock.timers.reset();
  const dev = await browser(t, { host: "localhost" });
  dev.s.startSession(guest);
  await dev.pass();
  assert.deepEqual(dev.calls, []);
});

test("舊網站的登入：會員中心忙的時候先當成還不知道是誰（不叫他登入），過一會兒自己換好", async (t) => {
  let busy = true;
  const b = await browser(t, { saved: { [REFRESH]: "old.token" }, on: { "/session/upgrade": () => (busy ? { status: 502 } : { status: 401, body: { error: { code: "signed_out", message: "請先登入" } } }) } });
  b.s.startSession(guest);
  assert.deepEqual(b.state(), ["unknown", null]);
  await b.pass();
  assert.deepEqual([b.state(), b.calls], [["unknown", null], ["/session/upgrade"]]);
  await b.pass(16_000);
  assert.deepEqual([b.state(), b.calls.length], [["unknown", null], 2]);
  // 真的登出過的：不再拿它去換；最後再問一次會員中心認不認得這個瀏覽器
  busy = false;
  await b.pass(31_000);
  assert.deepEqual([b.state(), b.calls.slice(2)], [["guest", null], ["/session/upgrade", ID]]);
  assert.equal(b.saved.get(REFRESH), "old.token", "舊的照樣留著");
});

test("會員中心很久都沒回答：四分鐘後先放出登入（不會卡住），背後照樣每分鐘再換，換到就自己變回會員", async (t) => {
  let busy = true;
  const b = await browser(t, { saved: { [REFRESH]: "old.token" }, on: { "/session/upgrade": (_, me) => (busy ? { status: 503 } : ((me.id = "partner"), {})), [ID]: () => ({ status: 503 }) } });
  b.s.startSession(guest);
  await b.pass(220_000);
  assert.deepEqual(b.state(), ["unknown", null]);
  await b.pass(120_000);
  assert.deepEqual(b.state(), ["guest", null]);
  busy = false;
  await b.pass(61_000);
  assert.deepEqual(b.state(), ["member", "partner"]);
  const n = b.calls.length;
  await b.pass(180_000);
  assert.equal(b.calls.length, n, "換好就停");
});

test("localStorage 被清掉、只剩備份：照樣換得到；會員中心一直沒回答時，一分鐘只換一次", async (t) => {
  const b = await browser(t, { keep: "old.token" });
  b.s.startSession(guest);
  await b.pass(2000);
  assert.deepEqual([b.state(), b.calls], [["member", "partner"], ["/session/upgrade"]]);
  t.mock.timers.reset();
  const slow = await browser(t, { keep: "old.token", on: { "/session/upgrade": () => ({ status: 503 }), [ID]: () => ({ status: 503 }) } });
  slow.s.startSession(guest);
  await slow.pass(600_000);
  slow.calls.length = 0;
  await slow.pass(300_000);
  assert.equal(slow.calls.filter((x) => x === "/session/upgrade").length, 5);
});

test("「登入後…」的字：還不知道是誰的時候寫正在認你是誰；真的是訪客才叫他登入", async () => {
  const { sessionStore } = await import("../src/session/session.ts");
  const { loginSay, whyShut } = await import("../src/session/say.ts");
  const login = { why: "login", text: "請先登入" };
  sessionStore.set({ state: "unknown", viewer: null, viewAs: null });
  assert.deepEqual([loginSay("登入後就能複製"), whyShut(login), whyShut({ why: "rank", text: "白金以上可以看" })], ["正在認你是誰", "正在認你是誰", "白金以上可以看"]);
  sessionStore.set({ state: "guest", viewer: null, viewAs: null });
  assert.deepEqual([loginSay("登入後就能複製"), whyShut(login)], ["登入後就能複製", "請先登入"]);
});

test("還在等會員中心的時候，某一支網址回「要登入」：照樣是還不知道是誰，過一會兒自己換好", async (t) => {
  let busy = true;
  const b = await browser(t, { saved: { [REFRESH]: "old.token" }, on: { "/notices/log": () => ({ status: 401, body: { error: { code: "login_required", message: "請先登入" } } }), "/session/upgrade": (_, me) => (busy ? { status: 503 } : ((me.id = "partner"), {})) } });
  b.s.startSession(guest);
  await b.pass(6000);
  const { api } = await import("../src/data/client.ts");
  await assert.rejects(api("GET", "/notices/log"), { status: 401, message: "正在認你是誰，等一下再試" });
  await b.pass();
  assert.deepEqual(b.state(), ["unknown", null]);
  busy = false;
  await b.pass(11_000);
  assert.deepEqual([b.state(), b.calls], [["member", "partner"], ["/session/upgrade", "/notices/log", "/session/upgrade"]]);
  await assert.rejects(api("GET", "/notices/log"), { message: "請先登入" });
});

test("按了登出就是登出：下次打開不會拿舊的登入、也不會去問會員中心又登入回來", async (t) => {
  const b = await browser(t, { who: "partner", saved: { [REFRESH]: "old.token" } });
  b.s.startSession({ viewer: { id: "partner", unsure: false } } as never);
  await b.s.signOut();
  await b.pass();
  const saved = Object.fromEntries(b.saved);
  t.mock.timers.reset();
  const next = await browser(t, { saved });
  next.s.startSession(guest);
  await next.pass();
  assert.deepEqual([next.state(), next.calls], [["guest", null], []]);
});
