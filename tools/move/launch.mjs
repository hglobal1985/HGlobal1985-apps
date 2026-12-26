/**
 * 上線那一天：停機 → 搬資料 → 開放。一步一步做，做完一步記一步；中途停住，修好以後照原本的指令再跑一次，會從沒做完的那一步接下去。
 *   NODE_USE_ENV_PROXY=1 node --no-warnings tools/move/launch.mjs <工作資料夾> [--rehearsal <編號檔>] [--to 步驟] [--again 步驟]
 *   NODE_USE_ENV_PROXY=1 node --no-warnings tools/move/launch.mjs <工作資料夾> [--rehearsal <編號檔>] --undo
 * 照著做的清單在 docs/new/上線當天.md。
 * 工作資料夾放在程式庫外面（裡面會有真的會員資料，上線後刪掉）。--to 檔案先抄＝只做停機以前的準備。--again＝從那一步重做。
 * 進度這台機器上一份、檔案桶一份：機器中途不見了，換一台照原本的指令跑（資料夾用新的）就接得下去。
 * --files <記錄檔>＝之前抄檔案的記錄（files/copy.mjs 留下來的），接著它做，不用把 10 GB 重抄一次。換一台接著做時不用寫：雲端存了一份。
 * --now＝不等舊網站背景工作的空檔，馬上停機。
 * 演練時可以再加：--from <資料夾>＝用已經抄好的舊資料（打過碼的），不連正式的資料庫；--loose＝還有沒人認領的舊表也先往下走。
 * --undo＝換回舊網站：舊的程式、排程、路由；舊資料庫從頭到尾只讀、沒有改過，所以換回去就和停機前一模一樣。
 *   新網站已經開放過的話，那段時間寫進新資料庫的會先抄一份在工作資料夾（undone-…），之後再補。換回去以後，同一個指令就是從頭再來一次。
 *
 * 停機以前先整個試搬一次（抄下來、換成新的、核對），資料有問題就先修好，不要停機了才發現。
 */
import { spawn } from "node:child_process";
import { existsSync, mkdirSync } from "node:fs";
import { join, resolve } from "node:path";
import { sh } from "../../packages/server-shared/deploy/guard.mjs";
import { account, bucket, cf, wrangler } from "../../apps/learn/scripts/cloud.mjs";
import { readFlags } from "../../apps/learn/scripts/flags.mjs";
import { dropRoutes, pastVersions, point, savePreview } from "../../apps/learn/scripts/release.mjs";
import { replay } from "../../apps/learn/scripts/replay.mjs";
import { target } from "../../apps/learn/scripts/target.mjs";
import { target as idTarget } from "../../apps/id/scripts/target.mjs";
import { cloudDb, counts, findDb } from "./lib/cloud.mjs";
import { NEW, OLD, ROOT, SKIP_TABLE } from "./lib/dbs.mjs";
import { todo, untilQuiet, whyNot } from "./lib/plan.mjs";
import { openProgress, stillRunning } from "./lib/progress.mjs";
import { OTHERS, answer, dead, oldDeployOff, tryFirst } from "./lib/ready.mjs";

const flags = readFlags(process.argv.slice(2), { on: ["--undo", "--loose", "--now"], text: ["--to", "--again"], file: ["--rehearsal", "--files", "--from"] });
if (!flags.rest[0]) throw new Error("用法：node tools/move/launch.mjs <工作資料夾> [--rehearsal <編號檔>] [--to 步驟] [--again 步驟] [--undo]");
const dir = resolve(flags.rest[0]);
if (`${dir}/`.startsWith(ROOT)) throw new Error("工作資料夾要放在程式庫外面，裡面會有會員資料");
const [book, from, loose] = [flags.get("--rehearsal"), flags.get("--from"), flags.has("--loose")];
if ((from || loose) && !book) throw new Error("--from 和 --loose 只有演練可以用");
if ((process.env.HTTPS_PROXY || process.env.https_proxy) && process.env.NODE_USE_ENV_PROXY !== "1") throw new Error("這台機器要經過代理，金鑰才會換成真的：指令最前面要加 NODE_USE_ENV_PROXY=1");
const busy = stillRunning(ROOT);
if (busy.length) throw new Error(`上一次的還在跑：${busy.join("、")}。兩個一起跑會互相蓋掉，等它做完或把它停掉再來`);

const extra = book ? ["--rehearsal", resolve(book)] : [];
const [learn, id] = await Promise.all([target(book), idTarget(book)]);
/** 隱私權政策和客服說明是另外一支小程式（learn-legal），內容跟著新網站換；演練時不碰。 */
const legal = book ? null : { name: "learn-legal", file: join(ROOT, "apps/legal/wrangler.jsonc") };
const db = learn.dbs.find((d) => d.binding === "DB").database_name;
/** 演練的資料庫名稱前面多出來的字；正式的是空的。 */
const prefix = db.replace(/hg-learn$/, "");

