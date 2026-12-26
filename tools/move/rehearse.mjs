/**
 * 在真的雲端上演練：建一整套名稱都是 rehearsal- 開頭的資料庫、佇列、KV、檔案桶，放打過碼的資料，把會員中心、名冊、行動大學都部署上去。
 * 用法：node --no-warnings tools/move/rehearse.mjs <換好的新資料夾> <編號檔.json> [--n 2]
 *       node --no-warnings tools/move/rehearse.mjs --empty <編號檔.json> --n 2      資料庫先建空的，給 launch.mjs 演練整個搬家
 * 之後用 node apps/learn/scripts/deploy.mjs --rehearsal <編號檔.json> 試整個上線流程。
 * 上線後把 rehearsal- 開頭的全部刪掉（docs/new/進度.md）。正式的東西完全不碰。
 */
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { HERE, account, cf, config, ownDbs, wrangler } from "../../apps/learn/scripts/cloud.mjs";
import { target } from "../../apps/learn/scripts/target.mjs";
import { newSigningKey } from "../../apps/id/dev/providers.ts";
import { createDb, findDb } from "./lib/cloud.mjs";
import { ROOT } from "./lib/dbs.mjs";

const args = process.argv.slice(2);
const empty = args.includes("--empty");
const n = args.includes("--n") ? args.splice(args.indexOf("--n"), 2)[1] : "1";
const [dir, book] = empty ? [null, ...args.filter((x) => x !== "--empty")] : args;
if ((!dir && !empty) || !book) throw new Error("用法：node tools/move/rehearse.mjs <換好的新資料夾> <編號檔.json> [--n 2]，或 --empty <編號檔.json>");
const prefix = `rehearsal-${n}-`;
const acc = `/accounts/${account()}`;

const names = { DB: "hg-learn", WATCH: "hg-learn-watch", EVENTS: "hg-learn-events", CHAT: "hg-chat", ROSTER: "hg-roster", VAULT: "hg-vault" };
const missing = (await Promise.all(Object.values(names).map(async (x) => ((await findDb(prefix + x)) ? null : x)))).filter(Boolean);
if (empty) await Promise.all(missing.map((x) => createDb(prefix + x)));
else if (missing.length) execFileSync("node", ["--no-warnings", join(ROOT, "tools/move/push.mjs"), dir, "--prefix", prefix], { stdio: "inherit" });

const kvs = (await cf(`${acc}/storage/kv/namespaces?per_page=100`)).result;
const kv = kvs.find((k) => k.title === "rehearsal-shared")?.id ?? (await cf(`${acc}/storage/kv/namespaces`, { method: "POST", body: { title: "rehearsal-shared" } })).result.id;
const queues = (await cf(`${acc}/queues?per_page=100`)).result.map((x) => x.queue_name);
for (const x of ["rehearsal-learn-jobs", "rehearsal-learn-push"]) if (!queues.includes(x)) await cf(`${acc}/queues`, { method: "POST", body: { queue_name: x } });
const buckets = (await cf(`${acc}/r2/buckets?per_page=1000`)).result.buckets.map((x) => x.name);
if (!buckets.includes("rehearsal-files")) await cf(`${acc}/r2/buckets`, { method: "POST", body: { name: "rehearsal-files", locationHint: "apac" } });

const dbs = Object.fromEntries(await Promise.all(Object.entries(names).map(async ([k, x]) => [k, { name: prefix + x, id: await findDb(prefix + x) }])));
const was = existsSync(book) ? JSON.parse(readFileSync(book, "utf8")) : {};
writeFileSync(book, JSON.stringify({ bucket: "rehearsal-files", ...was, dbs, kv }, null, 1));

// 會員中心和名冊：設定檔由正式的改出來，寄信、用量保全、固定網址都拿掉。
const sub = (await cf(`${acc}/workers/subdomain`)).result.subdomain;
const idDir = join(ROOT, "apps/id");
const out = join(idDir, ".generated");
mkdirSync(out, { recursive: true });
const swap = (d) => ({ ...d, database_name: dbs[{ DB: "ROSTER" }[d.binding] ?? d.binding].name, database_id: dbs[{ DB: "ROSTER" }[d.binding] ?? d.binding].id, migrations_dir: join(idDir, d.migrations_dir) });
const issuer = `https://rehearsal-id.${sub}.workers.dev`;
const r = config(join(idDir, "wrangler.roster.jsonc"));
const c = config(join(idDir, "wrangler.jsonc"));
const files = {
  "rehearsal-roster.json": { ...r, name: "rehearsal-roster", main: join(idDir, r.main), d1_databases: r.d1_databases.map(swap), vars: { ISSUER: issuer } },
  "rehearsal-id.json": {
    ...c, name: "rehearsal-id", main: join(idDir, c.main), workers_dev: true, routes: undefined, d1_databases: ownDbs(c).map(swap), r2_buckets: [{ binding: "FILES", bucket_name: "rehearsal-files" }],
    send_email: undefined, services: undefined, triggers: { crons: [] }, vars: { ...c.vars, ISSUER: issuer, ENVIRONMENT: "rehearsal" }, ratelimits: c.ratelimits.map((x) => ({ ...x, namespace_id: `9${x.namespace_id}` })),
  },
};
for (const [f, x] of Object.entries(files)) {
  writeFileSync(join(out, f), JSON.stringify(x, null, 1));
  wrangler(["deploy", "-c", join(out, f)], { cwd: idDir });
  console.log(`已部署 ${x.name}`);
}
// 登入用的機密都給假的：登入按鈕會照樣轉去 LINE、Google（到那邊才會說不認得），自動檢查才看得出真的問題
const fake = { LINE_CHANNEL_ID: "0000000000", LINE_CHANNEL_SECRET: "rehearsal", GOOGLE_CLIENT_ID: "rehearsal.apps.googleusercontent.com", GOOGLE_CLIENT_SECRET: "rehearsal", WEBHOOK_SIGNING_KEY: "rehearsal", OIDC_SIGNING_JWK: await newSigningKey("rehearsal-1") };
const secrets = (await cf(`${acc}/workers/scripts/rehearsal-id/secrets`)).result.map((x) => x.name);
for (const [name, text] of Object.entries(fake)) if (!secrets.includes(name)) await cf(`${acc}/workers/scripts/rehearsal-id/secrets`, { method: "PUT", body: { name, text, type: "secret_text" } });
// 行動大學第一次要整個部署（聊天室的登記只能這樣建）；正式站的 learn 早就有了，平常走 deploy.mjs。
const t = await target(book);
const scripts = (await cf(`${acc}/workers/scripts`)).result.map((x) => x.id);
if (!scripts.includes(t.name)) wrangler(["deploy", "-c", t.file, "--var", "CLOSED:1", "--var", "GIT_SHA:none"], { cwd: HERE });
console.log(`演練的網址：${t.url}`);
