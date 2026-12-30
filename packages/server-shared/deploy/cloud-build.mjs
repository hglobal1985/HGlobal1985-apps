/**
 * 請 Cloudflare 自己部署（Workers Builds）：開發的環境連不到 Cloudflare、或沒有部署金鑰時用。
 * Cloudflare 的機器從 GitHub 抓程式，跑的還是原本那兩個部署指令：檢查、先試新版、壞了換回上一版，一樣都沒有少。
 * 這支程式只準備環境，不自己上傳。設定放在 Cloudflare 的「learn-deploy」：一支空的程式，只用來放「連到 GitHub」這個設定，會員用不到。
 *
 * 建置變數 HG_BUILD 決定做什麼（沒寫＝check，什麼都不會改到）：
 *   check   看環境、金鑰的權限、真的瀏覽器開不開得起來
 *   look    打包以後用真的瀏覽器看 HG_PAGES 那幾頁（手機、平板、電腦），畫面印在紀錄裡
 *   smooth  短影音順不順的考試（畫面改過、還沒考過的時候）；過了把要記進 seal.json 的那一段印在紀錄裡，抄回去一起提交
 *   id      npm run deploy -w @hg/id
 *   learn   npm run deploy -w @hg/learn
 *
 * 踩過的坑：Cloudflare 會用 WRANGLER_CI_OVERRIDE_NAME 把每一次上傳都改成「連著 GitHub 的那一支」的名字。
 * 這裡一次要換好幾支，每一支的名字以自己的設定檔為準，所以要先拿掉。
 * 建置機器沒有管理員權限，瀏覽器要用的系統元件不能直接裝：從 Ubuntu 官方下載，解開放在自己的資料夾（browserParts）。
 */
