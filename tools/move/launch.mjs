/**
 * 上線那一天：停機 → 搬資料 → 開放。一步一步做，做完一步記一步；中途停住，修好以後照原本的指令再跑一次，會從沒做完的那一步接下去。
 *   NODE_USE_ENV_PROXY=1 node --no-warnings tools/move/launch.mjs <工作資料夾> [--rehearsal <編號檔>] [--to 步驟] [--again 步驟]
 *   NODE_USE_ENV_PROXY=1 node --no-warnings tools/move/launch.mjs <工作資料夾> [--rehearsal <編號檔>] --undo
 * 工作資料夾放在程式庫外面（裡面會有真的會員資料，上線後刪掉）。--to 試搬＝只做停機以前的準備。--again＝從那一步重做。
 * --files <記錄檔>＝之前抄檔案的記錄（files/copy.mjs 留下來的），接著它做，不用把 10 GB 重抄一次。
 * 演練時可以再加：--from <資料夾>＝用已經抄好的舊資料（打過碼的），不連正式的資料庫；--loose＝還有沒人認領的舊表也先往下走。
 * --undo＝換回舊網站：舊的程式、舊的排程；舊資料庫從頭到尾只讀、沒有改過，所以換回去就和停機前一模一樣。
 *   新網站已經開放過的話，那段時間寫進新資料庫的會先抄一份在工作資料夾（undone-…），之後再補。換回去以後，同一個指令就是從頭再來一次。
 *
 * 停機以前先整個試搬一次（抄下來、換成新的、核對），資料有問題就先修好，不要停機了才發現。
 */
import { spawn } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { account, cf, wrangler } from "../../apps/learn/scripts/cloud.mjs";
import { point, running, savePreview } from "../../apps/learn/scripts/release.mjs";
import { replay } from "../../apps/learn/scripts/replay.mjs";
import { target } from "../../apps/learn/scripts/target.mjs";
import { target as idTarget } from "../../apps/id/scripts/target.mjs";
import { cloudDb, findDb } from "./lib/cloud.mjs";
import { NEW, OLD, ROOT, SKIP_TABLE } from "./lib/dbs.mjs";

const args = process.argv.slice(2);
const flag = (name) => (args.includes(name) ? args[args.indexOf(name) + 1] : undefined);
if (!args[0] || args[0].startsWith("--")) throw new Error("用法：node tools/move/launch.mjs <工作資料夾> [--rehearsal <編號檔>] [--to 步驟] [--again 步驟] [--undo]");
const dir = resolve(args[0]);
if (dir.startsWith(ROOT)) throw new Error("工作資料夾要放在程式庫外面，裡面會有會員資料");
const book = flag("--rehearsal");
const from = flag("--from");
if ((from || args.includes("--loose")) && !book) throw new Error("--from 和 --loose 只有演練可以用");
const extra = book ? ["--rehearsal", resolve(book)] : [];
const [learn, id] = await Promise.all([target(book), idTarget(book)]);
/** 隱私權政策和客服說明是另外一支小程式（learn-legal），內容跟著新網站換；演練時不碰。 */
const legal = book ? null : { name: "learn-legal", file: join(ROOT, "apps/legal/wrangler.jsonc") };
/** 演練的資料庫名稱前面多出來的字；正式的是空的。 */
const prefix = learn.dbs.find((d) => d.binding === "DB").database_name.replace(/hg-learn$/, "");

const file = join(dir, "launch.json");
mkdirSync(dir, { recursive: true });
const state = existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : { done: {} };
const save = () => writeFileSync(file, JSON.stringify(state, null, 1));
const files = join(dir, "files.json");
if (flag("--files") && !existsSync(files)) copyFileSync(resolve(flag("--files")), files);
const clock = () => new Date(Date.now() + 8 * 3600_000).toISOString().slice(11, 19);
const say = (text) => console.log(`［${clock()}］${text}`);

