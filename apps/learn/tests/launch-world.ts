/**
 * 部署和上線那一天的假雲端（deploy.test.ts、launch*.test.ts 用）。搬家程式和部署程式都是真的，在一份暫存的小程式庫裡照跑；
 * 只有「叫 Cloudflare 做事、打開網站」那一層是假的：記住現在哪一版在跑、排程、路由、檔案桶、資料庫，照真的規矩回答。
 * 絕對連不到外面：fetch 全部轉到這裡，不認得的網址一律算錯；帳號編號和鑰匙都是假的，代理指到死的地方。
 */
import { execFileSync, spawn } from "node:child_process";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { basename, dirname, join } from "node:path";
import { DatabaseSync } from "node:sqlite";

const REPO = new URL("../../../", import.meta.url).pathname;
/** 設定檔（拿掉註解和結尾多的逗號）。 */
function jsonc(file: string): unknown {
  const text = readFileSync(file, "utf8").replace(/("(?:\\.|[^"\\])*")|\/\/[^\n]*/g, (_, x: string) => x ?? "");
  return JSON.parse(text.replace(/,(\s*[}\]])/g, "$1"));
}
export const LEARN = "https://learn.hglobal1985.com";
export const ID = "https://id.hglobal1985.com";
const OTHERS = ["https://homework.hglobal1985.com", "https://join.hglobal1985.com"];
/** 六個新資料庫：編號照設定檔寫的，建表檔的資料夾也是。 */
const NEW_DBS = ["learn", "id"].flatMap((app) => (jsonc(join(REPO, `apps/${app}/wrangler.jsonc`)) as Config).d1_databases!.filter((d) => d.migrations_dir).map((d) => ({ id: d.database_id, name: d.database_name, key: d.binding, folder: join(REPO, `apps/${app}`, d.migrations_dir) })));
/** 演練那一套：網址、資料庫前面多出來的字。 */
const [R, R_DB] = ["rehearsal-", "rehearsal-5-"];
const R_SITE = (app: string) => `https://${R}${app}.test.workers.dev`;

type Vars = Record<string, string>;
type Version = { id: string; vars: Vars; old: boolean; bindings: { name: string; type: string }[]; message: string };
type Deployment = { versions: { version_id: string; percentage: number }[]; annotations: Vars };
type Script = { versions: Version[]; deployments: Deployment[]; crons: { cron: string }[] };
type Route = { id: string; pattern: string; script: string };
type Ask = { url: URL; method: string; headers: Vars; body: Buffer };
type Say = { status?: number; headers?: Vars; body?: unknown };
type Said = { code?: number; out?: string; files?: Record<string, string> };
type Config = { name: string; d1_databases?: { binding: string; database_id: string; database_name: string; migrations_dir: string }[]; routes?: { pattern: string }[]; triggers?: { crons: string[] }; services?: { service: string; entrypoint?: string }[]; keep_vars?: boolean };

const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const secret = (name: string) => ({ name, type: "secret_text" });

export class Cloud {
  scripts = new Map<string, Script>();
  routes: Route[] = [];
  /** 檔案桶 → 檔名 → 內容。 */
  files = new Map<string, string>();
  kv = new Map<string, string>();
  dbs = new Map<string, { name: string; db: DatabaseSync; mark: number }>();
  /** 照順序記下發生過什麼（只記會改變東西的）。 */
  log: string[] = [];
  /** 測試沒料到的網址：一定要是空的。 */
  strange: string[] = [];
  /** 各支搬家工具要怎麼回答（預設都成功）。 */
  tool = new Map<string, (args: string[]) => Said>();
  /** 這一次回答以前先做一件事（回東西＝用它當回答）。 */
  before: ((a: Ask) => Say | void) | null = null;
  hooks: string[] = [];
  /** 換版以後要過幾次才會傳到每個機房。 */
  lag = 0;
  /** 傳新版時會少帶的那個機密；會被 Cloudflare 退回來的指令。 */
  drop = "";
  refuse = "";
  refuseFor = "";
  private wait = 0;
  private last: Version | null = null;
  private seq = 0;

