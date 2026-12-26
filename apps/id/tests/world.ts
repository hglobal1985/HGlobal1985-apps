/** 登入測試用的小世界：兩個假資料庫、假的 LINE／Google／Apple、會記 Cookie 的瀏覽器、可以快轉的時鐘。 */
import assert from "node:assert/strict";
import { fakeCtx, type FakeD1, fakeR2 } from "../../../packages/devkit/src/index.ts";
import type { NewSession } from "../../../packages/member-kit/src/types.ts";
import { APPS, seedLogins, type SeedPerson } from "../dev/seed.ts";
import { codeOf, type FakePerson, fakeProviders, newApplePem, newSigningKey } from "../dev/providers.ts";
import { publicFetch } from "../src/app.ts";
import { makeLogin } from "../src/auth/logins.ts";
import { forgetKeys } from "../src/auth/providers.ts";
import { type Ctx, type Env, makeCtx } from "../src/env.ts";
import { internalFetch } from "../src/internal.ts";
import { hashSecret, randomToken } from "../src/lib/crypto.ts";
import { batch } from "../src/lib/db.ts";
import { ISSUER, rosterDb, vaultDb } from "./helpers.ts";

export type World = Awaited<ReturnType<typeof world>>;
export const CALLBACK = APPS[0]!.callback!;

const signing = await newSigningKey("test-1");
const pem = await newApplePem();

