/**
 * 本機的會員中心：真的程式、假的資料庫（示範會員）、假的 LINE／Google／Apple 登入頁。
 * 行動大學的本機伺服器也可以直接拿來用：把 roster、id 兩條內部連線接上，整條登入都是真的程式在跑。
 */
import { mkdirSync } from "node:fs";
import { bindTo, fakeCtx, fakeR2, openD1 } from "../../../packages/devkit/src/index.ts";
import type { ServiceBinding } from "../../../packages/shared/src/cloud.ts";
import { publicFetch } from "../src/app.ts";
import type { Env } from "../src/env.ts";
import { internalFetch } from "../src/internal.ts";
import { esc, page, redirect } from "../src/lib/page.ts";
import { rosterFetch } from "../src/roster/handler.ts";
import { codeOf, fakeProviders, newApplePem, newSigningKey } from "./providers.ts";
import { APPS, PEOPLE, seedLogins, seedRoster } from "./seed.ts";

export type LocalOptions = {
  port: number;
  /** 行動大學的本機網址（登入完轉回這裡）。 */
  learn?: string;
  /** 資料存在哪個資料夾；不寫＝只放記憶體，重開就還原。 */
  folder?: string;
};
export type LocalId = { env: Env; url: string; public: (req: Request) => Promise<Response>; id: ServiceBinding; roster: ServiceBinding };

const folder = (name: string) => new URL(`../${name}`, import.meta.url);
const AUTH: Record<string, string> = { "https://access.line.me": "line", "https://accounts.google.com": "google", "https://appleid.apple.com": "apple" };

export async function localId(o: LocalOptions): Promise<LocalId> {
  const url = `http://localhost:${o.port}`;
  if (o.folder) mkdirSync(o.folder, { recursive: true });
  const file = (name: string) => (o.folder ? `${o.folder}/${name}.sqlite` : undefined);
  const roster = openD1({ folders: [folder("migrations-roster")], file: file("roster") });
  const vault = openD1({ folders: [folder("migrations-vault")], file: file("vault") });
  if (!roster.raw.prepare("SELECT 1 FROM persons LIMIT 1").get()) {
    seedRoster(roster.raw);
    seedLogins(vault.raw, PEOPLE.filter((p) => p.registered !== false).flatMap((p) => [{ member: p.id, provider: "line" as const }, { member: p.id, provider: "google" as const, email: `${p.id}@example.com` }]));
  }
  const learn = o.learn ?? "http://localhost:8800";
  roster.raw.prepare("UPDATE apps SET url = ?, callback = ?, origins_json = ? WHERE id = 'learn'").run(learn, `${learn}/api/v3/session/callback`, JSON.stringify([learn]));
  const outside = await fakeProviders({ google: "google-client", line: "line-channel", apple: "apple-service", now: () => new Date() });
  const env: Env = {
    ROSTER: roster, VAULT: vault, FILES: fakeR2({ folder: o.folder ? `${o.folder}/files` : undefined }), ISSUER: url, ENVIRONMENT: "local", OIDC_SIGNING_JWK: await newSigningKey("local-1"), WEBHOOK_SIGNING_KEY: "local-webhook-key",
    GOOGLE_CLIENT_ID: "google-client", GOOGLE_CLIENT_SECRET: "x", LINE_CHANNEL_ID: "line-channel", LINE_CHANNEL_SECRET: "x", APPLE_SERVICES_ID: "apple-service", APPLE_TEAM_ID: "TEAM", APPLE_KEY_ID: "KID", APPLE_PRIVATE_KEY: await newApplePem(),
  };
  const deps = { now: () => new Date(), fetch: outside.fetch };
  return {
    env, url,
    async public(req) {
      const at = new URL(req.url);
      if (at.pathname.startsWith("/__fake/")) return fakeSignIn(req, at);
      const res = await publicFetch(req, env, fakeCtx(), deps);
      // 要送去 LINE／Google／Apple 的，改送到本機的假登入頁
      const to = res.headers.get("location");
      const provider = to?.startsWith("https://") ? AUTH[new URL(to).origin] : undefined;
      return provider ? redirect(`/__fake/${provider}${new URL(to!).search}`, res.headers.getSetCookie()) : res;
    },
    id: bindTo((req) => internalFetch(req, env, fakeCtx(), deps)),
    roster: bindTo((req) => rosterFetch(req, { DB: roster, ISSUER: url })),
  };
}

/** 假的登入頁：挑一個示範會員，或打一個新名字當第一次來的人。 */
async function fakeSignIn(req: Request, at: URL): Promise<Response> {
  const provider = at.pathname.slice("/__fake/".length);
  const q = at.searchParams;
  const [state, nonce, back] = [q.get("state") ?? "", q.get("nonce") ?? "", q.get("redirect_uri") ?? "/"];
  const go = (sub: string, name: string, email?: string) => `${back}?${new URLSearchParams({ state, code: codeOf({ sub, name, email, nonce }) })}`;
  const typed = q.get("name");
  if (typed) return redirect(go(`${provider}-new-${encodeURIComponent(typed)}`, typed, `${encodeURIComponent(typed)}@example.com`));
  const list = PEOPLE.filter((p) => p.registered !== false).map((p) => `<a class="btn plain" href="${esc(go(`${provider}-${p.id}`, p.name, `${p.id}@example.com`))}">${esc(p.name)}</a>`).join("");
  const keep = [...q].map(([k, v]) => `<input type="hidden" name="${esc(k)}" value="${esc(v)}">`).join("");
  return page({ title: "假的登入頁", body: `<h1>假的 ${esc(provider)} 登入頁（本機）</h1><p>挑一位示範會員：</p>${list}<form method="get" action="${esc(at.pathname)}">${keep}<label>第一次來的人，打一個名字<input name="name" required></label><button class="btn">用這個名字登入</button></form><a class="link" href="${esc(`${back}?${new URLSearchParams({ state, error: "access_denied" })}`)}">取消</a>` });
}
export { APPS };
