/**
 * 部署行動大學（docs/new/01-架構.md「怎麼部署」）。
 *   npm run deploy -w @hg/learn                                   正式上線：只准從乾淨、最新的 main
 *   npm run deploy -w @hg/learn -- --preview --note "給杜杜龍看什麼"  預覽版：任何分支都可以，會員看不到
 *   npm run deploy -w @hg/learn -- --back                         馬上換回上一版
 *   npm run deploy -w @hg/learn -- --closed                       停機（整站「網站正在升級中」）；再部署一次就開放
 *   npm run deploy -w @hg/learn -- --ready                        只先檢查、打包、放好程式檔，不換版（停機搬家前先做，停機時就不用等）
 * 加 --no-sw ＝手機上的離線程式先關掉（它有錯、畫面打不開時用；推播照常）；修好以後照常部署一次就恢復。
 * 加 --rehearsal <編號檔> ＝部署到演練那一套（target.mjs）。正式上線也可以加 --note 自己寫這次改了什麼，不寫就用合併的標題。
 * --launch 只有搬家的程式（tools/move/launch.mjs）會加：停機以後不再問 GitHub（checked.mjs 的 guardFor）。
 *
 * 順序：檢查 → 打包 → 按鈕真的按一遍、佈景看一遍（press.mjs）→ 程式檔放好 → 資料庫改動 → 新版先放 0% 流量自己試 → 全部換過去 → 再試一次，不對就自動換回上一版。
 * 踩過的坑：①套件資料夾不可以是捷徑（打包會成功但整站空白）②預覽版存在時不要在 Cloudflare 後台改金鑰（會拿最後上傳的那一版上線）
 * ③新的程式檔要先放好才能換版，不然手機會拿不到 ④資料庫的改動要讓舊版也還能用（換版前後兩版會同時在跑）。
 */