mkdirSync(dir, { recursive: true });
const clock = () => new Date(Date.now() + 8 * 3600_000).toISOString().slice(11, 19);
const say = (text) => console.log(`［${clock()}］${text}`);
const { state, save, filesIn, filesOut } = await openProgress({ dir, name: db, bucket: bucket(learn.bucket), say });
const files = join(dir, "files.json");

/** 跑一支工具；沒成功就整個停住。這一支被叫停時，它叫起來的也一起停，不可以留在背景繼續寫。 */
const kids = new Set();
for (const s of ["SIGINT", "SIGTERM", "SIGHUP"]) process.on(s, () => (kids.forEach((p) => p.kill(s)), process.exit(1)));
const tool = (path, ...rest) => new Promise((ok, no) => {
  const p = spawn("node", ["--no-warnings", join(ROOT, path), ...rest], { cwd: ROOT, stdio: "inherit", env: { ...process.env, NODE_USE_ENV_PROXY: "1", NODE_NO_WARNINGS: "1" } });
  kids.add(p);
  p.on("close", (code) => (kids.delete(p), code === 0 ? ok() : no(new Error(`${path} 沒有成功`))));
});
const deploy = (app, ...rest) => tool(`apps/${app}/scripts/deploy.mjs`, ...rest, ...extra);
const old = (sub) => join(dir, sub, "old");
const fresh = (sub) => join(dir, sub, "new");
const pull = (d, sub, ...rest) => tool("tools/move/pull.mjs", d.cloud, join(old(sub), d.file), ...(d.skip ? ["--skip", d.skip.join(",")] : []), ...rest);
/** 三個舊資料庫同時抄下來（只讀）→ 換成新的樣子 → 有任何對不上就停。 */
async function pullAndTurn(sub, ...rest) {
  if (!from) {
    mkdirSync(old(sub), { recursive: true });
    await Promise.all(Object.values(OLD).map((d) => pull(d, sub, ...rest)));
  }
  await tool("tools/move/run.mjs", from ? resolve(from) : old(sub), fresh(sub), ...(loose ? [] : ["--strict"]));
}
async function copyFiles() {
  await filesIn(files, flags.get("--files"));
  await tool("tools/move/files/copy.mjs", files);
  await filesOut(files);
}
const schedules = async (t) => (await cf(`/accounts/${account()}/workers/scripts/${t.name}/schedules`)).result.schedules.map((x) => ({ cron: x.cron }));
/** 記下現在在跑的是哪一版、哪些排程：要換回舊網站時用。 */
async function remember() {
  const look = async (t) => {
    const [now] = await pastVersions(t);
    if (!now) throw new Error(`讀不到 ${t.name} 現在是哪一版，之後就換不回來，先不要做`);
    // 演練那一套剛建好就是停機的，照記
    if (now.shut && !book) throw new Error(`${t.name} 現在跑的是停機的那一版，不知道停機以前是哪一版。要用原本的進度接著做（原本的工作資料夾，或檔案桶裡存的那一份）`);
    return { version: now.id, ...(t === legal ? {} : { crons: await schedules(t) }) };
  };
  state.before = Object.fromEntries(await Promise.all([learn, id, ...(legal ? [legal] : [])].map(async (t) => [t.name, await look(t)])));
}
/** 新的資料庫一定要是空的才可以放。 */
async function mustBeEmpty() {
  for (const d of Object.values(NEW)) {
    const uuid = await findDb(prefix + d.cloud);
    if (!uuid) throw new Error(`雲端沒有 ${prefix + d.cloud}`);
    const db = cloudDb(uuid);
    const names = (await db.raw("SELECT name FROM sqlite_master WHERE type = 'table'")).rows.map((r) => r[0]).filter((n) => !SKIP_TABLE.test(n));
    for (const [t, n] of await counts(db, names)) if (n) throw new Error(`${prefix + d.cloud} 的 ${t} 已經有 ${n} 筆資料了，不能再放一次`);
  }
}
/** 新網站開過：會員可能寫了東西進新的資料庫，要拿掉以前先抄一份留著。 */
async function keepNew() {
  if (!state.used) return;
  const keep = join(dir, `undone-${new Date().toISOString().replace(/\D/g, "").slice(0, 14)}`);
  mkdirSync(keep, { recursive: true });
  await Promise.all(Object.values(NEW).map((d) => tool("tools/move/pull.mjs", prefix + d.cloud, join(keep, d.file))));
  state.used = false;
  await save();
  say(`新網站開放那段時間的資料留在 ${keep}`);
}
/** 新網站自己說的：true＝停機、false＝開著；舊網站沒有這一格（undefined），連不上也是。 */
const shut = async (url) => (await fetch(url, { signal: AbortSignal.timeout(20_000) }).then((r) => r.json()).catch(() => null))?.closed;
const LOOK = [`${id.url}/version`, `${learn.url}/api/v2/version`];

