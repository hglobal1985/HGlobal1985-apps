/** 上線那一天的程式（tools/move/launch.mjs）：正式那條路從頭走到尾，和每一種中途出事的情形。雲端是假的（launch-world.ts）。 */
import assert from "node:assert/strict";
import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { after, afterEach, test } from "node:test";
import { type Cloud, ID, LEARN, makeWorld } from "./launch-world.ts";

const w = await makeWorld();
after(() => w.close());
afterEach(() => assert.deepEqual(w.cloud.strange, [], "打了測試沒料到的網址"));

const BEFORE = ["--to", "檔案先抄"];
const at = (what: string | RegExp) => w.cloud.log.findIndex((x) => (typeof what === "string" ? x === what : what.test(x)));
const times = (what: string | RegExp) => w.cloud.log.filter((x) => (typeof what === "string" ? x === what : what.test(x))).length;
const state = (c: Cloud) => [c.live("hglobal-id"), c.live("learn")].map((v) => (v.old ? "舊" : v.vars["CLOSED"] === "1" ? "關" : "開")).join("");
/** 停機前的準備做完了的樣子（真的跑一次的在第一、二個測試）。 */
function ready() {
  const dir = w.fresh();
  const now = new Date().toISOString();
  w.edit(dir, { done: Object.fromEntries(["準備", "試搬", "試開舊網址", "檔案先抄"].map((n) => [n, now])) });
  return dir;
}

test("正式上線從頭到尾：正式站第一次才跑到的先試過，停機後才抄最後一份，會員中心先開", async () => {
  const dir = w.fresh();
  w.cloud.lag = 9; // 換版要一會兒才傳到每個機房
  w.cloud.tool.set("pull.mjs", (args) => {
    if (args.includes("--still")) assert.ok(w.cloud.settled(), "還有機房在跑舊網站，不可以開始抄最後一份");
    return {};
  });
  const r = await w.launch(dir, "--now");
  assert.equal(r.code, 0, r.out);
  assert.equal(state(w.cloud), "開開");
  const order = ["guard", "部署 hglobal-roster", "上傳 learn（停機，試傳）", "部署 learn-edge（1 條路由）", /^run\.mjs \S*try/, /^old-links/, /^files\/copy/, "hglobal-id → 停機", "learn → 停機", "部署 learn-edge（14 條路由）", /^pull.*--still$/, /^run\.mjs \S*final/, /^push\.mjs/, /^pull.*--same$/, "hglobal-id → 新網站", "learn → 新網站", "learn 排程 * * * * *", "部署 learn-legal"].map(at);
  assert.ok(order.every((n) => n >= 0), `少做了：${order}`);
  assert.deepEqual(order, [...order].sort((a, b) => a - b));
  assert.equal(times(/^push/), 1);
  assert.equal(w.cloud.dbOf("hg-learn").db.prepare("SELECT kind FROM jobs").all().length, 1, "第一份備份排好了");
  // 再跑一次：每一步都做過了，什麼都不會再做
  const n = w.cloud.log.length;
  const again = await w.launch(dir, "--now");
  assert.equal(again.code, 0, again.out);
  assert.equal(w.cloud.log.length, n);
});

test("演練那一套（剛建好時是停機的）照樣從頭走到尾，也換得回去；正式站完全沒有碰到", async () => {
  const dir = w.fresh();
  const more = w.rehearse(dir);
  const r = await w.launch(dir, ...more);
  assert.equal(r.code, 0, r.out);
  const site = (n: string) => w.cloud.live(n).vars["CLOSED"];
  assert.deepEqual([site("rehearsal-id"), site("rehearsal-learn")], ["0", "0"]);
  assert.equal((await w.launch(dir, ...more.slice(0, 2), "--undo")).code, 0);
  assert.equal(site("rehearsal-learn"), "1");
  assert.equal(state(w.cloud), "舊舊");
  const touched = w.cloud.log.filter((x) => /→|排程|上傳|部署|改資料庫/.test(x) && !x.includes("rehearsal-"));
  assert.deepEqual(touched, []);
  assert.ok(!w.cloud.log.some((x) => /^pull\.mjs (?!rehearsal-)/.test(x)), "演練不讀正式的舊資料庫");
  assert.deepEqual([w.cloud.routes, w.cloud.full("hg-learn")], [[], false]);
});

test("只做準備（--to 檔案先抄）再跑一次，還是只做準備，不會把網站關掉", async () => {
  const dir = w.fresh();
  const first = await w.launch(dir, ...BEFORE);
  assert.equal(first.code, 0, first.out);
  const n = w.cloud.log.length;
  const r = await w.launch(dir, ...BEFORE);
  assert.equal(r.code, 0, r.out);
  assert.equal(w.cloud.log.length, n);
  assert.equal(state(w.cloud), "舊舊");
});