/** 跑一支工具；沒成功就整個停住。 */
const tool = (path, ...rest) => new Promise((ok, no) => {
  const p = spawn("node", ["--no-warnings", join(ROOT, path), ...rest], { cwd: ROOT, stdio: "inherit", env: { ...process.env, NODE_USE_ENV_PROXY: "1", NODE_NO_WARNINGS: "1" } });
  p.on("close", (code) => (code ? no(new Error(`${path} 沒有成功`)) : ok()));
});
const deploy = (app, ...rest) => tool(`apps/${app}/scripts/deploy.mjs`, ...rest, ...extra);
const old = (sub) => join(dir, sub, "old");
const fresh = (sub) => join(dir, sub, "new");
/** 三個舊資料庫同時抄下來（只讀）→ 換成新的樣子 → 有任何對不上就停。 */
async function pullAndTurn(sub) {
  if (!from) {
    mkdirSync(old(sub), { recursive: true });
    await Promise.all(Object.values(OLD).map((d) => tool("tools/move/pull.mjs", d.cloud, join(old(sub), d.file), ...(d.skip ? ["--skip", d.skip.join(",")] : []))));
  }
  await tool("tools/move/run.mjs", from ? resolve(from) : old(sub), fresh(sub), ...(args.includes("--loose") ? [] : ["--strict"]));
}
const schedules = async (t) => (await cf(`/accounts/${account()}/workers/scripts/${t.name}/schedules`)).result.schedules.map((x) => ({ cron: x.cron }));
/** 新的資料庫一定要是空的才可以放。 */
async function mustBeEmpty() {
  for (const d of Object.values(NEW)) {
    const uuid = await findDb(prefix + d.cloud);
    if (!uuid) throw new Error(`雲端沒有 ${prefix + d.cloud}`);
    const db = cloudDb(uuid);
    const names = (await db.raw("SELECT name FROM sqlite_master WHERE type = 'table'")).rows.map((r) => r[0]).filter((n) => !SKIP_TABLE.test(n));
    for (const n of names) if ((await db.raw(`SELECT 1 FROM "${n}" LIMIT 1`)).rows.length) throw new Error(`${prefix + d.cloud} 的 ${n} 已經有資料了，不能再放一次`);
  }
}
const answer = async (url) => (await fetch(url, { signal: AbortSignal.timeout(20_000), redirect: "manual" }).catch(() => null))?.status ?? 0;

const steps = [
  ["準備", "記下現在是哪一版（要換回去時用）、確定新的資料庫是空的；檢查、打包、放程式檔都先做完，停機時就不用等", async () => {
    state.before ??= Object.fromEntries(await Promise.all([learn, id].map(async (t) => [t.name, { version: (await running(t))[0]?.version_id, crons: await schedules(t) }])));
    if (legal) state.before[legal.name] ??= { version: (await running(legal))[0]?.version_id };
    save();
    if (!state.pushed) await mustBeEmpty();
    await deploy("id", "--ready");
    await deploy("learn", "--ready");
    // 新版一上傳就要接得到這兩支小程式（停機的那一版也是），所以先放好。它們沒有公開網址，舊網站用不到新的那一部分
    if (!book) await tool("apps/guard/scripts/deploy.mjs");
    wrangler(["deploy", "-c", id.rosterFile]);
  }],
  ["試搬", "還沒停機，先抄一份最新的資料整個換換看", () => pullAndTurn("try")],
  ["試開舊網址", "還沒停機，用換好的資料在這台機器上把每一個舊網址打開一次", () =>
    // 演練可以先往下走（還有資料沒人搬），正式的一個都不能少
    tool("tools/move/old-links.mjs", from ? resolve(from) : old("try"), fresh("try")).catch((e) => {
      if (!args.includes("--loose")) throw e;
      say("有舊網址打不開，這是演練，先往下走");
    })],
  ["檔案先抄", "舊檔案桶裡新增的檔案先抄過來", () => tool("tools/move/files/copy.mjs", files)],
  ["停會員中心", "會員中心停機（只會回「正在升級中」，不會把人登出）", async () => {
    state.closedAt = new Date().toISOString();
    await deploy("id", "--closed");
  }],
  ["停行動大學", "行動大學停機；外面送來的通知先收著", async () => {
    await deploy("learn", "--closed");
    // 舊網站留下來的預覽版是舊的程式，收掉；送圖片和程式檔的那一層現在就換上，有問題的話資料還沒動
    await savePreview(learn, null);
    wrangler(["deploy", "-c", learn.edgeFile]);
  }],
  ["抄舊資料", "停機以後的最後一份", () => pullAndTurn("final")],
  ["放上去", "放上新的資料庫，一筆一筆核對", async () => {
    // 之前放過（放到一半停住、換回舊網站以後重來）：那些都是這支程式自己放的，先拿掉再放
    const redo = state.pushed ? ["--redo"] : [];
    state.pushed = true;
    save();
    await tool("tools/move/push.mjs", fresh("final"), ...redo, ...(prefix ? ["--prefix", prefix] : []));
  }],
  ["補抄檔案", "剛剛新增的檔案", () => tool("tools/move/files/copy.mjs", files)],
  ["開會員中心", "會員中心開放", () => deploy("id")],
  ["開行動大學", "行動大學開放", async () => {
    await deploy("learn");
    state.openAt = new Date().toISOString();
    if (legal) wrangler(["deploy", "-c", legal.file]);
    // 先替大家打開一次：第一個進來的會員就不用等共用的目錄算好
    for (const path of ["/", "/home", "/find"]) await answer(learn.url + path);
  }],
  ["補送通知", "停機時收下來的通知再送一次", async () => {
    if (await replay(learn, say)) say("有幾則沒處理好，等一下再跑一次 apps/learn/scripts/replay.mjs");
  }],
  ["先備份一次", "新網站的第一份完整備份（背景自己做，約十分鐘）", async () => {
    const id = new Date(Date.now() + 8 * 3600_000).toISOString().slice(0, 16).replace("T", "-").replace(":", "");
    const at = (min) => new Date(Date.now() - min * 60_000).toISOString();
    // 和「現在備份一次」排的是同一件工作；時間寫早一點，每分鐘巡一次的會馬上撿起來
    await cloudDb(await findDb(prefix + NEW.learn.cloud)).run("INSERT INTO jobs (id, kind, key, lane, payload_json, status, run_at, tries, created_at) VALUES (?, 'ops.backup', ?, 'heavy', ?, 'wait', ?, 0, ?) ON CONFLICT(key) DO NOTHING", [`j-${id}`, `backup:${id}`, JSON.stringify({ id }), at(30), at(0)]);
  }],
  ["看別的 App", "繳作業、點餐打得開", async () => {
    if (book) return;
    for (const url of ["https://homework.hglobal1985.com/", "https://join.hglobal1985.com/"]) if ((await answer(url)) !== 200) throw new Error(`${url} 打不開`);
  }],
];

