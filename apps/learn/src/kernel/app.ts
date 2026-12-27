/**
 * 整支伺服器的大門：認網址、認人、擋權限、接錯誤。
 * Cloudflare 的東西由 src/index.ts 接進來；測試和本機直接用這裡的 App。
 */
import type { At, Boot, ExecutionContext, QueueBatch } from "../shared.ts";
import { BROKEN_MSG, SETTINGS, type SettingKey, UPGRADING_MSG, canPage, firstData, isSuper, runsOf } from "../shared.ts";
import type { Deps } from "./base.ts";
import { type Crons, knowCrons, runCron, tick } from "./cron.ts";
import { Ctx } from "./ctx.ts";
import { type Domain, knowDomains } from "./domain.ts";
import type { Env } from "./env.ts";
import { holdIt } from "./hold.ts";
import { HttpError, busy, centralError, errorResponse, fail, json, notFound, passing } from "./http.ts";
import { type JobMsg, type Jobs, knowLanes, runJob, send, wakeLate } from "./jobs.ts";
import { logError, saveError } from "./log.ts";
import { previewNow, previewOf, said, switching } from "./preview.ts";
import { type Need, type Route, Router, get, post } from "./router.ts";
import { knowSelf } from "./self.ts";
import { loadSession } from "./session.ts";
import { knowSources } from "./sources.ts";
import { knowTables, type Tables } from "./tables.ts";
import { type Undos, runUndo } from "./undo.ts";

export type AppOptions = {
  domains: readonly Domain[];
  deps: (env: Env) => Deps;
  /** 不是 /api 的網址：畫面、分享預覽、轉址（src/shell）。 */
  page: (c: Ctx, app: App) => Promise<Response>;
  /** 現在的佈景記號（src/shell/fest.ts）；不知道回空白，不會丟錯誤。 */
  look?: (c: Ctx) => Promise<string>;
};
export type FetchOptions = { /** 自己的其他程式從內部連線叫的。 */ internal?: boolean };

export class App {
  readonly v3 = new Router();
  readonly v2 = new Router();
  /** 不在 /api 底下的特別網址（domain.ts 的 site）。 */
  readonly site = new Router();
  readonly domains: readonly Domain[];
  readonly jobs: Jobs = {};
  readonly crons: Crons = [];
  readonly undos: Undos = {};
  readonly tables: Tables = {};
  private readonly o: AppOptions;

  constructor(o: AppOptions) {
    this.o = o;
    this.domains = o.domains;
    const once = <T,>(into: Record<string, T>, from: Record<string, T> | undefined, what: string, who: string) => {
      for (const [k, v] of Object.entries(from ?? {})) {
        if (k in into) throw new Error(`${what}「${k}」登記了兩次（${who}）`);
        into[k] = v;
      }
    };
    this.v3.add(this.own(), "kernel");
    this.v2.add([get("/version", "open", (c) => this.version(c)), post("/client-errors", "open", clientError)], "kernel");
    for (const d of o.domains) {
      this.v3.add(d.routes ?? [], d.name);
      this.v2.add(d.compat ?? [], d.name);
      this.site.add(d.site ?? [], d.name);
      once(this.jobs, d.jobs, "工作", d.name);
      once(this.undos, d.undos, "復原", d.name);
      once(this.tables, d.tables, "資料表", d.name);
      for (const c of d.crons ?? []) {
        if (this.crons.some((x) => x.name === c.name)) throw new Error(`排程「${c.name}」登記了兩次（${d.name}）`);
        this.crons.push(c);
      }
    }
    knowLanes(this.jobs);
    knowCrons(this.crons);
    knowSources(o.domains);
    knowTables(o.domains);
    knowDomains(o.domains);
    knowSelf(this);
  }
  /** 地基自己的幾支網址。 */
  private own(): Route[] {
    return [
      get("/version", "open", (c) => this.version(c)),
      get("/boot", "guest", (c) => this.boot(c, c.q("path") ?? "/", c.q("search") ?? "")),
      post("/undo/:id", "member", (c) => runUndo(c, c.params.id!, this.undos)),
      post("/client-errors", "open", clientError),
    ];
  }
  private async version(c: Ctx) {
    const closed = c.env.CLOSED === "1";
    return { sha: c.env.GIT_SHA ?? null, look: closed ? "" : ((await this.o.look?.(c)) ?? ""), preview: c.env.PREVIEW === "1", closed };
  }

