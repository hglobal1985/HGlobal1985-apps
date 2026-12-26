/**
 * 把「舊會員中心」真的跑起來（原始碼是旁邊的 hglobal1985/id，只讀不改）：讓它自己簽發登入、寫進它自己的資料庫，
 * 再用搬資料的程式換成新的。「已登入的人不可以被登出」「繳作業、點餐一行都不改」都靠它驗，不可以照印象寫。
 * 沒有舊原始碼的電腦（例如別人下載這個公開程式庫）上，這些測試會跳過並說明原因。
 */
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { build } from "esbuild";
import { fakeCtx, type FakeD1, fakeR2, openD1 } from "../../../packages/devkit/src/index.ts";
import type { ExecutionContext } from "../../../packages/shared/src/cloud.ts";
import { codeOf, type FakePerson, fakeProviders, newApplePem, newSigningKey } from "../dev/providers.ts";
import { hashSecret, sha256Hex } from "../src/lib/crypto.ts";
import { ISSUER } from "./helpers.ts";
import { Browser, type World, world } from "./world.ts";

const OLD_ID = process.env.OLD_ID_DIR ?? "/home/user/id";
const OLD_SITE = new URL("../../launch/", import.meta.url).pathname;
/** 要跳過的原因；false＝這台電腦有舊原始碼，可以測。 */
export const NO_OLD: string | false = existsSync(`${OLD_ID}/src/app.ts`) && existsSync(`${OLD_SITE}migrations`) ? false : "這台電腦沒有舊會員中心的原始碼";