import { execFileSync, spawn, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { die, sh } from "./guard.mjs";

/** 和每晚總檢查（.github/workflows/checks.yml）用同一版。 */
const PLAYWRIGHT = "playwright@1.63.0";
const ROOT = fileURLToPath(new URL("../../..", import.meta.url));
/** 看哪幾種大小：HG_SIZES 沒寫就三種都看。 */
const SIZES = (process.env.HG_SIZES || "phone pad desk").split(" ").filter(Boolean);

/** 給部署指令用的環境：拿掉會改名字的變數；標明是全新取出的程式（guard.mjs 的 DEPLOY_CI）。 */
export function deployEnv(env, modules) {
  const out = { ...env, DEPLOY_CI: "1", NODE_PATH: modules };
  delete out.WRANGLER_CI_OVERRIDE_NAME;
  delete out.WRANGLER_CI_MATCH_TAG;
  return out;
}
/** 要做哪一件：不認得的字一律停下來，不可以猜。 */
export function jobOf(env) {
  const job = env.HG_BUILD || "check";
  if (!["check", "look", "smooth", "id", "learn"].includes(job)) throw new Error(`HG_BUILD 不認得「${job}」，只能是 check、look、smooth、id、learn`);
  return job;
}

const go = (cmd, args, env) => {
  const { status } = spawnSync(cmd, args, { cwd: ROOT, stdio: "inherit", env });
  if (status !== 0) process.exit(status ?? 1);
};

/** Playwright 說還缺哪些系統元件（install-deps --dry-run）：每行一個；都有了是空的。 */
export function partsOf(said) {
  if (said.includes("All system dependencies are installed")) return [];
  const list = /Missing system dependencies \(\d+\):\n((?: {2}\S+(?:\n|$))+)/.exec(said)?.[1].trim().split(/\s+/);
  if (!list) throw new Error(`看不懂 Playwright 還缺哪些系統元件：${said.slice(0, 300)}`);
  return list;
}
/** 把瀏覽器要用的系統元件（和 more 寫的其他程式）放進自己的資料夾，回傳找得到它們的環境。機器上已經有的不會再抓。 */
function browserParts(env, cli, more = []) {
  const at = mkdtempSync(join(tmpdir(), "parts-"));
  for (const d of ["lists/partial", "debs/partial", "root"]) mkdirSync(join(at, d), { recursive: true });
  // apt 的清單和下載的檔放自己的資料夾；Playwright 自己叫 apt 時也要看同一份，所以用設定檔。
  const conf = join(at, "apt.conf");
  writeFileSync(conf, `Dir::State::lists "${at}/lists";\nDir::Cache::archives "${at}/debs";\nDir::Cache::pkgcache "";\nDir::Cache::srcpkgcache "";\nDebug::NoLocking "1";\n`);
  const mine = { ...env, APT_CONFIG: conf };
  go("apt-get", ["-qq", "update"], mine);
  // 有缺的時候它會回 1，不是出錯。
  const { stdout, stderr } = spawnSync(process.execPath, [cli, "install-deps", "--dry-run", "chromium"], { encoding: "utf8", env: mine });
  const parts = [...partsOf(`${stdout}${stderr}`), ...more];
  if (!parts.length) return env;
  go("apt-get", ["-qq", "install", "-y", "--no-install-recommends", "--download-only", ...parts], mine);
  const root = join(at, "root");
  const debs = readdirSync(join(at, "debs")).filter((f) => f.endsWith(".deb"));
  for (const f of debs) go("dpkg", ["-x", join(at, "debs", f), root], env);
  console.log(`✓ 系統元件 ${debs.length} 個`);
  // 後面三個是 ffmpeg 用的：正式安裝時系統會幫忙連過去，只解開的要自己指。
  const libs = ["usr/lib/x86_64-linux-gnu", "lib/x86_64-linux-gnu", "usr/lib/x86_64-linux-gnu/blas", "usr/lib/x86_64-linux-gnu/lapack", "usr/lib/x86_64-linux-gnu/pulseaudio"].map((d) => join(root, d));
  // 中文字型也在裡面：畫面檢查要看得到真的字。
  const fonts = join(at, "fonts.conf");
  writeFileSync(fonts, `<?xml version="1.0"?><!DOCTYPE fontconfig SYSTEM "fonts.dtd"><fontconfig><dir>/usr/share/fonts</dir><dir>${root}/usr/share/fonts</dir><cachedir>${at}/font-cache</cachedir></fontconfig>`);
  return { ...env, PATH: `${env.PATH}:${join(root, "usr/bin")}`, LD_LIBRARY_PATH: [...libs, env.LD_LIBRARY_PATH].filter(Boolean).join(":"), FONTCONFIG_FILE: fonts };
}

/** 只問、不改：部署會用到的每一種東西，這把金鑰看不看得到。 */
async function permissions(env) {
  const at = `/accounts/${env.CLOUDFLARE_ACCOUNT_ID}`;
  const asks = { "程式": `${at}/workers/scripts`, "資料庫": `${at}/d1/database`, "檔案桶": `${at}/r2/buckets`, "KV": `${at}/storage/kv/namespaces`, "佇列": `${at}/queues`, "網域": "/zones?name=hglobal1985.com" };
  const bad = [];
  for (const [name, path] of Object.entries(asks)) {
    const res = await fetch(`https://api.cloudflare.com/client/v4${path}`, { headers: { authorization: `Bearer ${env.CLOUDFLARE_API_TOKEN}` }, signal: AbortSignal.timeout(20_000) });
    const ok = res.ok && (await res.json()).success;
    console.log(`${ok ? "✓" : "✗"} ${name}`);
    if (!ok) bad.push(name);
  }
  if (bad.length) die(`金鑰看不到：${bad.join("、")}。請在 Cloudflare 的「API 權杖」幫它加上權限。`);
}

/** 用示範資料看幾頁：跑版會直接列出來（tools/look/run.mjs），畫面縮小印在紀錄裡給開發的人看。 */
async function look(env) {
  const pages = (env.HG_PAGES || "/home").split(" ").filter(Boolean);
  go("npm", ["run", "build", "-w", "@hg/app"], env);
  const site = spawn(process.execPath, ["--no-warnings", "apps/learn/dev/serve.mjs", "--port", "8802", "--no-live"], { cwd: ROOT, env, stdio: "ignore" });
  let wrong = 0;
  try {
    for (let i = 0; !(await fetch("http://localhost:8802/api/v3/version").then((r) => r.ok, () => false)); i++) {
      if (i > 150 || site.exitCode !== null) die("本機網站開不起來");
      await new Promise((ok) => setTimeout(ok, 400));
    }
    const { chromium } = createRequire(join(env.NODE_PATH, "x.js"))("playwright");
    const browser = await chromium.launch();
    for (const size of SIZES) {
      const out = mkdtempSync(join(tmpdir(), `look-${size}-`));
      wrong += spawnSync(process.execPath, ["--no-warnings", "tools/look/run.mjs", "--out", out, "--size", size, ...pages], { cwd: ROOT, stdio: "inherit", env }).status ? 1 : 0;
      for (const f of readdirSync(out).filter((x) => /^\d+\.png$/.test(x)).sort()) await show(browser, `${size} ${pages[Number.parseInt(f, 10) - 1]}`, join(out, f));
    }
    await browser.close();
  } finally {
    site.kill();
  }
  if (wrong) die("有頁面跑版，上面寫了是哪一頁、哪裡。");
}
/** 一張畫面印成好幾行文字：「畫面 名字 第幾行/共幾行 內容」。 */
async function show(browser, name, file) {
  const page = await browser.newPage();
  await page.setContent(`<body style="margin:0"><img style="display:block" src="data:image/png;base64,${readFileSync(file).toString("base64")}">`);
  const text = (await page.locator("img").screenshot({ type: "jpeg", quality: 40 })).toString("base64");
  await page.close();
  const lines = text.match(/.{1,1000}/g) ?? [];
  lines.forEach((l, i) => console.log(`畫面 ${name} ${i + 1}/${lines.length} ${l}`));
}

/** 考短影音順不順。這台機器用完就丟，考過的記錄要印出來才帶得回去。 */
function smooth(env) {
  go(process.execPath, ["--no-warnings", "apps/app/stage/smooth/smooth.mjs"], env);
  console.log(`考過的記錄 ${JSON.stringify(JSON.parse(readFileSync(join(ROOT, "apps/app/stage/smooth/seal.json"), "utf8")).考過)}`);
}

async function main() {
  if (process.env.WORKERS_CI !== "1") die("這支程式只在 Cloudflare 的建置機器上跑。平常請直接用 npm run deploy。");
  const job = jobOf(process.env);
  const modules = execFileSync("npm", ["root", "-g"], { encoding: "utf8" }).trim();
  let env = deployEnv(process.env, modules);
  console.log(`要做：${job}；提交 ${sh("git rev-parse HEAD").slice(0, 7)}；Node ${process.version}`);
  if (!env.CLOUDFLARE_API_TOKEN) die("建置機器上沒有 Cloudflare 金鑰。");
  await permissions(env);
  // 會員中心的部署不用瀏覽器。
  if (job !== "id") {
    go("npm", ["install", "-g", "--no-audit", "--no-fund", PLAYWRIGHT], env);
    const cli = join(modules, "playwright/cli.js");
    go(process.execPath, [cli, "install", "chromium"], env);
    // 考順暢度的示範影片是當場用 ffmpeg 做的。
    env = browserParts(env, cli, job === "smooth" ? ["ffmpeg"] : []);
    Object.assign(process.env, env); // 下面自己開瀏覽器也要找得到
    const b = await createRequire(join(modules, "x.js"))("playwright").chromium.launch();
    console.log(`✓ 瀏覽器 ${b.version()}`);
    await b.close();
  }
  if (job === "look") await look(env);
  if (job === "smooth") smooth(env);
  if (job === "id" || job === "learn") go("npm", ["run", "deploy", "-w", `@hg/${job}`], env);
}
if (process.argv[1] === fileURLToPath(import.meta.url)) await main();