  constructor(oldSha: string) {
    const old = (name: string, message: string, bindings: Version["bindings"], vars: Vars, crons: string[]) => {
      const v = { id: uuid(++this.seq), vars, old: true, bindings, message };
      this.scripts.set(name, { versions: [v], deployments: [{ versions: [{ version_id: v.id, percentage: 100 }], annotations: { "workers/message": message } }], crons: crons.map((cron) => ({ cron })) });
    };
    old("learn", "正式版 舊網站", [secret("LINE_SECRET"), secret("MUX_TOKEN"), { name: "MUX_SIGNING_KEY_ID", type: "plain_text" }, { name: "DB", type: "d1" }], { GIT_SHA: oldSha }, ["*/10 * * * *", "* * * * *"]);
    old("hglobal-id", "舊會員中心", [secret("LINE_CHANNEL_SECRET"), secret("OIDC_SIGNING_JWK")], {}, ["*/5 * * * *"]);
    old("learn-legal", "隱私權頁", [], {}, []);
    for (const d of NEW_DBS) this.dbs.set(d.id, { name: d.name, db: new DatabaseSync(":memory:"), mark: 1 });
  }
  /** 演練那一套剛建好的樣子：會員中心開著、行動大學是停機的那一版、資料庫是空的。回編號檔的內容。 */
  rehearse() {
    for (const [name, vars, message] of [["id", { CLOSED: "0" }, ""], ["learn", { CLOSED: "1" }, "停機：網站正在升級中"]] as [string, Vars, string][]) {
      const v = { id: uuid(++this.seq), vars, old: false, bindings: [], message };
      this.scripts.set(R + name, { versions: [v], deployments: [{ versions: [{ version_id: v.id, percentage: 100 }], annotations: { "workers/message": message } }], crons: [] });
    }
    const dbs = Object.fromEntries(NEW_DBS.map((d, i) => [d.key, { name: R_DB + d.name, id: uuid(900 + i).replace(/^0{8}/, "99999999") }]));
    for (const d of Object.values(dbs)) this.dbs.set(d.id, { name: d.name, db: new DatabaseSync(":memory:"), mark: 1 });
    return { bucket: "rehearsal-files", kv: "0123", dbs };
  }
  /** 上一次換的版已經傳到每個地方了。 */
  settled = () => this.wait === 0;
  /** 直接換到之前傳過的、停機或開放的那一版。 */
  point(name: string, to: "停機" | "開放") {
    const s = this.scripts.get(name)!;
    const v = s.versions.filter((x) => !x.old && (x.vars["CLOSED"] === "1") === (to === "停機")).at(-1)!;
    this.last = this.live(name);
    this.wait = this.lag;
    s.deployments.unshift({ versions: [{ version_id: v.id, percentage: 100 }], annotations: {} });
  }
  dbOf = (name: string) => [...this.dbs.values()].find((d) => d.name === name)!;
  /** 現在流量全部給它的那一版。 */
  live(name: string): Version {
    const s = this.scripts.get(name)!;
    const id = s.deployments[0]!.versions.find((v) => v.percentage === 100)!.version_id;
    return s.versions.find((v) => v.id === id)!;
  }
  /** 舊網站又更新了一次（別的對話部署的）。回新的那一版。 */
  updateOld(): string {
    const s = this.scripts.get("learn")!;
    const v = { ...s.versions[0]!, id: uuid(++this.seq) };
    s.versions.push(v);
    s.deployments.unshift({ versions: [{ version_id: v.id, percentage: 100 }], annotations: { "workers/message": "正式版" } });
    return v.id;
  }
  crons = (name: string) => this.scripts.get(name)!.crons.map((x) => x.cron);