import { spawn } from "node:child_process";
import { existsSync, lstatSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { whyNot } from "../../app/stage/smooth/seal.ts";
import { die, run, sh } from "../../../packages/server-shared/deploy/guard.mjs";
import { FRESH, checkedBook, guardFor, whyFailed } from "./checked.mjs";
import { HERE, account, bucket, cf, wrangler } from "./cloud.mjs";
import { readFlags } from "./flags.mjs";
import { keep, toKeep } from "./keep.mjs";
import { pack } from "./pack.mjs";
import { press } from "./press.mjs";
import { SHUT, goBack, migrate, point, readPreview, running, savePreview, setPreviewRule, upload } from "./release.mjs";
import { shutOk, smoke } from "./smoke.mjs";
import { target } from "./target.mjs";
import { debtText } from "../../../packages/skins/debt.mjs";

const flags = readFlags(process.argv.slice(2), { on: ["--preview", "--back", "--closed", "--ready", "--launch", "--no-sw", "--force"], text: ["--note"], file: ["--rehearsal"] });
const has = flags.has;
const after = flags.get;
const ROOT = join(HERE, "../..");
const t = await target(after("--rehearsal"));
process.chdir(HERE);
const seven = (s) => String(s ?? "").slice(0, 7);
const began = Date.now();
const step = (text) => console.log(`［${Math.round((Date.now() - began) / 1000)} 秒］${text}`);

if (has("--back")) {
  await goBack(t, "");
  process.exit(0);
}

const preview = has("--preview");
const closed = has("--closed");
let head;
if (preview || t.rehearsal) {
  if (sh("git status --porcelain")) die("有還沒提交的修改。請先提交，才對得上是哪一份程式。");
  head = sh("git rev-parse HEAD");
  account();
} else head = await guardFor(HERE, `${t.url}/api/v2/version`, has("--launch"));

// 短影音的播放核心和封存的不一樣、舞台改過還沒考過，就不准上線。預覽版可以：真的要改時，要先放給杜杜龍用真的 iPad 滑。
if (!preview && !closed) {
  const bad = whyNot();
  if (bad) die(bad);
}

const book = checkedBook(HERE, head);
const built = existsSync(join(HERE, "dist/shell.json")) && existsSync(join(HERE, ".generated/front.js"));
const within = has("--ready") ? FRESH : undefined;
if (built && book.has("check", within)) step(`部署 ${seven(head)}：剛剛檢查、打包過了`);
else {
  step(`部署 ${seven(head)}：先檢查、打包`);
  await check();
  book.mark("check");
}
if (built && !preview && book.has(t.bucket, within)) step("程式檔剛剛放好了");
else {
  step("放好程式檔");
  await keep(bucket(t.bucket), toKeep(join(HERE, "dist")), seven(head), { preview });
  if (!preview) book.mark(t.bucket);
}
if (has("--ready")) {
  step("準備好了，還沒有換版");
  process.exit(0);
}
// 搬家途中停機的那一次不動資料庫：資料正在搬。沒做過的改動，開放的那一次部署會做。
if (!closed || !has("--launch")) {
  step("資料庫");
  await migrate(t);
}

const vars = { GIT_SHA: head, CLOSED: closed ? "1" : "0", SW_OFF: has("--no-sw") ? "1" : "0", PREVIEW: preview ? "1" : "0", PREVIEW_BRANCH: "-", PREVIEW_NOTE: "-", PREVIEW_CHANGES: "-", RELEASE_NOTE: "-" };
await (preview ? showPreview() : goLive());

async function goLive() {
  const live = await fetch(`${t.url}/api/v2/version`, { signal: AbortSignal.timeout(8000) }).then((r) => r.json(), () => null);
  const known = live?.sha && ok(`git cat-file -e ${live.sha}^{commit}`);
  vars.RELEASE_NOTE = after("--note") ?? (changes(known ? `${live.sha}..HEAD --first-parent` : "-n 1") || "小修正");
  const prev = (await running(t))[0]?.version_id;
  const pre = prev && !closed ? await keepPreview() : null;
  step("上傳新版（還沒有人用得到）");
  const id = upload(t, vars, `${closed ? "停機" : "正式版"} ${seven(head)}`, seven(head));
  const all = [[id, 100], ...(pre ? [[pre.id, 0]] : [])];
  if (closed) {
    await point(t, [[id, 100]], SHUT);
    step("等每個地方都關好");
    const why = await shutOk({ url: t.url, sha: head });
    if (why) die(`停機的那一版已經換上去，但是還沒有全部關好：${why}\n  再跑一次就會重新確認。還沒關好以前，不可以開始抄舊資料。`);
    console.log("已停機，整站顯示「網站正在升級中」。");
    return;
  }
  const paths = await somePaths();
  if (prev) {
    step("自己先試新版");
    await point(t, [[prev, 100], [id, 0]], `先試新版 ${seven(head)}`);
    const bad = await smoke({ ...t, version: id, sha: head, paths, tries: 15 });
    if (bad.length) {
      await point(t, [[prev, 100], ...(pre ? [[pre.id, 0]] : [])], "新版沒有通過檢查，沒有上線");
      die(`新版沒有通過檢查，會員用的還是原本那一版：\n  ${bad.join("\n  ")}`);
    }
  }
  step("全部換成新版");
  await point(t, all, `正式版 ${seven(head)}`).catch(async (e) => {
    if (!pre) throw e;
    // 預覽版太舊、Cloudflare 已經清掉：不要擋住正式版。
    console.warn("原本的預覽版已經不在了，這次只上正式版（預覽版要重新放一次）。");
    await point(t, [[id, 100]], `正式版 ${seven(head)}`);
    await savePreview(t, null);
  });
  if (!pre) await savePreview(t, null);
  wrangler(["triggers", "deploy", "-c", t.file]);
  wrangler(["deploy", "-c", t.edgeFile]);
  step("換好以後再檢查一次");
  const bad = await smoke({ ...t, sha: head, paths, tries: 10 });
  if (bad.length && prev) {
    await point(t, [[prev, 100], ...(pre ? [[pre.id, 0]] : [])], "新版上線後檢查不過，自動換回上一版");
    die(`新版上線後檢查不過，已經自動換回上一版：\n  ${bad.join("\n  ")}`);
  }
  if (bad.length) die(`上線後檢查不過（沒有上一版可以換回去）：\n  ${bad.join("\n  ")}`);
  console.log(`\n已上線 ${seven(head)}：${t.url}\n這次改了：${vars.RELEASE_NOTE}\n${await debtText()}`);
}

async function showPreview() {
  const branch = sh("git rev-parse --abbrev-ref HEAD");
  const note = after("--note") ?? sh("git log -1 --format=%s");
  const prod = (await running(t))[0]?.version_id;
  if (!prod) die("還沒有正式版，不能放預覽版。");
  const id = upload(t, { ...vars, PREVIEW_BRANCH: branch, PREVIEW_NOTE: note, PREVIEW_CHANGES: changes("origin/main..HEAD --reverse", 30) }, `預覽版：${note}`, "preview");
  await point(t, [[prod, 100], [id, 0]], `正式版 100%＋預覽版 0%（${branch}）`);
  const bad = await smoke({ ...t, version: id, sha: head, tries: 6 });
  if (bad.length) console.warn(`預覽版有幾頁不對，請先看一下：\n  ${bad.join("\n  ")}`);
  await savePreview(t, { id, sha: head, branch, note, at: new Date().toISOString() });
  if (!t.rehearsal) await setPreviewRule(id);
  console.log(`\n預覽版放好了（${seven(head)}，${branch}）：${t.url}/preview`);
}

/** 這個 git 指令有沒有成功。 */
function ok(cmd) {
  try {
    sh(`${cmd} 2>/dev/null`, { cwd: ROOT });
    return true;
  } catch {
    return false;
  }
}

/** 正式版換新時，還沒合併的預覽版原封不動留著；內容已經在 main 裡的（上線了）就收掉。 */
async function keepPreview() {
  const rec = await readPreview(t);
  if (!rec) return null;
  if (ok(`git merge-base --is-ancestor ${rec.sha} HEAD`)) return null;
  // 壓成一個提交合併的，提交不在歷史裡：把預覽版的修改反過來套看看，套得上＝內容都已經在 main。
  if (rec.branch) ok(`git fetch -q origin ${rec.branch}`);
  if (ok(`b=$(git merge-base ${rec.sha} HEAD) && git diff --binary $b ${rec.sha} | git apply --reverse --check`)) return null;
  // 放過預覽以後又改過才合併的，上面那樣比不出來：看之後合併的每一個 PR，裡面有沒有包含預覽的那個提交。
  for (const n of mergedAfter(rec.sha)) if (ok(`git fetch -q origin refs/pull/${n}/head && git merge-base --is-ancestor ${rec.sha} FETCH_HEAD`)) return null;
  console.log(`還沒上線的預覽版（${rec.branch}）繼續留著。`);
  return rec;
}

/** 預覽版分出來以後，合併進來的 PR 編號（標題最後的「(#123)」），最近的二十個。 */
function mergedAfter(sha) {
  if (!ok(`git merge-base ${sha} HEAD`)) return [];
  return [...sh(`git log --format=%s -20 $(git merge-base ${sha} HEAD)..HEAD`).matchAll(/\(#(\d+)\)$/gm)].map((m) => m[1]);
}

/** 這段提交的標題，用「｜」隔開（給「換回上一版」那一頁和預覽版的橫幅看）。 */
function changes(range, max = 12) {
  const list = sh(`git log ${range} --no-merges --format=%s`).split("\n");
  return [...new Set(list.map((x) => x.replace(/\s*\(#\d+\)$/, "").replace(/｜/g, "|").trim()).filter(Boolean))].slice(0, max).map((x) => x.slice(0, 80)).join("｜");
}

/** 各挑一個真的網址來試：一門課、一個系列、一個中心。 */
async function somePaths() {
  const db = t.dbs.find((d) => d.binding === "DB").database_id;
  const sql = `SELECT (SELECT '/course/' || id FROM courses WHERE status = 'published' AND kind = 'course' ORDER BY no LIMIT 1) AS a, (SELECT '/series/' || id FROM series ORDER BY pos LIMIT 1) AS b`;
  const r = await cf(`/accounts/${account()}/d1/database/${db}/query`, { method: "POST", body: { sql } }).then((x) => x.result[0].results[0], () => null);
  return [r?.a, r?.b].filter(Boolean);
}

/** 套件齊全、型別、測試（含「更新不登出」）、打包。型別和測試同時跑。 */
async function check() {
  for (const p of ["node_modules", "apps/app/node_modules", "apps/learn/node_modules"]) {
    const at = join(ROOT, p);
    if (existsSync(at) && lstatSync(at).isSymbolicLink()) die(`${p} 是捷徑。打包會找不到頁面、整站空白。請在這個資料夾直接 npm install。`);
  }
  const lost = () => ["package.json", "apps/app/package.json", "apps/learn/package.json", "packages/kit/package.json"].flatMap((f) => {
    const j = JSON.parse(readFileSync(join(ROOT, f), "utf8"));
    return Object.keys({ ...j.dependencies, ...j.devDependencies }).filter((n) => ![join(ROOT, "node_modules", n), join(ROOT, f, "../node_modules", n)].some((d) => existsSync(join(d, "package.json"))));
  });
  if (lost().length) run("npm install --prefix ../..");
  if (lost().length) die(`套件還是缺：${lost().join("、")}`);
  const go = (name, cmd) => new Promise((ok, no) => {
    const p = spawn("bash", ["-c", cmd], { cwd: ROOT, stdio: ["ignore", "pipe", "pipe"] });
    let out = "";
    for (const s of [p.stdout, p.stderr]) s.on("data", (d) => (out += d));
    p.on("close", (code) => (code ? no(new Error(`${name}沒有通過：\n${whyFailed(out)}`)) : (console.log(`✓ ${name}`), ok())));
  });
  try {
    await Promise.all([go("型別", "npx tsc --noEmit -p apps/learn && npx tsc --noEmit -p apps/app"), go("測試", "npm test -w @hg/learn"), go("打包", "npm run build -w @hg/app")]);
  } catch (e) {
    die(e.message);
  }
  pack();
  // 佈景只看線上現在這一款和經典校園，其他的每晚總檢查會看；問不到就只看經典校園。
  const now = await fetch(`${t.url}/api/v3/skins/now`, { signal: AbortSignal.timeout(8000) }).then((r) => r.json()).then((x) => (x.data ?? x).now?.skin, () => null);
  const why = await press(ROOT, { skins: [...new Set(["classic", ...(now ? [now] : [])])] });
  if (why) die(why);
  console.log("✓ 按鈕真的按一遍、佈景真的看一遍");
}
