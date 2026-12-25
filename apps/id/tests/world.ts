/** 登入測試用的小世界：兩個假資料庫、假的 LINE／Google／Apple、會記 Cookie 的瀏覽器、可以快轉的時鐘。 */
import { fakeCtx, type FakeD1 } from "../../../packages/devkit/src/index.ts";
import { APPS, seedLogins, type SeedPerson } from "../dev/seed.ts";
import { codeOf, type FakePerson, fakeProviders, newApplePem, newSigningKey } from "../dev/providers.ts";
import { publicFetch } from "../src/app.ts";
import { forgetKeys } from "../src/auth/providers.ts";
import { type Ctx, type Env, makeCtx } from "../src/env.ts";
import { internalFetch } from "../src/internal.ts";
import { ISSUER, rosterDb, vaultDb } from "./helpers.ts";

export type World = Awaited<ReturnType<typeof world>>;
export const CALLBACK = APPS[0]!.callback!;

const signing = await newSigningKey("test-1");
const pem = await newApplePem();

export async function world(people?: SeedPerson[]) {
  forgetKeys();
  const [roster, vault] = [rosterDb(people), vaultDb()];
  const clock = { now: new Date("2026-12-25T04:00:00.000Z"), tick(seconds: number) { clock.now = new Date(clock.now.getTime() + seconds * 1000); } };
  const outside = await fakeProviders({ google: "google-client", line: "line-channel", apple: "apple-service", now: () => clock.now });
  const env: Env = {
    ROSTER: roster, VAULT: vault, ISSUER, ENVIRONMENT: "local", OIDC_SIGNING_JWK: signing, WEBHOOK_SIGNING_KEY: "webhook-key",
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
