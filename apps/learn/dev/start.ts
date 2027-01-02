/** 本機的整套網站：真的伺服器程式＋假的雲端。給 dev/serve.mjs 和要開瀏覽器的測試用。 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { type FakeD1, assetResponse, bindTo, fakeCtx, fakeDo, fakeKV, fakeQueue, fakeR2, openD1, serve } from "../../../packages/devkit/src/index.ts";
import { type Card, idClient, type NewSession, rosterClient } from "../../../packages/member-kit/src/index.ts";
import { saveSession } from "../../../packages/member-kit/src/session.ts";
import { localId } from "../../id/dev/local.ts";
import { SYSTEM, U1, U2, U3 } from "../../id/dev/seed.ts";
import { ChatInbox, ChatRoom } from "../src/domains/chat/rooms.ts";
import { domains } from "../src/domains/index.ts";
import { App } from "../src/kernel/app.ts";
import type { Env } from "../src/kernel/env.ts";
import type { JobMsg } from "../src/kernel/jobs.ts";
import { Memory } from "../src/kernel/memory.ts";
import { loginCookies, logoutCookies } from "../src/kernel/session.ts";
import { lookNow } from "../src/shell/fest.ts";
import { page } from "../src/shell/index.ts";
import { demoChat } from "./demo-chat.ts";
import { seedMe } from "./demo-me.ts";
import { seedAsk } from "./demo-ask.ts";
import { seedCenter } from "./demo-center.ts";
import { seedPair } from "./demo-pair.ts";
import { seedCovers } from "./demo-covers.ts";
import { seedDepot } from "./demo-depot.ts";
import { demoGuard, seedOps, seedWords } from "./demo-ops.ts";
import { seedStats } from "./demo-stats.ts";
import { seedOrders } from "./demo-orders.ts";
import { demoTodos } from "./demo-todos.ts";
import { seedWhere } from "./demo-where.ts";
import { demoMedia } from "./demo-media.ts";
import { seedPreviews } from "./demo-previews.ts";
import { demoAi, seedSpeech } from "./demo-speech.ts";
import { seedTrims } from "./demo-trims.ts";
import { LEAVERS, seedLeave } from "./demo-leave.ts";
import { seedTalk } from "./demo-talk.ts";
import { fakeOutside } from "./outside.ts";
import { AT, seedDemo } from "./seed.ts";

const ROOT = fileURLToPath(new URL("../", import.meta.url));
const LIVE = "https://learn.hglobal1985.com";

export type DevOptions = {
  port: number;
  /** 搬資料工具做出來的資料夾（hg-learn.sqlite…）；不給＝示範資料，只放在記憶體裡。 */
  data?: string;
  /** 本機沒有的公開圖片去正式站拿（只讀、存在 data/live）。 */
  live?: boolean;
  /** 每分鐘跑一次排程。 */
  cron?: boolean;
  closed?: boolean;
  /** 打包好的前台（預設 apps/learn/dist）。 */
  dist?: string;
};
/** /dev/login?as=… 可以用的代號。 */
export const WHO: Record<string, string> = { super: "超級管理員", secretary: "總部秘書", president: "會長", reviewer: "審核員", sound: "音控", founder: "寰宇系統創辦人", partner: "事業經營者", newbie: "剛加入的夥伴", consumer: "會員消費者", outsider: "無安麗會員", waiting: "填好了、還沒按通過的夥伴", fresh: "第一次來、還沒填資料的人", guest: "還沒登入的人（登出）" };