  // ───── 網站 ─────
  private serving(name: string, a: Ask): Version {
    const s = this.scripts.get(name)!;
    const asked = /="([^"]+)"/.exec(a.headers["cloudflare-workers-version-overrides"] ?? "")?.[1];
    if (asked && s.deployments[0]!.versions.some((v) => v.version_id === asked)) return s.versions.find((v) => v.id === asked)!;
    if (this.wait > 0 && this.last && name === "learn") return this.wait--, this.last;
    return this.live(name);
  }
  private learn(a: Ask): Say {
    const { pathname: p } = a.url;
    if (this.routes.some((r) => r.script === "learn-edge" && p.startsWith(r.pattern.slice(LEARN.length - 8).replace(/\*$/, "")))) return { headers: { "content-type": p.endsWith(".js") ? "text/javascript" : "image/png" }, body: "1" };
    const set = a.url.origin === LEARN ? "" : R;
    const v = this.serving(`${set}learn`, a);
    if (v.old) {
      if (p === "/api/v2/version") return { body: { sha: v.vars["GIT_SHA"] } };
      if (a.method === "POST") this.hooks.push(`舊 ${p}`);
      return { headers: { "content-type": "text/html" }, body: "<html>舊網站</html>" };
    }
    const closed = v.vars["CLOSED"] === "1";
    if (p === "/api/v2/version") return { body: { sha: v.vars["GIT_SHA"], closed } };
    if (p === "/api/v2/line/webhook") {
      if (closed) this.files.set(`hg-learn-files/closed-hooks/${++this.seq}`, JSON.stringify({ path: p, headers: {}, body: a.body.toString() }));
      else this.hooks.push(`新 ${a.body.toString()}`);
      return { body: { ok: true } };
    }
    if (closed) return { status: 503, body: "網站正在升級中" };
    const js = `/_expo/static/js/web/entry-${"a".repeat(32)}.js`;
    if (p === "/api/v3/session/ways") return { body: { ways: ["line"] } };
    if (p === "/api/v3/reels/feed") return { body: { items: this.full(`${set && R_DB}hg-learn`) ? [1] : [] } };
    if (p === "/learning") return { status: 302, headers: { location: "/me?tab=badges" } };
    if (p === js || p === "/sw.js") return { headers: { "content-type": "text/javascript" }, body: "1" };
    if (p === "/icon-192.png") return { headers: { "content-type": "image/png" }, body: "1" };
    return { headers: { "content-type": "text/html", "x-hg-page": "1" }, body: `<script src="${js}"></script>` };
  }
  private id(a: Ask): Say {
    const { pathname: p } = a.url;
    const set = a.url.origin === ID ? "" : R_DB;
    const v = this.serving(set ? `${R}id` : "hglobal-id", a);
    if (v.old) return p === "/version" ? { status: 404 } : { status: p === "/login" ? 200 : 401, body: "LINE" };
    const closed = v.vars["CLOSED"] === "1";
    if (p === "/version") return { body: { sha: v.vars["SHA"], closed } };
    if (closed) return { status: 503, body: "網站正在升級中" };
    if (p === "/login") return { body: "LINE" };
    if (p.startsWith("/go/")) return { status: 302, headers: { location: p === "/go/line" ? "https://access.line.me/x" : "https://accounts.google.com/x" } };
    if (p === "/v1/auth/providers") return { body: { providers: [1] } };
    if (p === "/oauth/jwks") return { body: { keys: this.full(`${set}hg-vault`) ? [1] : [] } };
    if (p === "/.well-known/openid-configuration") return { body: { issuer: a.url.origin } };
    if (p === "/v1/health") return { body: { status: "ok" } };
    return { status: 401, body: "" };
  }
  /** 資料放上去了沒有。 */
  full = (name: string) => !!this.dbOf(name).db.prepare("SELECT 1 FROM sqlite_master WHERE name = 'moved'").get();

  // ───── Cloudflare 的 API ─────
  private api(a: Ask): Say {
    const path = a.url.pathname.replace("/client/v4", "").replace(/^\/accounts\/0{32}/, "");
    const ok = (result: unknown): Say => ({ body: { success: true, result } });
    const no = (status: number, message: string): Say => ({ status, body: { success: false, errors: [{ message }] } });
    const json = () => JSON.parse(a.body.toString()) as Record<string, unknown>;
    let m = /^\/workers\/scripts\/([\w-]+)\/(deployments|schedules|versions\/(.+))$/.exec(path);
    if (m) {
      const [, name, what, vid] = m as unknown as [string, string, string, string];
      const s = this.scripts.get(name);
      if (!s) return no(404, "沒有這支程式");
      if (what === "deployments" && a.method === "GET") return ok({ deployments: s.deployments });
      if (what === "deployments") {
        const d = json() as unknown as Deployment;
        if (d.versions.some((v) => !s.versions.some((x) => x.id === v.version_id))) return no(400, "沒有這一版");
        this.last = this.live(name);
        this.wait = this.lag;
        s.deployments.unshift(d);
        const v = this.live(name);
        this.log.push(`${name} → ${v.old ? "舊網站" : v.vars["CLOSED"] === "1" ? "停機" : "新網站"}${d.versions.length > 1 ? "（另一版 0%）" : ""}`);
        return ok({});
      }
      if (what === "schedules" && a.method === "GET") return ok({ schedules: s.crons });
      if (what === "schedules") return (s.crons = json() as unknown as { cron: string }[]), this.log.push(`${name} 排程 ${this.crons(name).join("、")}`), ok({});
      const v = s.versions.find((x) => x.id === vid);
      return v ? ok({ resources: { bindings: v.bindings } }) : no(404, "沒有這一版");
    }
    if (path === "/workers/subdomain") return ok({ subdomain: "test" });
    if (path === "/zones") return ok([{ id: "zone" }]);
    if (path === "/zones/zone/workers/routes") return ok(this.routes);
    m = /^\/zones\/zone\/workers\/routes\/(.+)$/.exec(path);
    if (m && a.method === "DELETE") return (this.routes = this.routes.filter((r) => r.id !== m![1])), ok({});
    m = /^\/storage\/kv\/namespaces\/\w+\/values\/(.+)$/.exec(path);
    if (m) {
      if (a.method === "PUT") return this.kv.set(m[1]!, a.body.toString()), ok({});
      return this.kv.has(m[1]!) ? { body: this.kv.get(m[1]!) } : no(404, "沒有這個鍵");
    }
    m = /^\/r2\/buckets\/([\w-]+)\/objects(?:\/(.+))?$/.exec(path);
    if (m) {
      const at = `${m[1]}/`;
      if (!m[2]) {
        const prefix = at + (a.url.searchParams.get("prefix") ?? "");
        return ok([...this.files].filter(([k]) => k.startsWith(prefix)).map(([k, v]) => ({ key: k.slice(at.length), size: v.length, last_modified: "2026-12-26T00:00:00Z" })));
      }
      const key = at + decodeURIComponent(m[2]);
      if (a.method === "PUT") return this.files.set(key, a.body.toString()), ok({});
      if (a.method === "DELETE") return this.files.delete(key), ok({});
      return this.files.has(key) ? { body: this.files.get(key) } : no(404, "沒有這個檔");
    }
    if (path === "/d1/database") return ok([...this.dbs].filter(([, d]) => d.name === a.url.searchParams.get("name")).map(([id, d]) => ({ uuid: id, name: d.name })));
    m = /^\/d1\/database\/([\w-]+)\/(raw|query|time_travel\/bookmark)$/.exec(path);
    if (m) {
      const d = this.dbs.get(m[1]!);
      if (!d) return no(404, "沒有這個資料庫");
      if (m[2] === "time_travel/bookmark") return ok({ bookmark: `mark-${d.mark}` });
      const { sql, params } = json() as { sql: string; params?: never[] };
      try {
        if (!params?.length && !/^\s*(SELECT|PRAGMA table)/i.test(sql)) return d.db.exec(sql), d.mark++, ok([]);
        return ok(sql.split(";\n").filter((x) => x.trim()).map((one) => {
          const st = d.db.prepare(one);
          const cols = st.columns().map((c) => c.name);
          if (!cols.length) return st.run(...(params ?? [])), d.mark++, { results: m![2] === "raw" ? { columns: [], rows: [] } : [] };
          if (m![2] === "query") return { results: st.all(...(params ?? [])) };
          st.setReturnArrays(true);
          return { results: { columns: cols, rows: st.all(...(params ?? [])) } };
        }));
      } catch (e) {
        return no(400, (e as Error).message);
      }
    }
    return this.unknown(a);
  }
  private unknown(a: Ask): Say {
    this.strange.push(`${a.method} ${a.url}`);
    return { status: 599, body: { success: false, errors: ["測試沒有準備這個網址"] } };
  }

  // ───── wrangler ─────
  private wrangler(args: string[]): Said {
    const after = (n: string) => args[args.indexOf(n) + 1]!;
    const c = jsonc(after("-c")) as Config;
    const vars = Object.fromEntries(args.flatMap((x, i) => (args[i - 1] === "--var" ? [[x.slice(0, x.indexOf(":")), x.slice(x.indexOf(":") + 1)]] : [])));
    const what = args.slice(0, args.indexOf("-c")).filter((x) => !x.startsWith("-")).join(" ");
    const s = this.scripts.get(c.name) ?? { versions: [], deployments: [], crons: [] };
    this.scripts.set(c.name, s);
    if (what === this.refuse && (!this.refuseFor || this.refuseFor === c.name)) return { code: 1, out: "Cloudflare 說不行" };
    if (what === "versions upload") {
      // 接到還沒有的入口：Cloudflare 會退回來（舊的會員中心沒有 Internal）
      const need = c.services?.find((x) => x.service === "hglobal-id" && x.entrypoint);
      if (need && this.live("hglobal-id").old) return { code: 1, out: "Could not resolve service binding 'ID'. Target Worker does not export 'Internal'" };
      const had = (s.versions.at(-1)?.bindings ?? []).filter((b) => b.name !== this.drop);
      const v = { id: uuid(100 + ++this.seq), vars, old: false, bindings: had, message: after("--message") };
      s.versions.push(v);
      this.log.push(`上傳 ${c.name}（${vars["CLOSED"] === "1" ? "停機" : "開放"}${args.includes("try") ? "，試傳" : ""}）`);
      return { out: `Worker Version ID: ${v.id}` };
    }
    if (what === "triggers deploy") return (s.crons = (c.triggers?.crons ?? []).map((cron) => ({ cron }))), this.log.push(`${c.name} 排程 ${this.crons(c.name).join("、")}`), {};
    if (what.startsWith("d1 migrations apply ")) return this.migrate(args[3]!), this.log.push(`改資料庫 ${args[3]}`), {};
    if (what === "deploy") {
      if (c.name === "learn-edge") this.routes = c.routes!.map((r, i) => ({ id: `r${i}`, pattern: r.pattern, script: c.name }));
      const v = { id: uuid(500 + ++this.seq), vars, old: false, bindings: [], message: "" };
      s.versions.push(v);
      s.deployments.unshift({ versions: [{ version_id: v.id, percentage: 100 }], annotations: {} });
      this.log.push(`部署 ${c.name}${c.name === "learn-edge" ? `（${this.routes.length} 條路由）` : ""}`);
      return {};
    }
    return { code: 1, out: `測試沒有準備 wrangler ${what}` };
  }

  // ───── 搬家的幾支工具 ─────
  private run(name: string, args: string[]): Said {
    const said = this.tool.get(name)?.(args) ?? {};
    if (!said.code) this.log.push(`${name} ${args.map((a) => (a.startsWith("/") ? basename(dirname(dirname(a))) + "/" + basename(dirname(a)) : a)).join(" ")}`.trim());
    if (said.code || said.files) return said;
    if (name === "pull.mjs") return { ...said, files: { [args[1]!]: "舊資料" } };
    if (name === "run.mjs") return { ...said, files: Object.fromEntries(NEW_DBS.map((d) => [join(args[1]!, `${d.name}.sqlite`), "新資料"])) };
    if (name === "files/copy.mjs") return { ...said, files: { [args[0]!]: "{}" } };
    const pre = args.includes("--prefix") ? args[args.indexOf("--prefix") + 1]! : "";
    if (name === "push.mjs") for (const d of NEW_DBS) {
      const { db } = this.dbOf(pre + d.name);
      if (args.includes("--redo")) db.exec("DROP TABLE IF EXISTS moved; DROP TABLE IF EXISTS jobs; DROP TABLE IF EXISTS d1_migrations");
      if (this.full(pre + d.name)) return { code: 1 }; // 沒說要重放，已經有資料就不可以再放
      db.exec("CREATE TABLE moved (x); INSERT INTO moved VALUES (1); CREATE TABLE jobs (id, kind, key UNIQUE, lane, payload_json, status, run_at, tries, created_at)");
      this.migrate(pre + d.name);
    }
    return said;
  }
  /** 建表檔都套用過了（這裡只記名字）。 */
  private migrate(name: string) {
    const { db } = this.dbOf(name);
    db.exec("CREATE TABLE IF NOT EXISTS d1_migrations (name UNIQUE)");
    for (const f of readdirSync(NEW_DBS.find((d) => name.endsWith(d.name))!.folder)) if (f.endsWith(".sql")) db.prepare("INSERT OR IGNORE INTO d1_migrations VALUES (?)").run(f);
  }

  answer(a: Ask): Say {
    const early = this.before?.(a);
    if (early) return early;
    const { origin } = a.url;
    if (origin === "http://wrangler" || origin === "http://tool") {
      const args = new URLSearchParams(a.body.toString()).getAll("a");
      const said = origin === "http://tool" ? this.run(a.url.pathname.slice(1), args) : this.wrangler(args);
      for (const [f, text] of Object.entries(said.files ?? {})) mkdirSync(dirname(f), { recursive: true }), writeFileSync(f, text);
      return { status: said.code ? 500 : 200, body: said.out ?? "" };
    }
    if (origin === "https://api.cloudflare.com") return this.api(a);
    if (origin === LEARN || origin === R_SITE("learn")) return this.learn(a);
    if (origin === ID || origin === R_SITE("id")) return this.id(a);
    if (OTHERS.includes(origin)) return { status: origin.includes("join") ? 404 : 200, body: "" }; // 點餐沒有活動時首頁就是 404
    return this.unknown(a);
  }
}