test("旗標打錯、後面少寫內容：什麼都還沒做就停；演練的進度不可以拿來做正式", async () => {
  const dir = w.fresh();
  for (const args of [["--rehearsal"], ["--rehersal", "x"], ["--rehearsal", "/沒有這個檔"], ["--to"], ["--to", "沒有這一步"], ["--again", "停機"]]) {
    const r = await w.launch(dir, ...args);
    assert.notEqual(r.code, 0, args.join(" "));
  }
  for (const app of ["learn", "id"]) assert.notEqual((await w.run(`apps/${app}/scripts/deploy.mjs`, ["--ready", "--rehearsal"])).code, 0);
  const other = ready();
  w.edit(other, { name: "rehearsal-3-hg-learn" });
  assert.match((await w.launch(other)).out, /不可以拿來做/);
  assert.deepEqual(w.cloud.log, []);
});

test("停機以前就擋下來：新版傳不上去、少了機密、這台機器打不開正式網站、最前面那一層接不到", async () => {
  const bad: [RegExp, (c: Cloud) => void][] = [
    // 自動檢查用的名字被網域的防護擋下來
    [/打不開 .*login/, (c) => (c.before = (a) => (a.url.href === `${ID}/login` && a.headers["user-agent"] === "hg-deploy-check" ? { status: 403 } : undefined))],
    [/少了 1 個舊網站在用的設定：MUX_TOKEN/, (c) => (c.drop = "MUX_TOKEN")],
    [/apps\/|Command failed/, (c) => (c.refuse = "versions upload")],
    [/接不到網域/, (c) => (c.before = (a) => (a.url.href.startsWith(`${LEARN}/_hg/`) ? { headers: { "content-type": "text/html" }, body: "舊網站" } : undefined))],
    [/hg-chat 的 x 已經有 1 筆資料了/, (c) => c.dbOf("hg-chat").db.exec("CREATE TABLE x (y); INSERT INTO x VALUES (1)")],
  ];
  for (const [why, spoil] of bad) {
    const dir = w.fresh();
    spoil(w.cloud);
    const r = await w.launch(dir, "--now");
    assert.equal(r.code, 1);
    assert.match(r.out, why);
    assert.match(r.out, /還沒有停機，舊網站照常/);
    assert.equal(state(w.cloud), "舊舊");
  }
});

test("舊網站的部署指令還能用就不開始：上線以後照舊的說明書部署一次，舊網站就蓋回來了", async () => {
  const dir = w.fresh();
  w.oldDeploy("node scripts/safe-deploy.mjs");
  const r = await w.launch(dir, "--now");
  w.oldDeploy("echo 停用了 && exit 1");
  const off = await w.launch(dir, ...BEFORE);
  w.oldDeploy();
  assert.match(r.out, /舊網站的部署指令還能用[^]*還沒有停機/);
  assert.ok(!off.out.includes("部署指令還能用"));
  assert.equal(state(w.cloud), "舊舊");
});

test("停機到一半程式被切斷：它叫起來的那一支還在寫，不可以再開一個；停掉以後照原本的指令接著做完", async () => {
  const dir = ready();
  let began = () => {};
  const pushing = new Promise<void>((ok) => (began = ok));
  w.hang("tools/move/push.mjs", true);
  w.cloud.tool.set("push.mjs", () => (began(), { code: 1 }));
  const p = w.start("tools/move/launch.mjs", [dir, "--now"]);
  await pushing;
  await new Promise((ok) => setTimeout(ok, 300));
  p.kill("SIGKILL");
  await new Promise((ok) => p.on("exit", ok));
  const busy = await w.launch(dir, "--now");
  assert.notEqual(busy.code, 0);
  const pid = /tools\/move\/push\.mjs（編號 (\d+)）/.exec(busy.out)?.[1];
  assert.ok(pid, busy.out);
  process.kill(Number(pid), "SIGKILL");
  await new Promise((ok) => setTimeout(ok, 100));
  w.hang("tools/move/push.mjs", false);
  w.cloud.tool.clear();
  const r = await w.launch(dir, "--now");
  assert.equal(r.code, 0, r.out);
  assert.match(w.cloud.log[at(/^push/)]!, /--redo/, "放到一半的要先拿掉再放");
  assert.equal(times("hglobal-id → 停機"), 1, "停機不用再做一次");
  assert.equal(state(w.cloud), "開開");
});

