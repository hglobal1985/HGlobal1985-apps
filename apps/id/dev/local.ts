/**
 * 本機的會員中心：真的程式、假的資料庫（示範會員）、假的 LINE／Google／Apple 登入頁。
 * 行動大學的本機伺服器也可以直接拿來用：把 roster、id 兩條內部連線接上，整條登入都是真的程式在跑。
 */
import { existsSync, mkdirSync } from "node:fs";
import { bindTo, fakeCtx, fakeR2, openD1 } from "../../../packages/devkit/src/index.ts";
import type { ServiceBinding } from "../../../packages/shared/src/cloud.ts";
import { publicFetch } from "../src/app.ts";
import { makePass } from "../src/auth/session.ts";
import { type Env, makeCtx } from "../src/env.ts";
import { internalFetch } from "../src/internal.ts";
import { runJobs } from "../src/jobs/index.ts";
import { SITES } from "../../../packages/shared/src/sites.ts";
import { forgetSkin } from "../src/lib/dress.ts";
import { esc, page, redirect } from "../src/lib/page.ts";
import { rosterFetch } from "../src/roster/handler.ts";
import { medalPng } from "./medal.ts";
import { codeOf, fakeProviders, newApplePem, newSigningKey } from "./providers.ts";
import { APPS, PEOPLE, type SeedPerson, renameUnits, seedAmway, seedExtras, seedLogins, seedRoster, seedWork } from "./seed.ts";

export type LocalOptions = {
  port: number;
  /** 行動大學的本機網址（登入完轉回這裡）。 */
  learn?: string;
  /** 資料存在哪個資料夾；不寫＝只放記憶體，重開就還原。 */
  folder?: string;
  /** 直接用搬資料工具做好的兩個資料庫（還沒有就用示範會員，只放記憶體）。 */
  moved?: { roster: string; vault: string; files?: string };
  /** 示範的系統、中心換成這些編號（行動大學的示範資料用 u1、u2…）。 */
  units?: Record<string, string>;
  /** 後台「人」每一頁都放一兩件要處理的事（看畫面用）。 */
  busy?: boolean;
  /** 多放幾位示範會員。 */
  more?: SeedPerson[];
  /** 本機沒有的頭像、獎章圖去這裡拿（公開的圖）。 */
  images?: string;
};
export type LocalId = {
  env: Env; url: string; public: (req: Request) => Promise<Response>; id: ServiceBinding; roster: ServiceBinding;
  /** 用的是示範會員（false＝搬來的資料）。 */
  demo: boolean;
  /** 給某個人一張通行證，換成登入就等於他登入好了（跳過 LINE／Google 那一段）。 */
  pass: (member: string) => Promise<string>;
  /** 每分鐘的排程做一次。 */
  minute: () => Promise<void>;
};

const folder = (name: string) => new URL(`../${name}`, import.meta.url);
const AUTH: Record<string, string> = { "https://access.line.me": "line", "https://accounts.google.com": "google", "https://appleid.apple.com": "apple" };

export async function localId(o: LocalOptions): Promise<LocalId> {
  const url = `http://localhost:${o.port}`;
  if (o.folder) mkdirSync(o.folder, { recursive: true });
  const moved = o.moved && existsSync(o.moved.roster) && existsSync(o.moved.vault) ? o.moved : null;
  const file = (name: "roster" | "vault") => moved?.[name] ?? (o.folder ? `${o.folder}/${name}.sqlite` : undefined);
  const files = fakeR2({ folder: moved?.files ?? (o.folder ? `${o.folder}/files` : undefined) });
  const roster = openD1({ folders: [folder("migrations-roster")], file: file("roster") });
  const vault = openD1({ folders: [folder("migrations-vault")], file: file("vault") });
  if (!roster.raw.prepare("SELECT 1 FROM persons LIMIT 1").get()) {
    const people = [...PEOPLE, ...(o.more ?? [])];
    seedRoster(roster.raw, people);
    seedExtras(roster.raw);
    const inks = { Platinum: [150, 160, 175], Emerald: [40, 150, 95], Diamond: [70, 130, 200] } as const;
    for (const b of roster.raw.prepare("SELECT rank, image_key, width, height FROM badges").all() as { rank: keyof typeof inks; image_key: string; width: number; height: number }[])
      await files.put(b.image_key, medalPng(b.width, b.height, inks[b.rank]), { httpMetadata: { contentType: "image/png" } });
    renameUnits(roster.raw, o.units ?? {});
    seedLogins(vault.raw, people.filter((p) => p.registered !== false).flatMap((p) => [{ member: p.id, provider: "line" as const }, { member: p.id, provider: "google" as const, email: `${p.id}@example.com` }]));
    if (o.busy) seedWork(roster.raw, vault.raw), seedAmway(roster.raw);
  }
  const learn = o.learn ?? "http://localhost:8800";
  roster.raw.prepare("UPDATE apps SET url = ?, callback = ?, origins_json = ? WHERE id = 'learn'").run(learn, `${learn}/api/v3/session/callback`, JSON.stringify([learn]));
  const outside = await fakeProviders({ google: "google-client", line: "line-channel", apple: "apple-service", now: () => new Date() });
  const env: Env = {
    ROSTER: roster, VAULT: vault, FILES: files, ISSUER: url, ENVIRONMENT: "local", OIDC_SIGNING_JWK: await newSigningKey("local-1"), WEBHOOK_SIGNING_KEY: "local-webhook-key",
    GOOGLE_CLIENT_ID: "google-client", GOOGLE_CLIENT_SECRET: "x", LINE_CHANNEL_ID: "line-channel", LINE_CHANNEL_SECRET: "x", APPLE_SERVICES_ID: "apple-service", APPLE_TEAM_ID: "TEAM", APPLE_KEY_ID: "KID", APPLE_PRIVATE_KEY: await newApplePem(),
  };
  // 「現在是哪一款佈景」問本機的行動大學，每一頁都重問（正式站記五分鐘）：在本機的後台改了檔期，登入頁馬上看得到。
  const ask = (async (url: string, init?: RequestInit) => (String(url).startsWith(`${SITES.learn}/api/v3/skins/`) ? fetch(String(url).replace(SITES.learn, learn), init) : outside.fetch(url as never, init as never))) as typeof outside.fetch;
  const deps = { now: () => new Date(), fetch: ask };
  return {
    env, url, demo: !moved,
    pass: async (member) => (await makePass(makeCtx(env, fakeCtx(), deps), { member_id: member }, "learn", "install")).pass,
    minute: () => runJobs(env, fakeCtx(), deps),
    async public(req) {
      const at = new URL(req.url);
      if (at.pathname.startsWith("/__fake/")) return fakeSignIn(req, at);
      forgetSkin();
      const res = await publicFetch(req, env, fakeCtx(), deps);
      if (o.images && res.status === 404 && /^\/(avatar|badges)\//.test(at.pathname)) return redirect(o.images + at.pathname + at.search);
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