export async function startDev(o: DevOptions) {
  const file = (n: string) => (o.data ? join(o.data, n) : undefined);
  const open = (name: string, folder: string): FakeD1 => openD1({ file: file(name), folders: [join(ROOT, folder)] });
  const db = open("hg-learn.sqlite", "migrations");
  if (!(db.raw.prepare("SELECT 1 FROM courses LIMIT 1").get() as object | undefined)) await seedDemo(db);

  // 會員中心：真的程式（登入、名冊、審核、夫妻、通行證都是真的在跑），開在埠號加一千的地方；LINE、Google、Apple 的登入頁是假的。
  // 資料夾裡有搬好的名冊就用它，沒有就用示範會員（只放記憶體，重開就還原）。
  const central = await localId({
    busy: true, more: LEAVERS,
    port: o.port + 1000, learn: `http://localhost:${o.port}`, units: { [SYSTEM]: "sys1", [U1]: "u1", [U2]: "u2", [U3]: "u3" },
    ...(o.data ? { moved: { roster: file("hg-roster.sqlite")!, vault: file("hg-vault.sqlite")!, files: file("r2-id")! }, ...(o.live ? { images: LIVE.replace("learn.", "id.") } : {}) } : {}),
  });
  const roster = rosterClient(central.roster, { app: "learn" });
  const id = idClient(central.id, { app: "learn" });

  const exec = fakeCtx();
  // 推播、寄信、LINE 都是假的；寄了什麼到 /dev/out 看。
  const out = await fakeOutside();
  const keys = demoMedia(out);
  const env = {
    DB: db, WATCH: open("hg-learn-watch.sqlite", "migrations-watch"), EVENTS: open("hg-learn-events.sqlite", "migrations-events"), CHAT: open("hg-chat.sqlite", "migrations-chat"),
    MEDIA: fakeR2({ folder: file("r2") }), SHARED: fakeKV(), MEMORY: new Memory(),
    CHAT_ROOM: fakeDo(ChatRoom, { folder: file("chat-rooms") }), CHAT_INBOX: fakeDo(ChatInbox, { folder: file("chat-inbox") }),
    ...out.env, ...keys, NAS_URL: process.env.NAS_URL, NAS_SECRET: process.env.NAS_SECRET, DEV: "1", ...(process.env.AS_PREVIEW ? { PREVIEW: "1" } : {}), GIT_SHA: "dev", ID_URL: central.url, ...(o.data ? {} : { GUARD_ADMIN: demoGuard(), AI: demoAi }), ...(o.closed ? { CLOSED: "1" } : {}),
  } as unknown as Env;
  // 名冊客戶端跟正式站一樣，一個請求開一份：一直用同一份，改了名字、換了大頭照會看不到。
  const app = new App({ domains: o.data ? domains : [...domains, demoTodos], deps: () => ({ roster: rosterClient(central.roster, { app: "learn" }), id }), page, look: lookNow });
  // 有開本機的轉檔服務（apps/convert/server.py）就用真的：CONVERT_URL=http://127.0.0.1:8858
  const convert = process.env.CONVERT_URL;
  if (convert) env.CONVERT = { fetch: (url: string, init?: RequestInit) => fetch(String(url).replace("https://convert", convert), { ...init, duplex: "half" } as RequestInit) } as never;
  if (!o.data && !(await env.DB.prepare("SELECT 1 FROM series WHERE id = 's-none'").first())) await seedWhere(env.DB);
  if (!o.data) await seedOps(env, app.crons);
  if (!o.data) await seedWords(env);
  if (!o.data) await seedSpeech(env), await seedTrims(env), await seedPreviews(env), await seedAsk(env), await seedCovers(env), await seedCenter(env), await seedPair(env);
  const work = async (body: JobMsg) => app.queue({ messages: [{ id: "", body, attempts: 1, timestamp: new Date(), ack() {}, retry() {} }] } as never, env, exec);
  env.JOBS = fakeQueue<JobMsg>(work);
  env.PUSH_JOBS = fakeQueue<JobMsg>(work);
  if (!o.data) await demoChat(env, { roster, id }, exec);
  if (!o.data) await seedLeave(env, { roster, id }, exec, await central.pass("super"));
  if (!o.data) await seedStats(env, exec, { roster, id });
  if (!o.data) await seedMe(env);
  if (!o.data) await seedTalk(env), await seedDepot(env), await seedOrders(env);
  const dist = o.dist ?? join(ROOT, "dist");
  env.ASSETS = bindTo((r) => assetResponse(dist, new URL(r.url).pathname) ?? new Response("沒有這個檔案", { status: 404 }));

  /** 代號 → 會員編號：用搬來的資料時，找第一個符合的人。 */
  const find = async (as: string): Promise<string | null> => {
    if (central.demo) return as;
    const role = { super: "super_admin", secretary: "secretary", president: "president", reviewer: "reviewer", sound: "sound" }[as];
    if (role) return (await roster.roles({ role: role as never }))[0]?.member ?? null;
    const pick = async (ok: (c: Card) => boolean, kinds?: Card["kind"][]) => {
      for (let after: string | null = null; ; ) {
        const p = await roster.filter({ ...(kinds ? { kinds } : {}), ...(after ? { after } : {}), limit: 100 });
        const hit = p.cards.find(ok);
        if (hit || !p.next) return hit?.id ?? null;
        after = p.next;
      }
    };
    if (as === "founder") return pick((c) => c.founder);
    if (as === "partner" || as === "consumer" || as === "outsider") return pick((c) => !c.roles.length && !c.founder, [as]);
    if (as === "newbie") return pick((c) => !c.roles.length && c.rankLevel < 100, ["partner"]);
    return as;
  };
  const login = async (as: string): Promise<{ cookies: string[]; token: string | null }> => {
    if (as === "guest") return { cookies: logoutCookies(env), token: null };
    const who = await find(as);
    if (!who || !(await roster.viewer(who))) return { cookies: [], token: null };
    const n = await id.call<NewSession>("session/redeem", { pass: await central.pass(who), device: "本機", platform: "web" });
    await saveSession({ db, roster, id, now: new Date().toISOString(), after: () => undefined }, n.token, n.sid, n.answer, "本機", "web");
    return { cookies: loginCookies(env, n.token), token: n.token };
  };

  const devPage = (note = "") =>
    new Response(
      `<!doctype html><html lang="zh-Hant"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>本機換身分</title><body style="font:16px/1.8 sans-serif;padding:20px;background:#F8F6EF;color:#1D2A22"><h1 style="font-size:20px">本機換身分</h1><p>${note}</p>${Object.entries(WHO).map(([k, n]) => `<p><a href="/dev/login?as=${k}">${n}（${k}）</a></p>`).join("")}<p>資料：${o.data ? "搬來的（打過碼）" : "示範"}；會員：${central.demo ? "示範的假人" : "搬來的"}；會員中心：<a href="${central.url}/login">${central.url}</a></p>`,
      { headers: { "content-type": "text/html; charset=utf-8" } },
    );

  /** 假的外面世界收到了什麼：寄出的信（點開看長相）、送出的手機通知。 */
  const outPage = (mail: string | null) => {
    const safe = (t: string) => t.replace(/[&<]/g, (x) => (x === "&" ? "&amp;" : "&lt;"));
    const html = mail === null ? `<!doctype html><meta charset="utf-8"><title>送出去的東西</title><body style="font:16px/1.8 sans-serif;padding:20px"><h1 style="font-size:20px">寄出的信</h1>${out.mails.map((m, i) => `<p><a href="/dev/out?mail=${i}">${safe(m.subject)}</a>（${safe(m.to)}）</p>`).join("")}<h1 style="font-size:20px">送出的手機通知</h1>${out.pushes.map((p) => `<p>${safe(p.title)}：${safe(p.body)}　${safe(p.link)}</p>`).join("")}` : (out.mails[Number(mail)]?.html ?? "沒有這封信");
    return new Response(html, { headers: { "content-type": "text/html; charset=utf-8" } });
  };

  /** 本機沒有的公開圖片：去正式站拿一份存起來。只拿公開的圖，不拿檔案。 */
  const fromLive = async (u: URL): Promise<Response | null> => {
    const k = u.searchParams.get("k");
    if (!o.live || !o.data || u.pathname !== "/api/v2/media/pub" || !k || (await env.MEDIA.head(k))) return null;
    const f = join(o.data, "live", encodeURIComponent(u.pathname + u.search).slice(0, 200));
    if (!existsSync(f)) {
      const r = await fetch(LIVE + u.pathname + u.search).catch(() => null);
      if (!r?.ok) return null;
      mkdirSync(join(o.data, "live"), { recursive: true });
      writeFileSync(f, new Uint8Array(await r.arrayBuffer()));
      writeFileSync(`${f}.type`, r.headers.get("content-type") ?? "image/webp");
    }
    return new Response(readFileSync(f), { headers: { "content-type": readFileSync(`${f}.type`, "utf8"), "cache-control": "public, max-age=31536000" } });
  };

  /** 正式站的圖片都是 https；本機的會員中心是 http，安全設定要多放行它，頭像和獎章才看得到。 */
  const local = (r: Response): Response => {
    const rule = r.headers.get("content-security-policy");
    if (!rule) return r;
    const headers = new Headers(r.headers);
    headers.set("content-security-policy", rule.replace("img-src ", `img-src ${central.url} `));
    return new Response(r.body, { status: r.status, headers });
  };
  const s = await serve({
    port: o.port,
    assets: { dir: dist, match: (p) => /\.[a-z0-9]{2,12}$/i.test(p) && !p.startsWith("/api/") && !/^\/(index\.html|shell\.json|manifest\.webmanifest)$/.test(p) },
    fetch: async (req) => {
      const u = new URL(req.url);
      if (u.pathname === "/dev") return devPage();
      if (u.pathname === "/dev/out") return outPage(u.searchParams.get("mail"));
      if (u.pathname === "/dev/login") {
        const as = u.searchParams.get("as") ?? "guest";
        const r = await login(as);
        if (!r.cookies.length) return devPage(`找不到「${as.replace(/[<&]/g, "")}」`);
        const h = new Headers({ location: /^\/(?!\/)/.test(u.searchParams.get("back") ?? "") ? u.searchParams.get("back")! : "/" });
        for (const c of r.cookies) h.append("set-cookie", c);
        return new Response(null, { status: 302, headers: h });
      }
      return (req.method === "GET" && (await fromLive(u))) || local(await app.fetch(req, env, exec));
    },
  });
  const center = await serve({ port: o.port + 1000, fetch: central.public });
  const minute = () => Promise.all([app.scheduled(env, exec), central.minute()]);
  const timer = o.cron ? setInterval(() => void minute().catch((e) => console.error("排程失敗：", e)), 60_000) : null;
  return {
    url: s.url, app, env, exec, login, roster, out,
    close: () => {
      if (timer) clearInterval(timer);
      center.close();
      s.close();
    },
  };
}
export { AT };