  async fetch(req: Request, env: Env, exec: ExecutionContext, o: FetchOptions = {}): Promise<Response> {
    const from = Date.now();
    const c = new Ctx(req, env, exec, this.o.deps(env));
    c.app = this;
    const path = c.url.pathname;
    let res: Response;
    try {
      const api = /^\/api\/v([23])(\/.*)?$/.exec(path);
      if (api) res = await this.api(c, api[1] === "3", api[2] ?? "/", !!o.internal);
      else if (path.startsWith("/api/")) res = json({ error: { code: "not_found", message: "找不到這個網址" } }, 404);
      else res = await this.o.page(c, this);
    } catch (e) {
      const known = e instanceof HttpError ? e : centralError(e);
      if (known) res = errorResponse(known);
      else {
        c.after(logError(c, `${req.method} ${path.replace(/[\w-]{12,}/g, "…")}`, e, { who: c.real?.id ?? "", version: env.GIT_SHA ?? "" }), "記錄錯誤");
        // 資料庫那一刻斷線、太忙：等一下就好；其他的是程式寫錯，老實說。
        res = passing(e) ? errorResponse(new HttpError(503, "busy", UPGRADING_MSG)) : json({ error: { code: "error", message: BROKEN_MSG } }, 500);
      }
    }
    return finish(c, res, from);
  }
  private async api(c: Ctx, now: boolean, path: string, internal: boolean): Promise<Response> {
    const router = now ? this.v3 : this.v2;
    const hit = router.find(c.req.method, path);
    if (c.env.CLOSED === "1" && hit?.route.path !== "/version") return hit?.route.hold ? holdIt(c) : fail(503, "closed", UPGRADING_MSG);
    if (!hit) {
      // 舊版畫面還開著：讓它顯示「網站正在升級中」，重新整理就是新版。
      if (!now) return fail(503, "old_app", UPGRADING_MSG);
      return router.has(path) ? fail(405, "bad_method", "這個網址不能這樣用") : fail(404, "not_found", "找不到這個網址");
    }
    c.params = hit.params;
    if (await switching(c)) return fail(503, "preview_switching", UPGRADING_MSG);
    if (hit.route.need === "internal") {
      if (!internal) return notFound("這個網址");
    } else if (hit.route.need !== "open") {
      c.ahead("catalog", "faces"); // 剛開的機器：認人的同時就去拿目錄和人物照
      await loadSession(c);
      await allow(c, hit.route.need, !!hit.route.calm);
    }
    const out = await hit.route.run(c);
    return out instanceof Response ? out : json(out);
  }

  /**
   * 前台打開 path 這一頁要的第一批資料：是誰、公開的設定、這一頁要打的幾支網址的內容。
   * 某一支失敗就不給，前台會自己再問一次；不會因為一支壞掉整頁打不開。known＝已經問過的（畫頁面時先問了網址是什麼）。
   */
  async boot(c: Ctx, path: string, search = "", known: Record<string, unknown> = {}): Promise<Boot> {
    const data: Record<string, unknown> = {};
    const take = (list: readonly string[]): Promise<unknown> =>
      Promise.all(
        list.filter((p) => !(p in data)).map(async (p) => {
          const v = known[p] ?? (await this.inside(c, p).catch(() => undefined));
          if (v === undefined) return;
          data[p] = v;
          // 短網址：知道是哪一門課、哪個中心以後，把那一頁的內容也一起拿。
          if (p.startsWith("/at?")) await take((v as At).first);
        }),
      );
    const [front, festivals, look] = await Promise.all([this.front(c), c.settings("festivals"), this.o.look?.(c), take(firstData(path, search))]);
    const preview = previewOf(c);
    const pre = !preview && isSuper(c.viewer) && !c.viewer?.viewAs ? await previewNow(c.env) : null;
    return { sha: c.env.GIT_SHA ?? "", at: c.ms, viewer: c.viewer, unknown: c.unknown, front, data, festivals: runsOf(festivals.list, c.ms), ...(look ? { look } : {}), ...(preview ? { preview } : {}), ...(pre ? { fresh: { id: pre.id, note: said(pre.note) } } : {}) };
  }
  private async front(c: Ctx): Promise<Boot["front"]> {
    const keys = (Object.keys(SETTINGS) as SettingKey[]).filter((k) => (SETTINGS[k] as { front?: boolean }).front);
    return Object.fromEntries(await Promise.all(keys.map(async (k) => [k, await c.settings(k)] as const))) as Boot["front"];
  }
  /** 伺服器自己問自己一支 GET（不另外連線、沿用同一個人的登入）；沒有權限、找不到會丟錯誤。 */
  async inside(c: Ctx, path: string): Promise<unknown> {
    const url = new URL(path, "https://inside");
    const hit = this.v3.find("GET", url.pathname);
    if (!hit) throw new Error(`沒有這支網址：${path}`);
    const sub = c.child(url, hit.params);
    if (hit.route.need !== "open") await allow(sub, hit.route.need, true);
    const out = await hit.route.run(sub);
    if (out instanceof Response) throw new Error(`這支網址不是 JSON：${path}`);
    return out;
  }

