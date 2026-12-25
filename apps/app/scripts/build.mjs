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
import { cpSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";
import { buildStage } from "../stage/build.mjs";
import { pagesMap } from "./pages-map.mjs";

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

export async function build({ out = join(HERE, "../learn/dist"), v = sha(), minify = true, limit = LIMIT_KB, quiet = false } = {}) {
  const tmp = join(HERE, ".expo/export");
  rmSync(tmp, { recursive: true, force: true });
  const log = execFileSync("npx", ["expo", "export", "--platform", "web", "--output-dir", tmp, ...(minify ? [] : ["--dev"])], { cwd: HERE, encoding: "utf8", stdio: ["ignore", "pipe", "inherit"], env: { ...process.env, CI: "1", EXPO_NO_TELEMETRY: "1" } });
  if (!quiet) console.log(log.split("\n").filter((l) => /warning|error/i.test(l)).join("\n"));
  const html = readFileSync(join(tmp, "index.html"), "utf8");
  const js = [...html.matchAll(/<script src="([^"]+)"/g)].map((m) => m[1]);
  const css = [...html.matchAll(/<link rel="stylesheet" href="([^"]+)"/g)].map((m) => m[1]);
  if (!js.length) throw new Error("打包結果裡找不到入口檔");
  const kb = js.reduce((n, f) => n + gz(join(tmp, f)), 0);
  if (minify && kb > limit) throw new Error(`第一次下載太大：${kb.toFixed(1)} KB，上限 ${limit} KB。用 npm run size -w @hg/app 看是誰變大。`);

  rmSync(out, { recursive: true, force: true });
  mkdirSync(out, { recursive: true });
  for (const f of walk(tmp)) {
    const name = relative(tmp, f);
    if (/^(index\.html|metadata\.json)$/.test(name) || name.endsWith(".map")) continue;
    mkdirSync(dirname(join(out, name)), { recursive: true });
    cpSync(f, join(out, name));
  }
  const pages = pagesMap(readFileSync(join(tmp, js.at(-1)), "utf8"));
  const stage = await buildStage({ out, v, minify, app: { js, css, pages } });
  const all = walk(out);
  const total = all.reduce((n, f) => n + statSync(f).size, 0) / 1024 / 1024;
  return { v, js, css, pages, stage, firstKb: kb, files: all.length, totalMb: total };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const r = await build({ ...(opt("--out") ? { out: opt("--out") } : {}), minify: !args.includes("--dev") });
  console.log(`打包完成：${r.files} 個檔、共 ${r.totalMb.toFixed(1)} MB；第一次下載 ${r.firstKb.toFixed(1)} KB（上限 ${LIMIT_KB} KB）`);
  for (const [k, n] of Object.entries(r.stage.sizes ?? {})) console.log(`  ${k}：${n}`);
}
