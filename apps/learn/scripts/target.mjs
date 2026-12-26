/**
 * 部署到哪裡。平常＝正式站；--rehearsal＝演練用的一整套（名稱都是 rehearsal- 開頭，資料庫、佇列、KV 都是自己的，放打過碼的資料），
 * 用來在真的雲端上試一次整個部署流程，試完刪掉。設定檔都由 wrangler.jsonc 改出來，不另外抄一份。
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { HERE, account, cf, config, ownDbs } from "./cloud.mjs";

const real = () => {
  const c = config();
  return {
    name: c.name, file: join(HERE, "wrangler.jsonc"), edgeName: "learn-edge", edgeFile: join(HERE, "edge/wrangler.jsonc"), url: "https://learn.hglobal1985.com",
    bucket: c.r2_buckets.find((b) => b.binding === "MEDIA").bucket_name, kv: c.kv_namespaces[0].id, dbs: ownDbs(c), rehearsal: false,
  };
};

/** 演練那一套：book＝記著演練資源編號的檔，由 tools/move/rehearse.mjs 建立。會花錢、會寄信、會碰到正式網站的連線都拿掉。 */
async function rehearsal(book) {
  const ids = JSON.parse(readFileSync(book, "utf8"));
  const sub = (await cf(`/accounts/${account()}/workers/subdomain`)).result.subdomain;
  const c = config();
  const out = join(HERE, ".generated");
  mkdirSync(out, { recursive: true });
  const up = (p) => join(HERE, p);
  const main = {
    ...c, name: "rehearsal-learn", main: up(c.main), workers_dev: true, routes: undefined, alias: { "hg:front": up(".generated/front.js") }, triggers: { crons: ids.cron ? c.triggers.crons : [] },
    ai: undefined, browser: undefined, media: undefined, send_email: undefined, vars: { ...c.vars, CF_ZONE_ID: "-" },
    r2_buckets: [{ binding: "MEDIA", bucket_name: ids.bucket }],
    d1_databases: ownDbs(c).map((d) => ({ ...d, database_name: ids.dbs[d.binding].name, database_id: ids.dbs[d.binding].id, migrations_dir: up(d.migrations_dir) })),
    kv_namespaces: [{ binding: "SHARED", id: ids.kv }],
    services: [{ binding: "ROSTER", service: "rehearsal-roster" }, { binding: "ID", service: "rehearsal-id", entrypoint: "Internal" }],
    queues: { producers: c.queues.producers.map((q) => ({ ...q, queue: `rehearsal-${q.queue}` })), consumers: c.queues.consumers.map((q) => ({ ...q, queue: `rehearsal-${q.queue}` })) },
    ratelimits: c.ratelimits.map((r) => ({ ...r, namespace_id: `9${r.namespace_id}` })),
  };
  const e = config(up("edge/wrangler.jsonc"));
  const edge = { ...e, name: "rehearsal-edge", main: up("edge/index.ts"), workers_dev: true, routes: undefined, r2_buckets: main.r2_buckets, services: [{ binding: "APP", service: "rehearsal-learn" }] };
  const file = join(out, "rehearsal.json");
  const edgeFile = join(out, "rehearsal-edge.json");
  writeFileSync(file, JSON.stringify(main, null, 1));
  writeFileSync(edgeFile, JSON.stringify(edge, null, 1));
  return { name: main.name, file, edgeName: edge.name, edgeFile, url: `https://${main.name}.${sub}.workers.dev`, bucket: ids.bucket, kv: ids.kv, dbs: main.d1_databases, rehearsal: true };
}
export const target = async (book) => (book ? rehearsal(book) : real());

/**
 * 停機以前先試一次用的兩個設定檔，和正式的只差一點點：
 *   learn  會員中心（idName）先不指定入口：線上還是舊的會員中心，新的入口要等它換版才有。
 *   edge   只接 /_hg/* 這一種網址：舊網站沒有在用，先放上去不影響任何人。
 */
export function tryFiles(idName) {
  const up = (p) => join(HERE, p);
  const c = config();
  const e = config(up("edge/wrangler.jsonc"));
  const out = { learn: up(".generated/try.json"), edge: up(".generated/try-edge.json") };
  mkdirSync(up(".generated"), { recursive: true });
  writeFileSync(out.learn, JSON.stringify({
    ...c, main: up(c.main), alias: { "hg:front": up(".generated/front.js") }, d1_databases: ownDbs(c).map((d) => ({ ...d, migrations_dir: up(d.migrations_dir) })),
    services: c.services.map((s) => (s.service === idName ? { binding: s.binding, service: s.service } : s)),
  }, null, 1));
  writeFileSync(out.edge, JSON.stringify({ ...e, main: up("edge/index.ts"), routes: e.routes.filter((r) => r.pattern.includes("/_hg/")) }, null, 1));
  return out;
}