/** 每一支程式都先換掉 fetch（全部轉到假雲端）；要等的時間縮成五十分之一。 */
const SHIM = `
const real = globalThis.fetch, later = globalThis.setTimeout;
globalThis.fetch = (url, init = {}) => real(process.env.FAKE_CLOUD, { method: "POST", redirect: "manual", signal: init.signal, body: init.body, headers: {
  "x-url": new URL(url).href, "x-method": init.method ?? "GET", "x-headers": encodeURIComponent(JSON.stringify(Object.fromEntries(new Headers(init.headers)))) } });
globalThis.setTimeout = (f, ms, ...rest) => later(f, (ms ?? 0) / 50, ...rest);
`;
/** wrangler、搬家的幾支工具：不用真的開一個 Node，用 curl 問假雲端就好（快很多）。真的程式照樣交給 Node。 */
const ASK = `ask() {
  at="$1"; shift
  for a do set -- "$@" --data-urlencode "a=$a"; shift; done
  curl -sS --fail-with-body -H "x-url: http://$at" "$@" "$FAKE_CLOUD"
}`;
const NPX = `#!/bin/sh
${ASK}
shift
ask wrangler/ "$@"
`;
const NODE = `#!/bin/sh
${ASK}
case "$2" in
  */repo/tools/move/launch.mjs | */apps/learn/scripts/* | */apps/id/scripts/*) exec "${process.execPath}" "$@" ;;
esac
file="$2"; shift 2
case "$file" in */tools/move/*) name="\${file##*/tools/move/}" ;; *) name=guard ;; esac
ask "tool/$name" "$@" && exit 0
[ -e "$file.hang" ] && exec "${process.execPath}" "$file"
exit 1
`;

