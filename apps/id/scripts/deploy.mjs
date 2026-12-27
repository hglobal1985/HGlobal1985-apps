/**
 * 部署會員中心和名冊窗口。
 *   npm run deploy -w @hg/id               正式上線：只准從乾淨、最新的 main
 *   npm run deploy -w @hg/id -- --closed   停機（全部只回「網站正在升級中」）；再部署一次就開放
 *   npm run deploy -w @hg/id -- --back     馬上換回上一版
 *   npm run deploy -w @hg/id -- --ready    只先檢查，不換版（停機搬家前先做，停機時就不用等）
 * --launch 只有搬家的程式（tools/move/launch.mjs）會加：停機以後不再問 GitHub（checked.mjs 的 guardFor）。
 * 加 --rehearsal <編號檔> ＝部署到演練那一套（target.mjs）。
 *
 * 順序：檢查 → 兩個資料庫的改動 → 名冊窗口（App 們等著問）→ 新版先放 0% 流量自己試 → 全部換過去 → 再試一次，不對就自動換回上一版。
 * 隱私權頁和客服頁（apps/legal）寫的是會員資料怎麼用，內容有改才跟著會員中心一起換。
 * 停機時不換名冊窗口（App 們照樣用原本的問人）；搬家途中（--launch）連資料庫都不動：這時候資料正在搬。
 */
import { spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { die, sh } from "../../../packages/server-shared/deploy/guard.mjs";
import { FRESH, checkedBook, guardFor, whyFailed } from "../../learn/scripts/checked.mjs";
import { account, wrangler } from "../../learn/scripts/cloud.mjs";
import { readFlags } from "../../learn/scripts/flags.mjs";
import { SHUT, goBack, migrate, point, running, upload } from "../../learn/scripts/release.mjs";
import { smoke } from "./smoke.mjs";
import { ID, target } from "./target.mjs";

const { has, get } = readFlags(process.argv.slice(2), { on: ["--closed", "--back", "--ready", "--launch", "--force"], file: ["--rehearsal"] });
const SITE = "https://learn.hglobal1985.com";
const seven = (s) => String(s ?? "").slice(0, 7);
const t = await target(get("--rehearsal"));
process.chdir(ID);
const closed = has("--closed");

if (has("--back")) {
  await goBack(t, "會員中心");
  process.exit(0);
}
if (t.dbs.some((d) => /^0{8}-/.test(d.database_id))) die("wrangler.jsonc 的 database_id 還沒有換成真的資料庫編號。");
const head = await commit();
const book = checkedBook(ID, head);
if (book.has("check", has("--ready") ? FRESH : undefined)) console.log("剛剛檢查過了");
else {
  await check();
  book.mark("check");
}
if (has("--ready")) process.exit(0);
if (!closed || !has("--launch")) await migrate(t);
if (!closed) wrangler(["deploy", "-c", t.rosterFile]);
// 每次都寫明：後台設定的變數會沿用上一版（keep_vars），沒寫就可能一直停在停機。
const id = upload(t, { SHA: head, CLOSED: closed ? "1" : "0" }, `${closed ? "停機" : "正式版"} ${seven(head)}`, seven(head));
const prev = (await running(t))[0]?.version_id;
await (closed ? close() : goLive());

async function close() {
  await point(t, [[id, 100]], SHUT);
  const bad = await smoke({ ...t, sha: head, closed, tries: 10 });
  if (bad.length) die(`停機了，但有幾個網址不對，請馬上看一下（不可以有 401）：\n  ${bad.join("\n  ")}`);
  console.log("會員中心已停機，全部只回「網站正在升級中」。");
}
async function goLive() {
  if (prev) {
    await point(t, [[prev, 100], [id, 0]], `先試新版 ${seven(head)}`);
    const bad = await smoke({ ...t, version: id, sha: head, tries: 15 });
    if (bad.length) {
      await point(t, [[prev, 100]], "新版沒有通過檢查，沒有上線");
      die(`新版沒有通過檢查，會員用的還是原本那一版：\n  ${bad.join("\n  ")}`);
    }
  }
  await point(t, [[id, 100]], `正式版 ${seven(head)}`);
  wrangler(["triggers", "deploy", "-c", t.file]);
  const bad = await smoke({ ...t, sha: head, tries: 10 });
  if (bad.length && prev) await point(t, [[prev, 100]], "新版上線後檢查不過，自動換回上一版");
  if (bad.length) die(`新版上線後檢查不過，${prev ? "已經自動換回上一版" : "沒有上一版可以換回去"}：\n  ${bad.join("\n  ")}`);
  if (!t.rehearsal) await legalPages();
  console.log(`會員中心已更新到 ${seven(head)}：${t.url}`);
}
/** 隱私權頁、客服頁：線上的和這一版不一樣才換，換完再看一次。 */
async function legalPages() {
  const dir = join(ID, "../legal");
  const same = async () => {
    for (const x of ["privacy", "support"]) if ((await (await fetch(`${SITE}/${x}`, { cache: "no-store" })).text()) !== readFileSync(join(dir, `${x}.html`), "utf8")) return false;
    return true;
  };
  if (await same()) return;
  wrangler(["deploy", "-c", join(dir, "wrangler.jsonc")]);
  for (let i = 0; i < 10; i++) {
    if (await same()) return console.log("隱私權頁和客服頁也換好了。");
    await new Promise((ok) => setTimeout(ok, 3000));
  }
  die("會員中心已經上線，但隱私權頁還是舊的，請看一下。");
}

/** 這次部署的是哪一個提交。 */
async function commit() {
  if (!t.rehearsal) return guardFor(ID, `${t.url}/version`, has("--launch"));
  if (sh("git status --porcelain")) die("有還沒提交的修改。請先提交，才對得上是哪一份程式。");
  account();
  return sh("git rev-parse HEAD");
}
/** 型別和測試同時跑。 */
async function check() {
  const go = (name, cmd) => new Promise((ok, no) => {
    const p = spawn("bash", ["-c", cmd], { cwd: join(ID, "../.."), stdio: ["ignore", "pipe", "pipe"] });
    let out = "";
    for (const s of [p.stdout, p.stderr]) s.on("data", (d) => (out += d));
    p.on("close", (code) => (code ? no(new Error(`${name}沒有通過：\n${whyFailed(out)}`)) : (console.log(`✓ ${name}`), ok())));
  });
  await Promise.all([go("型別", "npx tsc --noEmit -p apps/id"), go("測試", "npm test -w @hg/id")]).catch((e) => die(e.message));
}