type OldApp = { fetch(req: Request, env: unknown, ctx: ExecutionContext): Promise<Response> };
type OldCode = { createApp(deps: { fetch: typeof fetch; now: () => Date }): OldApp };
let packed: Promise<string> | null = null;
let copies = 0;
/** 舊程式的 import 沒有寫副檔名，Node 不能直接跑：先打包成一個檔。每個世界用一份全新的，記憶體裡記著的東西才不會互相影響。 */
async function loadOld(): Promise<OldCode> {
  packed ??= pack("app.ts");
  return (await import(`data:text/javascript;base64,${Buffer.from(`${await packed}\n// ${(copies += 1)}`).toString("base64")}`)) as OldCode;
}
const pack = (...files: string[]): Promise<string> =>
  build({ stdin: { contents: files.map((f) => `export * from "./src/${f}";`).join("\n"), resolveDir: OLD_ID }, bundle: true, format: "esm", platform: "neutral", mainFields: ["module", "main"], conditions: ["import"], write: false, logLevel: "error" }).then((r) => r.outputFiles[0]!.text);
/** 只拿舊程式裡的某幾支函式來對答案（例如通知的內容和簽章）。 */
export const oldParts = async <T>(...files: string[]): Promise<T> => (await import(`data:text/javascript;base64,${Buffer.from(await pack(...files)).toString("base64")}`)) as T;

type Dbs = { makeNew(dir: string): Record<string, { close(): void }>; openOld(dir: string): object };
type Frame = { makeMove(o: { old: object; out: object; now: string }): { run(domains: object[]): Promise<{ problems: { text: string }[] }> } };

/** 三款 App 在正式站登記的樣子。 */
const READ_WRITE = ["profile.read", "profile.basic.write", "profile.avatar.write", "profile.contact.write", "profile.birthday.write", "profile.visibility.write", "profile.spouse.write", "amway.read", "amway.write"];
const PURPOSES = ["payment_notice", "course_notice", "account_security"];
export const DATA_FIELDS = ["avatar", "member_number", "public_code", "display_name", "legal_name", "motto", "bio", "occupation", "job_title", "organization", "interests", "university", "university_dept", "grad_school", "grad_dept", "phd_school", "phd_dept",
  "locale", "contact_email", "phone", "country", "region", "city", "birthday", "rank", "education_system", "education_center", "referrer", "upline_crown_ambassador", "upline_diamond", "upline_platinum", "after_meeting_group", "join_date"];
export const SITE = { learn: "https://learn.hglobal1985.com", homework: "https://homework.hglobal1985.com", "hglobal-join": "https://join.hglobal1985.com" } as const;
export type AppName = keyof typeof SITE;
const define = (id: AppName, name: string, bundle: string, scopes: string[], purposes: string[], fields: string[], scheme: string) => ({
  app_id: id, name, ios_bundle_id: bundle, android_package: bundle, status: "active", scopes, scopes_restricted: true, contact_purposes: purposes, member_data_fields: fields, min_version: "0.0.0", config: {},
  auth: { google_audiences: [] }, web_origins: [SITE[id]], return_urls: [`${scheme}://auth/google`],
});
const APPS = [
  define("learn", "寰宇行動大學", "com.hglobal1985.learn", READ_WRITE, PURPOSES, [...DATA_FIELDS, "hglobal", "identity"], "learn"),
  define("homework", "繳作業", "com.hglobal1985.homework", READ_WRITE, PURPOSES, DATA_FIELDS, "homework"),
  define("hglobal-join", "報名表單", "com.hglobal1985.hglobaljoin", ["amway.read"], [], [], "hglobaljoin"),
];
/** 繳作業的伺服器鑰匙（測試用的假字，正式的只有杜杜龍有）。 */
export const HOMEWORK_KEY = `hgs_${"h".repeat(43)}`;

export type OldWorld = Awaited<ReturnType<typeof oldWorld>>;
export async function oldWorld() {
  const dir = mkdtempSync(join(tmpdir(), "hg-old-"));
  const db = openD1({ file: join(dir, "old-id.sqlite"), folders: [`${OLD_ID}/migrations`] });
  const site = openD1({ file: join(dir, "old-learn.sqlite"), folders: [`${OLD_SITE}migrations`], foreignKeys: false });
  openD1({ file: join(dir, "old-chat.sqlite"), folders: [`${OLD_SITE}migrations-chat`], foreignKeys: false });
  const t = "2026-11-12T10:00:00.000+08:00";
  for (const a of APPS) db.raw.prepare("INSERT INTO registered_apps (app_id, definition, created_at, updated_at) VALUES (?, ?, ?, ?) ON CONFLICT (app_id) DO UPDATE SET definition = excluded.definition").run(a.app_id, JSON.stringify(a), t, t);
  db.raw.prepare("INSERT INTO app_service_credentials (app_id, secret_hash, created_at) VALUES ('homework', ?, ?)").run(await hashSecret(HOMEWORK_KEY), t);
  db.raw.prepare("INSERT INTO app_webhooks (app_id, url, secret_version, enabled, created_at, updated_at) VALUES ('homework', 'https://homework.hglobal1985.com/api/webhooks/central', 1, 1, ?, ?)").run(t, t);

  let at = Date.parse("2026-12-20T04:00:00.000Z");
  const clock = { get now() { return new Date(at); }, tick: (seconds: number) => void (at += seconds * 1000) };
  const signing = await newSigningKey("sign-2026");
  const outside = await fakeProviders({ google: "google-client", line: "line-channel", apple: "apple-service", now: () => clock.now });
  const env = {
    DB: db, ISSUER, ENVIRONMENT: "production", OIDC_SIGNING_JWK: signing, WEBHOOK_SIGNING_KEY: "webhook-key", FILES: fakeR2(), GOOGLE_CLIENT_ID: "google-client", GOOGLE_CLIENT_SECRET: "x",
    LINE_CHANNEL_ID: "line-channel", LINE_CHANNEL_SECRET: "x", APPLE_SERVICES_ID: "apple-service", APPLE_TEAM_ID: "TEAM", APPLE_KEY_ID: "KID", APPLE_PRIVATE_KEY: await newApplePem(),
  };
  const exec = fakeCtx();
  const app = (await loadOld()).createApp({ fetch: outside.fetch, now: () => clock.now });
  const open = async (path: string, init: RequestInit = {}): Promise<Response> => {
    const res = await app.fetch(new Request(path.startsWith("https://") ? path : `${ISSUER}${path}`, { redirect: "manual", ...init }), env, exec);
    await exec.drain();
    return res;
  };
  /** 停掉舊的、把資料搬過去、打開新的：同一把簽憑證的鑰匙、同一個時間接著走。 */
  const move = async (): Promise<World> => {
    // 搬資料的程式沒有型別檔，用變數載入（型別檢查就不會去找）
    const tool = (path: string): Promise<Record<string, never>> => import(new URL(`../../../tools/move/${path}`, import.meta.url).href);
    const [{ makeNew, openOld }, { makeMove }, { default: id }] = (await Promise.all([tool("lib/dbs.mjs"), tool("lib/frame.mjs"), tool("domains/id.mjs")])) as unknown as [Dbs, Frame, { default: object }];
    const out = makeNew(join(dir, "new"));
    const report = await makeMove({ old: openOld(dir), out, now: clock.now.toISOString() }).run([id]);
    assert.deepEqual(report.problems, [], "搬完核對要全部對得上");
    for (const d of Object.values(out)) d.close();
    const file = (name: string): FakeD1 => openD1({ file: join(dir, "new", `${name}.sqlite`) });
    return world(undefined, false, { roster: file("hg-roster"), vault: file("hg-vault"), signing, at: clock.now.toISOString() });
  };
  return { db, site, env, clock, outside, open, move, phone: (app: AppName, jar?: Map<string, string>) => new Phone(open, app, jar), end: () => rmSync(dir, { recursive: true, force: true }) };
}

export type Tokens = { access_token: string; refresh_token: string; user?: { member_id: string; is_new: boolean }; member_id?: string };
/**
 * 一支手機瀏覽器裡、還沒更新的 App 網頁（行動大學舊版、繳作業、點餐都是這樣登入的）。
 * 接舊的、接新的都是同一份程式：App 一行都沒改，所以測試也不可以改。
 */
export class Phone {
  browser: Browser;
  app: AppName;
  tokens: Tokens | null = null;
  constructor(open: (path: string, init?: RequestInit) => Promise<Response>, app: AppName, jar?: Map<string, string>) {
    this.browser = new Browser(open);
    if (jar) this.browser.jar = jar;
    this.app = app;
  }
  /** 同一個瀏覽器、同一份登入，換成連到另一個會員中心（搬完家以後）。 */
  on(open: (path: string, init?: RequestInit) => Promise<Response>): Phone {
    const p = new Phone(open, this.app, this.browser.jar);
    p.tokens = this.tokens;
    return p;
  }
  /** 網頁程式呼叫 /v1：帶來源；帶不帶 Cookie 由瀏覽器決定（同一家網域才會帶）。 */
  ask(method: string, path: string, body?: unknown, token?: string | null): Promise<Response> {
    const bearer = token === undefined ? this.tokens?.access_token : token;
    return this.browser.go(path, { method, headers: { origin: SITE[this.app], ...(body === undefined ? {} : { "content-type": "application/json" }), ...(bearer ? { authorization: `Bearer ${bearer}` } : {}) }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
  }
  async ok<T = Record<string, unknown>>(method: string, path: string, body?: unknown, token?: string | null): Promise<T> {
    const res = await this.ask(method, path, body, token);
    const text = await res.text();
    assert.ok(res.ok, `${method} ${path} → ${res.status} ${text}`);
    return (text ? JSON.parse(text) : {}) as T;
  }
  /** 按「用 Google／LINE／Apple 登入」，一路到換好登入憑證。 */
  async signIn(provider: "google" | "line" | "apple", who: Omit<FakePerson, "nonce">, label?: string): Promise<Tokens> {
    const { nonce } = await this.ok<{ nonce: string }>("POST", "/v1/auth/nonce", { app_id: this.app }, null);
    const go = await this.browser.go(`/auth/${provider}/start?${new URLSearchParams({ app_id: this.app, nonce: await sha256Hex(nonce), return: `${SITE[this.app]}/login`, state: "s1" })}`);
    const to = new URL(go.headers.get("location") ?? "https://nowhere");
    const back = await this.browser.go(`/login/${provider}/callback?${new URLSearchParams({ state: to.searchParams.get("state") ?? "", code: codeOf({ ...who, nonce: to.searchParams.get("nonce") ?? "" }) })}`);
    const href = /id="back"[^>]*href="([^"]+)"/.exec(await back.text())?.[1]?.replaceAll("&amp;", "&") ?? "";
    const got = new URLSearchParams(href.slice(href.indexOf("#") + 1));
    assert.ok(got.get("id_token"), `登入沒有拿到憑證：${href.slice(0, 120)}`);
    return (this.tokens = await this.ok<Tokens>("POST", `/v1/auth/${provider}`, { app_id: this.app, id_token: got.get("id_token"), nonce, ...(label ? { device_label: label } : {}) }, null));
  }
  async refresh(): Promise<Tokens> {
    return (this.tokens = await this.ok<Tokens>("POST", "/v1/auth/refresh", { refresh_token: this.tokens!.refresh_token }, null));
  }
}