export type Ran = { code: number | null; out: string };
export type World = Awaited<ReturnType<typeof makeWorld>>;

/** 一份暫存的小程式庫（有自己的 GitHub）＋假雲端。cloud 每一個情境換新的。 */
export async function makeWorld() {
  const root = mkdtempSync(join(tmpdir(), "launch-"));
  const tree = join(root, "repo");
  const put = (f: string, text: string) => (mkdirSync(dirname(join(tree, f)), { recursive: true }), writeFileSync(join(tree, f), text));
  const copy = (f: string) => (mkdirSync(dirname(join(tree, f)), { recursive: true }), cpSync(join(REPO, f), join(tree, f), { recursive: true }));
  for (const f of ["tools/move/launch.mjs", "tools/move/lib", "apps/learn/scripts", "apps/learn/wrangler.jsonc", "apps/learn/edge/wrangler.jsonc", "apps/id/scripts", "apps/id/wrangler.jsonc", "apps/id/wrangler.roster.jsonc", "apps/legal/wrangler.jsonc"]) copy(f);
  for (const f of ["packages", "apps/learn/src", "node_modules", ...readdirSync(join(REPO, "apps/learn")).filter((x) => x.startsWith("migrations")).map((x) => `apps/learn/${x}`), "apps/id/migrations-roster", "apps/id/migrations-vault"]) symlinkSync(join(REPO, f), join(tree, f));
  for (const f of ["pull", "run", "push", "old-links", "files/copy"]) put(`tools/move/${f}.mjs`, "setInterval(() => {}, 60000);\n");
  put(".gitignore", "node_modules\ndist/\n.generated/\n*.hang\n");
  put("package.json", '{"type":"module"}');
  put("apps/learn/dist/shell.json", "{}");
  put("apps/learn/dist/_hg/stage-0.js", "1");
  put("apps/learn/.generated/front.js", "export default {}");
  // 真的那一支也放一份：抄資料的測試直接叫它
  put("apps/app/stage/smooth/seal.ts", 'export const whyNot = () => "";\n'); // 短影音的封存在 stage/tests/seal.test.ts 測
  cpSync(join(REPO, "tools/move/pull.mjs"), join(tree, "tools/move/real-pull.mjs"));
  writeFileSync(join(root, "shim.mjs"), SHIM);
  mkdirSync(join(root, "bin"));
  for (const [f, text] of [["npx", NPX], ["node", NODE]] as const) writeFileSync(join(root, "bin", f), text, { mode: 0o755 });

  const gitEnv = { PATH: process.env["PATH"]!, HOME: root, GIT_AUTHOR_NAME: "t", GIT_AUTHOR_EMAIL: "t@example.com", GIT_COMMITTER_NAME: "t", GIT_COMMITTER_EMAIL: "t@example.com" };
  const git = (...args: string[]) => execFileSync("git", args, { cwd: tree, env: gitEnv, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
  git("init", "-q", "-b", "main");
  git("commit", "-q", "--allow-empty", "-m", "舊網站");
  const oldSha = git("rev-parse", "HEAD");
  git("add", "-A");
  git("commit", "-q", "-m", "新網站");
  let sha = git("rev-parse", "HEAD");
  const origin = join(root, "github.git");
  execFileSync("git", ["clone", "-q", "--bare", tree, origin], { env: gitEnv, stdio: "ignore" });
  git("remote", "add", "origin", origin);

  let cloud = new Cloud(oldSha);
  const server = createServer((req, res) => {
    const parts: Buffer[] = [];
    req.on("data", (d: Buffer) => parts.push(d));
    req.on("end", () => {
      const h = req.headers as Vars;
      const say = cloud.answer({ url: new URL(h["x-url"]!), method: h["x-method"] ?? "POST", headers: JSON.parse(decodeURIComponent(h["x-headers"] ?? "{}")) as Vars, body: Buffer.concat(parts) });
      const text = typeof say.body === "string" ? say.body : JSON.stringify(say.body ?? "");
      res.writeHead(say.status ?? 200, { "content-type": typeof say.body === "string" ? "text/plain" : "application/json", ...say.headers }).end(text);
    });
  });
  await new Promise<void>((ok) => server.listen(0, "127.0.0.1", ok));
  const env = {
    ...gitEnv, PATH: `${join(root, "bin")}:${process.env["PATH"]}`, NODE_OPTIONS: `--import=${join(root, "shim.mjs")}`, NODE_NO_WARNINGS: "1", FAKE_CLOUD: `http://127.0.0.1:${(server.address() as AddressInfo).port}/`,
    CLOUDFLARE_ACCOUNT_ID: "0".repeat(32), CLOUDFLARE_API_TOKEN: "fake", HTTPS_PROXY: "http://127.0.0.1:1", HTTP_PROXY: "http://127.0.0.1:1", NO_PROXY: "127.0.0.1", NODE_USE_ENV_PROXY: "1",
  };
  const start = (file: string, args: string[], more: Vars = {}) => spawn(process.execPath, ["--no-warnings", join(tree, file), ...args], { cwd: tree, env: { ...env, ...more } });
  const run = (file: string, args: string[], more?: Vars) => new Promise<Ran>((ok) => {
    const p = start(file, args, more);
    let out = "";
    for (const s of [p.stdout, p.stderr]) s.on("data", (d: Buffer) => (out += d.toString()));
    p.on("close", (code) => ok({ code, out }));
  });
  let n = 0;
  /** 檢查、打包、放檔案都剛做過（真的要好幾分鐘，這裡不測）。 */
  const checked = () => {
    for (const app of ["learn", "id"]) put(`apps/${app}/.generated/checked.json`, JSON.stringify({ sha, check: Date.now(), "hg-learn-files": Date.now(), "rehearsal-files": Date.now() }));
  };
  return {
    run, start,
    /** 接下來幾次問 Cloudflare 都被擋（五分鐘內問太多次）。 */
    block(times: number) {
      cloud.before = () => (times-- > 0 ? { status: 429, headers: { "retry-after": "30" }, body: { success: false, errors: [{ message: "Please wait and consider throttling your request speed" }] } } : undefined);
    },
    /** 舊網站的部署指令長什麼樣（不寫＝舊程式已經收起來了）。 */
    oldDeploy: (deploy?: string) => (deploy ? put("apps/launch/package.json", JSON.stringify({ scripts: { deploy } })) : rmSync(join(tree, "apps/launch"), { recursive: true })),
    /** 這一支工具做到一半一直沒有結束（on＝false：恢復正常）。 */
    hang: (file: string, on: boolean) => (on ? put(`${file}.hang`, "") : rmSync(join(tree, `${file}.hang`))),
    get cloud() {
      return cloud;
    },
    /** 換一組全新的雲端（舊網站正在跑），和一個新的工作資料夾。 */
    fresh() {
      cloud = new Cloud(oldSha);
      checked();
      return join(root, `work-${++n}`);
    },
    /** 建一套演練用的，回要加在指令後面的那幾個字（舊資料用現成的）。 */
    rehearse(dir: string) {
      const [book, from] = [`${dir}-book.json`, `${dir}-old`];
      writeFileSync(book, JSON.stringify(cloud.rehearse()));
      mkdirSync(from);
      return ["--rehearsal", book, "--from", from, "--loose"];
    },
    /** 另一台機器：一樣的雲端，沒有本機的檔案。 */
    another: () => join(root, `work-${++n}`),
    launch: (dir: string, ...args: string[]) => run("tools/move/launch.mjs", [dir, ...args]),
    github: (up: boolean) => void (existsSync(origin) !== up && execFileSync("mv", up ? [`${origin}.off`, origin] : [origin, `${origin}.off`])),
    /** 直接寫好這個工作資料夾的進度（試搬換好的檔也放著）。 */
    edit(dir: string, state: object) {
      mkdirSync(join(dir, "try/new"), { recursive: true });
      for (const d of NEW_DBS) writeFileSync(join(dir, "try/new", `${d.name}.sqlite`), "新資料");
      writeFileSync(join(dir, "launch.json"), JSON.stringify({ name: "hg-learn", sha, ...state, saved: "9999" }));
    },
    /** 有人又合併了一次（這台也拉下來了、檢查過了）。change＝改哪個檔的什麼。 */
    commit(message: string, change?: { file: string; from: string; to: string }) {
      if (change) put(change.file, readFileSync(join(tree, change.file), "utf8").replace(change.from, change.to));
      git("commit", "-q", "-a", "--allow-empty", "-m", message);
      git("push", "-q", "origin", "main");
      sha = git("rev-parse", "HEAD");
      checked();
    },
    /** 收掉自己這一份暫存（捷徑只拿掉捷徑，真的程式庫不動）。 */
    close: () => (server.close(), server.closeAllConnections(), rmSync(root, { recursive: true, force: true })),
  };
}
