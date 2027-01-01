/**
 * 打包前台：
 *   npm run build -w @hg/app            → apps/learn/dist（伺服器直接用）
 *   npm run build -w @hg/app -- --out <資料夾> --dev
 *
 * 產生：App 的程式檔（_expo/）、圖片（assets/）、public/ 的東西、舞台（_hg/、sw.js）、shell.json（伺服器畫頁面要的一切，
 * 格式見 apps/learn/src/shell/types.ts；app.pages＝哪個網址要先下載哪些檔）。
 * 第一包超過上限就失敗：手機第一次打開會變慢，要找出是誰把東西拉進來，不是把上限調高。
 */
import { execFileSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { basename, dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";
import { buildStage } from "../stage/build.mjs";
import { fold } from "./fold.mjs";
import { kindsMap, pagesMap, skinsMap } from "./pages-map.mjs";
import { STAGE_SKINS } from "../../../packages/skins/stage.ts";
import { HELPERS, slim, SLIM_KEY } from "./slim.mjs";

const HERE = fileURLToPath(new URL("../", import.meta.url));
const LIMIT_KB = 220;
const args = process.argv.slice(2);
const opt = (n) => (args.includes(n) ? args[args.indexOf(n) + 1] : undefined);

const sha = () => {
  try {
    return execFileSync("git", ["rev-parse", "HEAD"], { cwd: HERE, encoding: "utf8" }).trim();
  } catch {
    return "dev";
  }
};
const walk = (dir) => readdirSync(dir, { withFileTypes: true }).flatMap((f) => (f.isDirectory() ? walk(join(dir, f.name)) : [join(dir, f.name)]));
const gz = (file) => gzipSync(readFileSync(file), { level: 9 }).length / 1024;
/**
 * 程式檔的名字整理一下，回傳「把舊名字換成新名字」的函式：
 * - 內容編號縮成 10 碼、共用檔（__shared-…）只叫 s：第一包裡列著每一頁的檔名，編號是亂碼、壓不小，頁面一多就佔掉好幾 KB。
 * - 括號、連續的點拿掉（[...path]-編號.js → path-編號.js）：Cloudflare 遇到括號會先轉一次址，多等一趟；連續的點存不進雲端空間。
 * - 入口檔叫 entry-編號.js：還開著舊版網站的手機，靠這個名字發現有新版（apps/mobile 的 update-notice）。
 */
/** 內容編號：打包後又改過內容的話，把改法的編號（key；每個檔不一樣就給函式）也算進去。 */
const short = (id, key) => (key ? createHash("sha1").update(id + key).digest("hex") : id).slice(0, 10);
export function tidyNames(files, entry, key = "") {
  const to = new Map();
  for (const f of files) {
    const m = /^(.*)-([0-9a-f]{32})\.(\w+)$/.exec(basename(f));
    if (!m) continue;
    const name = f === entry ? "entry" : m[1].replace(/^__shared-[0-9a-f]+$/, "s").replace(/[^\w.-]+/g, "").replace(/\.{2,}/g, "") || "x";
    to.set(basename(f), `${name}-${m[3] === "js" ? short(m[2], typeof key === "function" ? key(f) : key) : short(m[2])}.${m[3]}`);
  }
  if (new Set(to.values()).size !== to.size) throw new Error("兩個程式檔整理完變成同一個名字：把內容編號留長一點");
  const re = /[^\s"'`/\\]+-[0-9a-f]{32}\.\w+/g;
  return (text) => text.replace(re, (x) => to.get(x) ?? x);
}

export async function build({ out = join(HERE, "../learn/dist"), v = sha(), minify = true, limit = LIMIT_KB, quiet = false } = {}) {
  const tmp = join(HERE, ".expo/export");
  rmSync(tmp, { recursive: true, force: true });
  const log = execFileSync("npx", ["expo", "export", "--platform", "web", "--output-dir", tmp, ...(minify ? [] : ["--dev"])], { cwd: HERE, encoding: "utf8", stdio: ["ignore", "pipe", "inherit"], env: { ...process.env, CI: "1", EXPO_NO_TELEMETRY: "1" } });
  if (!quiet) console.log(log.split("\n").filter((l) => /warning|error/i.test(l)).join("\n"));
  const html = readFileSync(join(tmp, "index.html"), "utf8");
  const js = [...html.matchAll(/<script src="([^"]+)"/g)].map((m) => m[1]);
  const css = [...html.matchAll(/<link rel="stylesheet" href="([^"]+)"/g)].map((m) => m[1]);
  if (!js.length) throw new Error("打包結果裡找不到入口檔");

  rmSync(out, { recursive: true, force: true });
  mkdirSync(out, { recursive: true });
  const files = walk(tmp).map((f) => relative(tmp, f));
  const entry = js.at(-1).slice(1);
  const isJs = (name) => /^_expo\/.+\.js$/.test(name);
  // 常常一起用的小程式檔併成幾包：一頁要抓的檔從幾十個變十幾個。
  const code = fold(new Map(files.filter(isJs).map((f) => [f, readFileSync(join(tmp, f), "utf8")])), entry);
  const key = (name) => (minify ? SLIM_KEY : "") + code.reach(name);
  const tidy = tidyNames([...code.files.keys(), ...files.filter((f) => f.startsWith("_expo/static/") && !isJs(f))], entry, key);
  const place = (name) => {
    const to = join(out, tidy(name));
    mkdirSync(dirname(to), { recursive: true });
    return to;
  };
  for (const [name, raw] of code.files) {
    const text = tidy(raw);
    writeFileSync(place(name), minify ? (`/${name}` === js[0] ? HELPERS : "") + slim(text) : text);
  }
  for (const name of files) if (!isJs(name) && !/^(index\.html|metadata\.json)$/.test(name) && !name.endsWith(".map")) cpSync(join(tmp, name), place(name));
  const kb = js.reduce((n, f) => n + gz(join(out, tidy(f))), 0);
  if (minify && kb > limit) throw new Error(`第一次下載太大：${kb.toFixed(1)} KB，上限 ${limit} KB。用 npm run size -w @hg/app 看是誰變大。`);
  const chunks = [...code.files].filter(([f]) => f !== entry).map(([, text]) => text);
  const pages = pagesMap(code.files.get(entry), chunks).map(([re, list]) => [re, list.map(tidy)]);
  const kinds = Object.fromEntries(Object.entries(kindsMap(chunks)).map(([k, list]) => [k, list.map(tidy)]));
  /** 哪幾款的資料夾裡有這個檔。 */
  const having = (file) => Object.keys(STAGE_SKINS).filter((id) => existsSync(new URL(`../../../packages/skins/${id}/${file}`, import.meta.url)));
  const skins = Object.fromEntries(Object.entries(skinsMap(code.files.get(entry), chunks, Object.keys(STAGE_SKINS), having("app"), having("spec.ts"))).map(([k, list]) => [k, list.map(tidy)]));
  const stage = await buildStage({ out, v, minify, app: { js: js.map(tidy), css: css.map(tidy), pages, kinds, skins } });
  const all = walk(out);
  const total = all.reduce((n, f) => n + statSync(f).size, 0) / 1024 / 1024;
  return { v, js: js.map(tidy), css: css.map(tidy), pages, stage, firstKb: kb, files: all.length, totalMb: total };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const r = await build({ ...(opt("--out") ? { out: opt("--out") } : {}), minify: !args.includes("--dev") });
  console.log(`打包完成：${r.files} 個檔、共 ${r.totalMb.toFixed(1)} MB；第一次下載 ${r.firstKb.toFixed(1)} KB（上限 ${LIMIT_KB} KB）`);
  for (const [k, n] of Object.entries(r.stage.sizes ?? {})) console.log(`  ${k}：${n}`);
}