const steps = [
  ["準備", "確定新的資料庫是空的；檢查、打包、放程式檔都先做完，停機時就不用等；正式站第一次才會跑到的先試一次", async () => {
    if (!book && !state.closedAt) oldDeployOff();
    if (!state.closedAt) await remember();
    await save(true);
    if (!state.pushed) await mustBeEmpty();
    await deploy("id", "--ready");
    await deploy("learn", "--ready");
    // 新版一上傳就要接得到這兩支小程式（停機的那一版也是），所以先放好。它們沒有公開網址，舊網站用不到新的那一部分
    if (!book) await tool("apps/guard/scripts/deploy.mjs");
    wrangler(["deploy", "-c", id.rosterFile]);
    if (!state.closedAt) await tryFirst({ learn, id, say });
  }],
  ["試搬", "還沒停機，先抄一份最新的資料整個換換看", () => pullAndTurn("try")],
  ["試開舊網址", "還沒停機，用換好的資料在這台機器上把每一個舊網址打開一次", () =>
    // 演練可以先往下走（還有資料沒人搬），正式的一個都不能少
    tool("tools/move/old-links.mjs", from ? resolve(from) : old("try"), fresh("try")).catch((e) => {
      if (!loose) throw e;
      say("有舊網址打不開，這是演練，先往下走");
    })],
  ["檔案先抄", "舊檔案桶裡新增的檔案先抄過來", copyFiles],
  ["停會員中心", "會員中心停機（只會回「正在升級中」，不會把人登出）", async () => {
    if (!state.closedAt) {
      if (Date.now() - Date.parse(state.done["試搬"]) > 6 * 3600_000) throw new Error("「試搬」是六個多小時以前做的，後來新增的資料不知道搬不搬得動。先重做一次再停機：--again 試搬 --to 檔案先抄");
      // 檢查和打包只算三小時：快過期的現在先重做，不要停機到一半才重做
      await deploy("id", "--ready");
      await deploy("learn", "--ready");
      const wait = book || flags.has("--now") ? 0 : untilQuiet(new Date());
      if (wait) say(`等 ${Math.ceil(wait / 60)} 分鐘再停機：舊網站每 10 分鐘有一批背景工作，挑它們的空檔（不想等就加 --now）`);
      await new Promise((ok) => setTimeout(ok, wait * 1000));
      // 準備好到現在，舊網站可能又更新過：停機前一刻再記一次。記在雲端了才停機，這台機器不見也換得回來
      await remember();
      state.closedAt = new Date().toISOString();
      await save(true).catch((e) => {
        state.closedAt = undefined;
        throw e;
      });
    }
    await deploy("id", "--closed", "--launch");
    state.idOpen = false;
  }],
  ["停行動大學", "行動大學停機；外面送來的通知先收著", async () => {
    await deploy("learn", "--closed", "--launch");
    // 舊網站留下來的預覽版是舊的程式，收掉；送圖片和程式檔的那一層現在就換上，有問題的話資料還沒動
    await savePreview(learn, null);
    wrangler(["deploy", "-c", learn.edgeFile]);
  }],
  ["抄舊資料", "停機以後的最後一份（確定沒有人還在寫才算）", () => pullAndTurn("final", "--still")],
  ["放上去", "放上新的資料庫，一筆一筆核對", async () => {
    // 之前放過（放到一半停住、換回舊網站以後重來）：那些都是這支程式自己放的，先拿掉再放
    await keepNew();
    const redo = state.pushed ? ["--redo"] : [];
    state.pushed = true;
    await save();
    await tool("tools/move/push.mjs", fresh("final"), ...redo, ...(prefix ? ["--prefix", prefix] : []));
  }],
  ["補抄檔案", "剛剛新增的檔案", copyFiles],
  ["開會員中心", "再看一眼舊資料有沒有變；會員中心開放", async () => {
    if (!from) await Promise.all(Object.values(OLD).map((d) => pull(d, "final", "--same")));
    // 從這裡開始，新的資料庫會有會員寫的東西
    Object.assign(state, { idOpen: true, used: true });
    await save();
    await deploy("id", "--launch");
  }],
  ["開行動大學", "行動大學開放", async () => {
    // 部署的最後一段（排程、路由）才失敗的話，網站其實已經開了，要照開了的算
    await deploy("learn", "--launch", "--note", "全新的寰宇行動大學").finally(async () => {
      if ((await shut(LOOK[1])) === false) state.openAt ??= new Date().toISOString();
    });
    state.openAt ??= new Date().toISOString();
    await save();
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
    for (const url of OTHERS) if (dead(await answer(url))) throw new Error(`${url} 打不開`);
  }],
];