test("停機到一半這台機器不見了、GitHub 也連不上：換一台、照原本的指令，從雲端存的進度接下去，照樣開得回來", async () => {
  const dir = ready();
  w.cloud.tool.set("push.mjs", () => ({ code: 1 }));
  const r = await w.launch(dir, "--now");
  assert.match(r.out, /停在「放上去」[^]*網站現在是停機的/);
  assert.equal(state(w.cloud), "關關");
  w.cloud.tool.clear();
  const n = w.cloud.log.length;
  w.github(false);
  const next = await w.launch(w.another(), "--now");
  w.github(true);
  assert.equal(next.code, 0, next.out);
  const more = w.cloud.log.slice(n);
  assert.ok(more.some((x) => /^pull.*--still$/.test(x)), "換好的資料在舊的那台，要再抄一次");
  assert.ok(!more.some((x) => /停機$|試傳|try/.test(x)), `停機以前的不用重來：${more}`);
  assert.equal(state(w.cloud), "開開");
});

test("雲端的進度讀不到：不知道是不是做到一半，先停下來；停機前存不上去也不停機", async () => {
  const dir = ready();
  const broken = (key: RegExp) => (w.cloud.before = (a) => (/\/r2\//.test(a.url.pathname) && key.test(a.url.href) ? { status: 400, body: { success: false } } : undefined));
  broken(/prefix=old-site/);
  assert.match((await w.launch(w.another())).out, /讀不到雲端存的進度/);
  assert.equal(w.cloud.log.length, 0);
  broken(/old-site%2Fmove/);
  const r = await w.launch(dir, "--now");
  assert.match(r.out, /進度沒有存到雲端，先不要停機/);
  assert.equal(state(w.cloud), "舊舊");
  assert.match(r.out, /還沒有停機，舊網站照常/);
});

test("舊網站的背景工作還在寫：不開放；重抄以後才開", async () => {
  const dir = ready();
  w.cloud.tool.set("pull.mjs", (args) => ({ code: args.includes("--same") && args[0] === "learn-v2" ? 1 : 0 }));
  const r = await w.launch(dir, "--now");
  assert.match(r.out, /停在「開會員中心」/);
  assert.equal(state(w.cloud), "關關");
  w.cloud.tool.clear();
  const again = await w.launch(dir, "--again", "抄舊資料");
  assert.equal(again.code, 0, again.out);
  assert.equal(times(/^push/), 2);
  assert.match(w.cloud.log.filter((x) => /^push/.test(x))[1]!, /--redo/);
  assert.equal(state(w.cloud), "開開");
});

test("停機中換回舊網站：程式、排程、路由都回到停機前那一刻；之後同一個指令從頭再來", async () => {
  const dir = ready();
  // 準備好到停機之間，舊網站又更新過一次：要換回的是新的那一版
  const again = w.cloud.updateOld();
  w.cloud.tool.set("push.mjs", () => ({ code: 1 }));
  assert.equal((await w.launch(dir, "--now")).code, 1);
  assert.equal(w.cloud.routes.length, 14);
  const r = await w.launch(dir, "--undo");
  assert.equal(r.code, 0, r.out);
  assert.equal(state(w.cloud), "舊舊");
  assert.equal(w.cloud.live("learn").id, again);
  assert.deepEqual([w.cloud.crons("learn"), w.cloud.crons("hglobal-id")], [["*/10 * * * *", "* * * * *"], ["*/5 * * * *"]]);
  assert.deepEqual(w.cloud.routes, [], "圖片和程式檔回到由舊網站自己回答");
  assert.ok(!readdirSync(dir).some((f) => f.startsWith("undone")), "沒有開放過，不用留新資料");
  assert.match((await w.launch(dir, "--undo")).out, /沒有東西要換回去/);
  w.cloud.tool.clear();
  const next = await w.launch(dir, "--now");
  assert.equal(next.code, 0, next.out);
  assert.equal(state(w.cloud), "開開");
});

test("還沒停機就要換回去：舊網站本來就開著，不可以倒退到「準備」時記的那一版；準備時放的那條路由收掉", async () => {
  const dir = w.fresh();
  assert.equal((await w.launch(dir, "--to", "準備")).code, 0);
  assert.equal(w.cloud.routes.length, 1);
  const now = w.cloud.updateOld();
  const r = await w.launch(dir, "--undo");
  assert.equal(r.code, 0, r.out);
  assert.equal(w.cloud.live("learn").id, now);
  assert.deepEqual([state(w.cloud), w.cloud.routes.length], ["舊舊", 0]);
});

test("開放以後：不可以重抄（會拿掉會員剛寫的）；換回舊網站會先留一份，外面送來的通知改送給舊網站", async () => {
  const dir = ready();
  w.cloud.tool.set("push.mjs", () => {
    // 停機的時候 LINE 送來一則
    w.cloud.answer({ url: new URL(`${LEARN}/api/v2/line/webhook`), method: "POST", headers: {}, body: Buffer.from("一則") });
    return {};
  });
  assert.equal((await w.launch(dir, "--now")).code, 0);
  assert.deepEqual(w.cloud.hooks, ["新 一則"], "停機時收下的，開放後補送一次");
  for (const step of ["停會員中心", "抄舊資料", "放上去"]) assert.match((await w.launch(dir, "--again", step)).out, /會把會員剛寫進去的資料拿掉/);
  assert.equal(times(/^push/), 1);
  // 「馬上換回上一版」：上一版是停機的那一版，不可以換過去
  for (const app of ["learn", "id"]) assert.match((await w.run(`apps/${app}/scripts/deploy.mjs`, ["--back"])).out, /上一版是停機的那一版/);
  assert.equal(state(w.cloud), "開開");
  // 剛開放那幾秒，有的機房還是停機的那一版（會再收成一份新的）：等全部開了才送，只送到一次
  const held = () => [...w.cloud.files.keys()].filter((k) => k.includes("closed-hooks"));
  w.cloud.files.set("hg-learn-files/closed-hooks/8", JSON.stringify({ path: "/api/v2/line/webhook", headers: {}, body: "兩則" }));
  w.cloud.point("learn", "停機");
  w.cloud.lag = 8;
  w.cloud.point("learn", "開放");
  assert.match((await w.run("apps/learn/scripts/replay.mjs", [])).out, /補送了 1 次，全部處理好了/);
  assert.deepEqual([w.cloud.hooks, held()], [["新 一則", "新 兩則"], []]);
  w.cloud.lag = 0;
  w.cloud.files.set("hg-learn-files/closed-hooks/9", JSON.stringify({ path: "/api/v2/line/webhook", headers: {}, body: "又一則" }));
  const r = await w.launch(dir, "--undo");
  assert.equal(r.code, 0, r.out);
  const kept = readdirSync(dir).find((f) => f.startsWith("undone"))!;
  assert.equal(readdirSync(join(dir, kept)).length, 6, "開放那段時間的六個新資料庫都留一份");
  assert.deepEqual(w.cloud.hooks, ["新 一則", "新 兩則", "舊 /api/v2/line/webhook"]);
  assert.equal(state(w.cloud), "舊舊");
});

test("最後一段才失敗（網站其實已經開了）：照開了的算，補完剩下的就好", async () => {
  const dir = ready();
  w.cloud.tool.set("files/copy.mjs", () => ((w.cloud.refuse = "deploy"), {}));
  // 會員中心開放時不可以被擋：只擋行動大學最前面那一層
  w.cloud.refuseFor = "learn-edge";
  const r = await w.launch(dir, "--now");
  assert.match(r.out, /停在「開行動大學」[^]*新網站已經開著/);
  assert.match((await w.launch(dir, "--again", "抄舊資料")).out, /新網站已經開放了/);
  w.cloud.refuse = "";
  const next = await w.launch(dir);
  assert.equal(next.code, 0, next.out);
  assert.equal(times(/^push/), 1);
});

test("只有會員中心開過也算開過：再放一次資料以前先留一份；要重抄得從停會員中心開始", async () => {
  const dir = ready();
  w.cloud.before = (a) => (a.url.pathname === "/api/v3/reels/feed" && w.cloud.live("hglobal-id").vars["CLOSED"] === "0" ? { body: { items: [] } } : undefined);
  const r = await w.launch(dir, "--now");
  assert.match(r.out, /短影音：一支都沒有[^]*停在「開行動大學」[^]*網站現在是停機的/);
  assert.equal(state(w.cloud), "開關");
  assert.match((await w.launch(dir, "--again", "放上去")).out, /--again 停會員中心/);
  w.cloud.before = null;
  const next = await w.launch(dir, "--again", "停會員中心");
  assert.equal(next.code, 0, next.out);
  assert.ok(readdirSync(dir).some((f) => f.startsWith("undone")));
  assert.equal(state(w.cloud), "開開");
});

test("準備好以後放太久、或程式又換了一版：重新檢查、重新試搬才停機", async () => {
  const dir = ready();
  const old = new Date(Date.now() - 7 * 3600_000).toISOString();
  w.edit(dir, { done: { 準備: old, 試搬: old, 試開舊網址: old, 檔案先抄: old } });
  assert.match((await w.launch(dir, "--now")).out, /--again 試搬 --to 檔案先抄[^]*還沒有停機/);
  assert.equal(state(w.cloud), "舊舊");
  w.commit("又改了一點");
  const n = w.cloud.log.length;
  const r = await w.launch(dir, ...BEFORE);
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, /程式換了一版/);
  assert.ok(w.cloud.log.slice(n).some((x) => /試傳/.test(x)));
  assert.ok(existsSync(join(dir, "try/new/hg-learn.sqlite")));
});