  /** 每分鐘：該做的排程、佇列漏掉的工作。 */
  async scheduled(env: Env, exec: ExecutionContext): Promise<void> {
    if (env.CLOSED === "1") return;
    const deps = this.o.deps(env);
    const late = await wakeLate(env);
    for (const x of late) {
      if (x.lane === "heavy" ? env.JOBS : env.PUSH_JOBS) await send(env, x.lane, { job: x.key });
      else await runJob(env, exec, deps, x.key, this.jobs);
    }
    await tick(env, exec, deps, this.crons);
  }
  /** 佇列：訊息只負責叫醒，要做的事都記在資料庫，所以一收到就當成收下了。 */
  async queue(batch: Pick<QueueBatch<JobMsg>, "messages">, env: Env, exec: ExecutionContext): Promise<void> {
    const deps = this.o.deps(env);
    for (const m of batch.messages) {
      if (env.CLOSED === "1") {
        m.retry({ delaySeconds: 600 });
        continue;
      }
      m.ack();
      const b = (m.body ?? {}) as JobMsg;
      const cron = b.cron && this.crons.find((x) => x.name === b.cron);
      if (cron) await runCron(env, exec, deps, cron);
      else if (b.job) await runJob(env, exec, deps, b.job, this.jobs);
    }
  }
}

/** 權限（docs/new/02-伺服器.md「誰可以用」）。會員中心沒有回答＝「暫時不知道」，請前台等一下再送，不可以說成沒有權限。 */
async function allow(c: Ctx, need: Need, calm: boolean): Promise<void> {
  if (need === "guest") {
    if (c.unknown && c.writes && !calm) return busy();
    return c.writes ? notTooFast(c, calm) : undefined;
  }
  if (!c.viewer) return c.unknown ? busy() : fail(401, "login_required", "請先登入");
  const admin = need === "editor" || need === "super" || need.startsWith("page:");
  if (c.viewer.unsure && (admin || c.writes) && !calm) return busy();
  if (c.writes) await notTooFast(c, calm);
  if (need === "member") return;
  if (c.viewer.needsSetup) return fail(403, "needs_setup", "請先填好基本資料");
  if (need === "ready") return;
  const ok = need === "super" ? isSuper(c.viewer) : need === "editor" ? (await c.reach()).any : canPage(c.viewer, need.slice(5));
  if (!ok) fail(403, "forbidden", "你沒有使用這個功能的權限");
}

/**
 * 一分鐘最多送幾次。登入的人照會員算；畫面在背景自己送的（看了什麼、看幾秒）另外算，不會害他真的按的不能用。
 * 沒登入的照網路位址算，上限放寬很多：活動會場、電信業者常常是很多人共用同一個。
 */
async function notTooFast(c: Ctx, calm: boolean): Promise<void> {
  const [by, who] = c.viewer ? [c.env.RL_WRITE, c.viewer.id] : [c.env.RL_GUEST, c.ip];
  if (by && !(await by.limit({ key: calm ? `${who}~` : who })).success) return fail(429, "too_fast", "動作太快了，請過一分鐘再試");
}

/** 前台畫面出錯時自己送來的，和伺服器的錯誤記在同一張表。 */
async function clientError(c: Ctx): Promise<{ ok: true }> {
  const b = await c.body<Record<string, unknown>>();
  const text = (k: string, n: number) => (typeof b[k] === "string" ? (b[k] as string).slice(0, n) : "");
  const key = `err:${c.ip}`;
  const n = c.mem.note<number>(key) ?? 0;
  // 同一個來源一分鐘最多 10 則，避免一台手機洗滿紀錄。
  if (n < 10 && text("message", 1)) {
    c.mem.keep(key, n + 1, 60_000);
    c.after(saveError(c, { src: `畫面 ${text("page", 80).replace(/[\w-]{12,}/g, "…")}`, message: text("message", 400), sample: { kind: text("kind", 20), extra: text("extra", 300), stack: text("stack", 1200), ua: c.req.headers.get("user-agent")?.slice(0, 200) ?? "", version: c.env.GIT_SHA ?? "" } }), "記錄畫面錯誤");
  }
  return { ok: true };
}

/** 加上這次請求要帶的標頭（登入 Cookie…）。聊天室的長連線不能動。 */
function finish(c: Ctx, res: Response, from: number): Response {
  if (res.status === 101) return res;
  const put = (r: Response): Response => {
    r.headers.set("x-content-type-options", "nosniff");
    for (const [k, v] of c.out.entries()) if (k !== "set-cookie") r.headers.set(k, v);
    for (const v of c.out.getSetCookie()) r.headers.append("set-cookie", v);
    if (!r.headers.has("server-timing")) r.headers.set("server-timing", `all;dur=${Date.now() - from}`);
    return r;
  };
  try {
    // 直接改：重新包一層會弄丟「內容已經壓縮好」這類設定。
    return put(res);
  } catch {
    return put(new Response(res.body, res)); // 從別處原樣拿回來的回應，標頭是唯讀的
  }
}