/** 換回舊網站：每一件都可以重做，做到一半停住就再跑一次同一個指令。先讓會員用得到，再抄資料、補送。 */
async function undo() {
  if (!state.before) throw new Error("還沒開始，沒有東西要換回去");
  // 沒有停機過（只做了準備）、或上次已經換回去只剩抄資料：網站本來就是舊的，不可以再換到「準備」時記的那一版。
  // 會員中心先回來，行動大學開了才問得到人
  for (const t of state.closedAt ? [id, learn, ...(legal ? [legal] : [])] : []) {
    const b = state.before[t.name];
    if (!b?.version) continue;
    await point(t, [[b.version, 100]], "換回舊網站");
    if (b.crons) await cf(`/accounts/${account()}/workers/scripts/${t.name}/schedules`, { method: "PUT", body: b.crons });
    say(`${t.name} 換回停機前那一版`);
  }
  // 最前面那一層是新網站才有的：收掉路由，圖片和程式檔回到由舊網站自己回答
  if (!book) say(`收掉最前面那一層的 ${await dropRoutes(learn.edgeName)} 條路由`);
  Object.assign(state, { done: {}, closedAt: undefined, openAt: undefined, idOpen: false });
  await save();
  await keepNew();
  await replay(learn, say);
  // 換完了。之後舊網站可能又更新過，不可以再照這次記的換一次
  delete state.before;
  await save();
}
const fail = async (where, e, how) => {
  await save();
  how ??= state.openAt
    ? "新網站已經開著，會員用得到。修好以後照原本的指令再跑一次，補完剩下的；真的不行就加 --undo 換回舊網站。"
    : !state.closedAt
      ? "還沒有停機，舊網站照常。修好以後照原本的指令再跑一次。"
      : (await Promise.all(LOOK.map(shut))).includes(true)
        ? "網站現在是停機的。修好以後照原本的指令再跑一次；來不及修就加 --undo 換回舊網站。"
        : "停機停到一半，網站看起來還開著。修好以後照原本的指令再跑一次；不停了就加 --undo。";
  console.error(`\n⛔ 停在「${where}」：${e.message}\n${how}`);
  process.exit(1);
};

if (flags.has("--undo")) {
  await undo().catch((e) => fail("換回舊網站", e, `${state.closedAt ? "還沒有全部換回去" : "舊網站已經回來了，會員用得到，只剩下抄資料和補送通知"}。請再跑一次同一個指令。`));
  process.exit(0);
}
const names = steps.map(([n]) => n);
const [to, again] = [flags.get("--to"), flags.get("--again")];
for (const n of [to, again]) if (n && !names.includes(n)) throw new Error(`沒有「${n}」這一步。有：${names.join("、")}`);
if (again) {
  const why = whyNot(names, state, again);
  if (why) throw new Error(why);
  for (const n of names.slice(names.indexOf(again))) delete state.done[n];
}
// 還沒停機、程式又換了一版：之前試過的不算，從頭準備
const head = sh("git rev-parse HEAD", { cwd: ROOT });
if (state.sha && state.sha !== head && !state.closedAt && Object.keys(state.done).length) {
  say("程式換了一版，準備和試搬從頭再做一次");
  state.done = {};
}
state.sha = head;
// 換了一台機器：那一步留在本機的檔案不見了，後面還要用的就重做
const lost = (sub) => Object.values(NEW).some((d) => !existsSync(join(fresh(sub), d.file)));
if (!state.done["試開舊網址"] && lost("try")) delete state.done["試搬"];
if (!state.done["放上去"] && lost("final")) delete state.done["抄舊資料"];

const left = todo(names, state.done, to);
for (const [name, what, run] of steps) {
  if (!left.includes(name)) {
    if (state.done[name]) say(`${name}：做過了`);
    continue;
  }
  say(`▶ ${name}：${what}`);
  const began = Date.now();
  await run().catch((e) => fail(name, e));
  state.done[name] = new Date().toISOString();
  await save();
  say(`✓ ${name}（${Math.round((Date.now() - began) / 1000)} 秒）`);
}
if (state.openAt) say(`停機一共 ${Math.round((Date.parse(state.openAt) - Date.parse(state.closedAt)) / 6000) / 10} 分鐘`);
process.exit(0);
