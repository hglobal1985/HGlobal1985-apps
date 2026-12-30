/** 部署的腳本（apps/learn、apps/id 的 scripts/deploy.mjs 和它們共用的零件）。雲端是假的（launch-world.ts），程式是真的。 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { after, afterEach, test } from "node:test";
import { makeWorld } from "./launch-world.ts";

type Flags = { readFlags(args: string[], o: { on?: string[]; text?: string[]; file?: string[] }): { rest: string[]; has(n: string): boolean; get(n: string): string | undefined } };
const tool = async (path: string): Promise<unknown> => import(new URL(`../scripts/${path}`, import.meta.url).href); // 沒有型別檔，用變數載入
const { readFlags } = (await tool("flags.mjs")) as Flags;

const w = await makeWorld();
after(() => w.close());
afterEach(() => assert.deepEqual(w.cloud.strange, [], "打了測試沒料到的網址"));
const deploy = (app: string, ...args: string[]) => w.run(`apps/${app}/scripts/deploy.mjs`, args);
const closed = (name: string) => w.cloud.live(name).vars["CLOSED"];

test("平常的停機部署會先把資料表建好（資料庫整個不見時，救援要靠它）；搬家途中的不動資料庫", async () => {
  w.fresh();
  const changed = () => w.cloud.log.filter((x) => x.startsWith("改資料庫")).length;
  for (const [app, dbs] of [["id", 2], ["learn", 4]] as const) {
    const n = changed();
    const r = await deploy(app, "--closed", "--launch");
    assert.equal(r.code, 0, r.out);
    assert.equal(changed(), n);
    assert.equal((await deploy(app, "--closed")).code, 0);
    assert.equal(changed(), n + dbs);
  }
  assert.deepEqual([closed("hglobal-id"), closed("learn")], ["1", "1"]);
  assert.ok(!w.cloud.log.includes("部署 hglobal-roster"), "名冊窗口不換：空的名冊會說「沒有這個人」");
});

test("上線後把舊資料庫綁上來（會員刪帳號時要一起清）：照樣能部署、能換回上一版，新的建表檔不會套到舊資料庫上", async () => {
  w.fresh();
  const from = '"d1_databases": [';
  const more = (binding: string, name: string) => ({ from, to: `${from} { "binding": "${binding}", "database_name": "${name}", "database_id": "1" },` });
  const files = [["apps/id/wrangler.jsonc", more("OLD_ID", "hglobal-id")], ["apps/learn/wrangler.jsonc", more("OLD_DB", "learn-v2")]] as const;
  for (const [file, c] of files) w.commit("綁上舊資料庫", { file, ...c });
  for (const app of ["id", "learn"]) {
    const r = await deploy(app, "--closed");
    assert.equal(r.code, 0, r.out);
  }
  for (const app of ["learn", "id"]) assert.match((await deploy(app, "--back")).out, /已換回上一版/);
  for (const [file, c] of files) w.commit("拿掉", { file, from: c.to, to: c.from });
  const changed = w.cloud.log.filter((x) => x.startsWith("改資料庫")).map((x) => x.slice(5));
  assert.deepEqual(changed.sort(), ["hg-chat", "hg-learn", "hg-learn-events", "hg-learn-watch", "hg-roster", "hg-vault"]);
});

test("五分鐘內問太多次被擋住：照 Cloudflare 說的時間等完再問，不會當成失敗", async () => {
  w.fresh();
  w.block(3);
  assert.match((await deploy("learn", "--back")).out, /等 30 秒自己接著做[^]*找不到上一版/);
});

test("旗標：不認得的、少寫內容的、檔案不在的都停下來", () => {
  const kinds = { on: ["--undo"], text: ["--to"], file: ["--book"] };
  const f = readFlags(["dir", "--to", "試搬", "--undo", "--book", import.meta.filename], kinds);
  assert.deepEqual([f.rest, f.get("--to"), f.has("--undo"), f.has("--book")], [["dir"], "試搬", true, true]);
  for (const bad of [["--rehersal"], ["--to"], ["--to", "--undo"], ["--book", "/沒有"], ["--book"]]) assert.throws(() => readFlags(["dir", ...bad], kinds), /什麼都還沒有做/);
});

test("說明裡寫的每一個旗標，程式都認得：緊急時才會用的，不可以那時候才發現打不了", () => {
  for (const f of ["apps/learn/scripts/deploy.mjs", "apps/id/scripts/deploy.mjs", "apps/id/scripts/restore.mjs", "tools/move/launch.mjs", "tools/move/pull.mjs", "tools/move/push.mjs"]) {
    const code = readFileSync(new URL(`../../../${f}`, import.meta.url), "utf8");
    const known = /= readFlags\((.+)\);/.exec(code)![1]!;
    const told = new Set(code.slice(0, code.indexOf("*/")).match(/--[a-z][a-z-]*/g));
    told.delete("--no-warnings"); // node 自己的
    assert.ok(told.size > 1, f);
    assert.deepEqual([...told].filter((x) => !known.includes(`"${x}"`)), [], f);
  }
});

test("文件教的指令（部署、緊急換回上一版、還原）都會經過代理：不然金鑰是假的，第一次用就失敗", () => {
  for (const [app, names] of [["learn", ["deploy"]], ["id", ["deploy", "restore"]], ["guard", ["deploy"]]] as const) {
    const { scripts } = JSON.parse(readFileSync(new URL(`../../${app}/package.json`, import.meta.url), "utf8")) as { scripts: Record<string, string> };
    for (const n of names) assert.match(scripts[n]!, /^NODE_USE_ENV_PROXY=1 node /, `${app} ${n}`);
  }
});

test("請 Cloudflare 自己部署：不可以讓它把每一支程式都改成同一個名字；要做什麼不認得就停", async () => {
  type Build = { deployEnv(env: Record<string, string>, modules: string): Record<string, string>; jobOf(env: Record<string, string>): string; partsOf(said: string): string[] };
  const { deployEnv, jobOf, partsOf } = (await tool("../../../packages/server-shared/deploy/cloud-build.mjs")) as Build;
  const env = { WRANGLER_CI_OVERRIDE_NAME: "learn-deploy", WRANGLER_CI_MATCH_TAG: "x", PATH: "/bin" };
  assert.deepEqual(deployEnv(env, "/global"), { PATH: "/bin", DEPLOY_CI: "1", NODE_PATH: "/global" });
  assert.equal(env.WRANGLER_CI_OVERRIDE_NAME, "learn-deploy", "不改到原本的");
  assert.equal(jobOf({}), "check", "沒寫就只看，不部署");
  assert.equal(jobOf({ HG_BUILD: "smooth" }), "smooth");
  assert.throws(() => jobOf({ HG_BUILD: "Learn" }), /不認得/);
  assert.deepEqual(partsOf("Missing system dependencies (2):\n  fonts-wqy-zenhei\n  libnss3\n"), ["fonts-wqy-zenhei", "libnss3"]);
  assert.deepEqual(partsOf("All system dependencies are installed.\n"), []);
  assert.throws(() => partsOf("Error"), /看不懂/);
});