/** 已經有資料的世界（從舊會員中心搬過來的，見 old.ts）：兩個資料庫、同一把簽憑證的鑰匙、從什麼時候開始。 */
export type Given = { roster: FakeD1; vault: FakeD1; signing: string; at: string };
/** live＝用真的時間走（和別的程式接在一起測的時候，兩邊的時間要一樣）。 */
export async function world(people?: SeedPerson[], live = false, given?: Given) {
  forgetKeys();
  const [roster, vault] = given ? [given.roster, given.vault] : [rosterDb(people), vaultDb()];
  let at = Date.parse(given?.at ?? "2026-12-25T04:00:00.000Z");
  const clock = { get now() { return new Date(live ? Date.now() : at); }, tick: (seconds: number) => void (at += seconds * 1000) };
  const outside = await fakeProviders({ google: "google-client", line: "line-channel", apple: "apple-service", now: () => clock.now });
  const env: Env = {
    ROSTER: roster, VAULT: vault, ISSUER, ENVIRONMENT: "local", OIDC_SIGNING_JWK: given?.signing ?? signing, WEBHOOK_SIGNING_KEY: "webhook-key", FILES: fakeR2(),
    GOOGLE_CLIENT_ID: "google-client", GOOGLE_CLIENT_SECRET: "x", LINE_CHANNEL_ID: "line-channel", LINE_CHANNEL_SECRET: "x", APPLE_SERVICES_ID: "apple-service", APPLE_TEAM_ID: "TEAM", APPLE_KEY_ID: "KID", APPLE_PRIVATE_KEY: pem,
  };
  const exec = fakeCtx();
  const deps = { now: () => clock.now, fetch: outside.fetch };
  /** 打公開網址（id.hglobal1985.com）。 */
  const open = async (path: string, init: RequestInit = {}): Promise<Response> => {
    const res = await publicFetch(new Request(path.startsWith("https://") ? path : `${ISSUER}${path}`, { redirect: "manual", ...init }), env, exec, deps);
    await exec.drain();
    return res;
  };
  /** App 從內部連線叫。 */
  const call = async <T = Record<string, unknown>>(path: string, body: unknown = {}, token?: string, app = "learn"): Promise<{ status: number; data: T }> => {
    const res = await internalFetch(new Request(`https://id/${path}`, { method: "POST", headers: { "x-hg-app": app, "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify(body) }), env, exec, deps);
    await exec.drain();
    return { status: res.status, data: (await res.json()) as T };
  };
  return { env, roster, vault, clock, outside, exec, deps, open, call, ctx: (): Ctx => makeCtx(env, exec, deps), logins: (list: Parameters<typeof seedLogins>[1]) => seedLogins(vault.raw, list), browser: () => new Browser(open) };
}

/** 會記 Cookie 的瀏覽器。 */
export class Browser {
  jar = new Map<string, string>();
  ua = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Safari/604.1";
  private open: (path: string, init?: RequestInit) => Promise<Response>;
  constructor(open: (path: string, init?: RequestInit) => Promise<Response>) {
    this.open = open;
  }
  async go(path: string, init: RequestInit = {}): Promise<Response> {
    const headers = new Headers(init.headers);
    if (this.jar.size) headers.set("cookie", [...this.jar].map(([k, v]) => `${k}=${v}`).join("; "));
    headers.set("user-agent", this.ua);
    const res = await this.open(path, { ...init, headers });
    for (const x of res.headers.getSetCookie()) {
      const [pair, ...rest] = x.split("; ");
      const [k, v] = [pair!.slice(0, pair!.indexOf("=")), pair!.slice(pair!.indexOf("=") + 1)];
      if (rest.includes("Max-Age=0")) this.jar.delete(k);
      else this.jar.set(k, v);
    }
    return res;
  }
  /** 按一顆按鈕（表單送出）。 */
  post(path: string, form: Record<string, string>): Promise<Response> {
    return this.go(path, { method: "POST", headers: { origin: ISSUER, "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams(form).toString() });
  }
  /** 從 App 出發去登入：回會員中心給對方的 state 和 nonce。 */
  async start(provider: string, q: Record<string, string> = {}): Promise<{ state: string; nonce: string; res: Response }> {
    const res = await this.go(`/go/${provider}?${new URLSearchParams({ app: "learn", state: "app-state-1", back: "/me", ...q })}`);
    const to = new URL(res.headers.get("location") ?? "https://nowhere");
    return { state: to.searchParams.get("state") ?? "", nonce: to.searchParams.get("nonce") ?? "", res };
  }
  /** 在 LINE／Google／Apple 那邊登入好，回到會員中心。 */
  back(provider: string, t: { state: string; nonce: string }, who: Omit<FakePerson, "nonce">): Promise<Response> {
    return this.go(`/login/${provider}/callback?${new URLSearchParams({ state: t.state, code: codeOf({ ...who, nonce: t.nonce }) })}`);
  }
  /** 整段登入，回轉回 App 的網址。 */
  async signIn(provider: string, who: Omit<FakePerson, "nonce">, q: Record<string, string> = {}): Promise<URL> {
    return locationOf(await this.back(provider, await this.start(provider, q), who));
  }
}
export const locationOf = (res: Response): URL => new URL(res.headers.get("location") ?? "about:blank", ISSUER);
export const rowsOf = <T>(db: FakeD1, sql: string, ...args: (string | number | null)[]): T[] => db.raw.prepare(sql).all(...args).map((r) => ({ ...(r as object) })) as T[];

export const LINE = { sub: "line-partner", name: "林示範", picture: "https://profile.line-scdn.net/x" };
/** 林示範（partner）用 LINE 登入過。 */
export const partner = (w: World) => w.logins([{ member: "partner", provider: "line" }]);
/** 登入到 App 換好登入串為止。 */
export async function appLogin(w: World, b: Browser, provider = "line", who: Parameters<Browser["signIn"]>[1] = LINE): Promise<NewSession> {
  const to = await b.signIn(provider, who);
  const r = await w.call<NewSession>("session/redeem", { code: to.searchParams.get("code"), state: "app-state-1", device: "測試機", platform: "web" });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  return r.data;
}
/** 放一筆舊接法的登入（和搬家帶來的一樣）。 */
export async function oldLogin(w: World, id: string, kind: string, member: string, more: { app?: string; shared?: string } = {}): Promise<string> {
  const secret = randomToken();
  const at = "2026-10-01T00:00:00.000Z";
  w.vault.raw.prepare("INSERT INTO logins (id, member_id, kind, app, hash, shared, device, how, auth_at, created_at, seen_at) VALUES (?, ?, ?, ?, ?, ?, '舊手機', 'google', ?, ?, ?)").run(id, member, kind, more.app ?? null, await hashSecret(secret), more.shared ?? null, at, at, at);
  return `${id}.${secret}`;
}
export const U = (n: number) => `0195f000-0000-7000-8000-00000000000${n}`;
/** 直接以某個人登入（不走 LINE）。ok＝一定要成功；no＝一定要被擋、而且是這個代號。 */
export async function as(w: World, member: string, app = "learn") {
  const { token, stmt } = await makeLogin(w.ctx(), { member, kind: "new", app, device: "測試機", platform: "web", how: "line" });
  await batch(w.vault, [stmt]);
  const ask = <T = Record<string, unknown>>(path: string, body: unknown = {}) => w.call<T>(path, body, token, app);
  return {
    token,
    ask,
    ok: async <T = Record<string, unknown>>(path: string, body: unknown = {}): Promise<T> => {
      const r = await ask<T>(path, body);
      assert.equal(r.status, 200, `${path} ${JSON.stringify(r.data)}`);
      return r.data;
    },
    no: async (path: string, body: unknown, code: string): Promise<{ code: string; message: string; details?: Record<string, unknown> }> => {
      const { error } = (await ask<{ error?: { code: string; message: string; details?: Record<string, unknown> } }>(path, body)).data;
      assert.equal(error?.code, code, `${path} ${JSON.stringify(error ?? "沒有擋下")}`);
      return error!;
    },
  };
}
/** 這個人收到的通知（照順序）：[種類, 標題]。 */
export const noticesOf = (w: World, member: string): string[][] => rowsOf<{ type: string; payload_json: string }>(w.roster, "SELECT type, payload_json FROM notices WHERE member_id = ? ORDER BY seq", member).map((x) => [x.type, (JSON.parse(x.payload_json) as { title: string }).title]);
/** 幾十筆的小表整張讀進記憶體沒關係；其他的一定要用得到索引（一個字的是 json_each 的別名，不是表）。 */
const SMALL = new Set(["units", "unit_names", "ranks", "badge_sets", "badges", "apps", "fields", "settings", "social_platforms", "features", "feature_apps", "oauth_clients", "service_keys", "terms", "backups", "restores"]);
export const bigScans = (...dbs: FakeD1[]): string[] => dbs.flatMap((db) => [...db.scans]).filter(([, t]) => t.some((x) => !SMALL.has(x) && x.length > 1)).map(([sql, t]) => `掃了整張 ${t.join("、")}：${sql.slice(0, 220)}`);