if (args.includes("--undo")) {
  if (!state.before) throw new Error("還沒開始，沒有東西要換回去");
  // 會員中心先回來，行動大學開了才問得到人
  for (const t of [id, learn, ...(legal ? [legal] : [])]) {
    const b = state.before[t.name];
    if (!b?.version) continue;
    await point(t, [[b.version, 100]], "換回舊網站");
    if (b.crons) await cf(`/accounts/${account()}/workers/scripts/${t.name}/schedules`, { method: "PUT", body: b.crons });
    say(`${t.name} 換回停機前那一版`);
  }
  if (state.openAt) {
    const keep = join(dir, `undone-${new Date().toISOString().replace(/\D/g, "").slice(0, 14)}`);
    mkdirSync(keep, { recursive: true });
    await Promise.all(Object.values(NEW).map((d) => tool("tools/move/pull.mjs", prefix + d.cloud, join(keep, d.file))));
    say(`新網站開放那段時間的資料留在 ${keep}`);
  }
  Object.assign(state, { done: {}, closedAt: undefined, openAt: undefined });
  save();
  await replay(learn, say);
  process.exit(0);
}
const names = steps.map(([n]) => n);
for (const f of ["--to", "--again"]) if (args.includes(f) && !names.includes(flag(f))) throw new Error(`沒有「${flag(f)}」這一步。有：${names.join("、")}`);
if (flag("--again")) for (const n of names.slice(names.indexOf(flag("--again")))) delete state.done[n];
for (const [name, what, run] of steps) {
  if (state.done[name]) {
    say(`${name}：做過了`);
    continue;
  }
  say(`▶ ${name}：${what}`);
  const began = Date.now();
  try {
    await run();
  } catch (e) {
    save();
    console.error(`\n⛔ 停在「${name}」：${e.message}${state.closedAt && !state.openAt ? "\n網站現在是停機的。修好以後照原本的指令再跑一次；來不及修就加 --undo 換回舊網站。" : ""}`);
    process.exit(1);
  }
  state.done[name] = new Date().toISOString();
  save();
  say(`✓ ${name}（${Math.round((Date.now() - began) / 1000)} 秒）`);
  if (flag("--to") === name) break;
}
if (state.openAt) say(`停機一共 ${Math.round((Date.parse(state.openAt) - Date.parse(state.closedAt)) / 6000) / 10} 分鐘`);
