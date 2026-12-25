/**
 * 部署到哪裡。平常＝正式站；--rehearsal <編號檔>＝演練用的一套（rehearsal-id、rehearsal-roster，資料庫是自己的、放打過碼的資料）。
 * 編號檔和行動大學的演練共用同一份：{ dbs: { ROSTER: {name,id}, VAULT: {name,id} }, files?: 演練用的檔案桶 }。
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { account, cf, config } from "../../learn/scripts/cloud.mjs";

export const ID = fileURLToPath(new URL("..", import.meta.url));
const at = (p) => join(ID, p);
const [MAIN, ROSTER] = [at("wrangler.jsonc"), at("wrangler.roster.jsonc")];
/** 建表檔寫完整路徑：部署用的小工具是從行動大學的資料夾看過去的。 */
const dbsOf = (c) => c.d1_databases.map((d) => ({ ...d, migrations_dir: at(d.migrations_dir) }));

const real = () => {
  const c = config(MAIN);
  return { name: c.name, file: MAIN, rosterFile: ROSTER, url: c.vars.ISSUER, dbs: dbsOf(c), rehearsal: false };
};

async function rehearsal(book) {
  const ids = JSON.parse(readFileSync(book, "utf8"));
  const sub = (await cf(`/accounts/${account()}/workers/subdomain`)).result.subdomain;
  const url = `https://rehearsal-id.${sub}.workers.dev`;
  const [c, r] = [config(MAIN), config(ROSTER)];
  const db = (d, key) => ({ ...d, database_name: ids.dbs[key].name, database_id: ids.dbs[key].id, migrations_dir: at(d.migrations_dir) });
  // 演練不寄信、不跑排程、不碰正式的檔案桶
  const main = {
    ...c, name: "rehearsal-id", main: at(c.main), workers_dev: true, routes: undefined, send_email: undefined, triggers: { crons: [] }, vars: { ...c.vars, ISSUER: url, ENVIRONMENT: "rehearsal" },
    d1_databases: c.d1_databases.map((d) => db(d, d.binding)), r2_buckets: ids.files ? [{ binding: "FILES", bucket_name: ids.files }] : [], ratelimits: c.ratelimits.map((x) => ({ ...x, namespace_id: `9${x.namespace_id}` })),
  };
  const roster = { ...r, name: "rehearsal-roster", main: at(r.main), vars: { ISSUER: url }, d1_databases: r.d1_databases.map((d) => db(d, "ROSTER")) };
  const out = at(".generated");
  mkdirSync(out, { recursive: true });
  const [file, rosterFile] = [join(out, "rehearsal.json"), join(out, "rehearsal-roster.json")];
  writeFileSync(file, JSON.stringify(main, null, 1));
  writeFileSync(rosterFile, JSON.stringify(roster, null, 1));
  return { name: main.name, file, rosterFile, url, dbs: main.d1_databases, rehearsal: true };
}
export const target = async (book) => (book ? rehearsal(book) : real());
