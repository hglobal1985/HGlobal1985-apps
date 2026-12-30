/**
 * 打包短影音舞台：
 *   node apps/app/stage/build.mjs            → apps/app/stage/dist（自己看、示範伺服器用）
 *   buildStage({ out: "apps/learn/dist" })   → 由 apps/app/scripts/build.mjs 呼叫
 *
 * 產生：
 *   out/_hg/*.js        網址帶內容編號、可以存一年的檔案（單獨的舞台、串流播放程式）
 *   out/sw.js           離線程式（out/sw-off.js＝關掉它的版本）
 *   out/shell.json      伺服器先畫的頁面要內嵌的東西（格式見 apps/learn/src/shell/types.ts 的 ShellAssets）
 */
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";
import { build, transform } from "esbuild";
import { iconMap, usedIcons } from "../../../packages/kit/scripts/icons.mjs";
import { TELEGRAM_BOOT } from "../../../packages/server-shared/src/in-app-ua.ts";
import { DOWN_SCRIPTS, offlinePage } from "../../learn/src/shell/down.ts";
import { CSS, ROOT_CSS } from "./view/all-css.ts";
import { NAV_CSS } from "./view/css.ts";
import { FRAME_CSS } from "./view/frame.ts";
import { FILE_ICON } from "../../../packages/shared/src/file-icon.ts";
import { BELL } from "../../../packages/shared/src/title-block.ts";
import { bootEntry } from "../../../packages/skins/boot.mjs";
import { STAGE_SKINS } from "../../../packages/skins/stage.ts";
import { ROW_BOOT } from "./view/stage.ts";
import { treeSvg } from "./view/tree.ts";

const here = fileURLToPath(new URL("./", import.meta.url));
const need = createRequire(import.meta.url);
const TARGET = ["es2020"]; // iPhone iOS 14 以上、安卓 Chrome 80 以上
const hash = (s) => createHash("sha256").update(s).digest("hex").slice(0, 16);
/** 安全設定用的編號：網頁裡只有這幾段程式准許執行。 */
const csp = (s) => `sha256-${createHash("sha256").update(s).digest("base64")}`;
const kb = (s) => `${(gzipSync(s, { level: 9 }).length / 1024).toFixed(1)} KB`;

/** entry＝檔名，或 { contents, resolveDir, loader }（packages/skins/boot.mjs）。 */
async function pack(entry, define = {}, { minify = true, target = TARGET } = {}) {
  const r = await build({ ...(typeof entry === "string" ? { entryPoints: [join(here, entry)] } : { stdin: entry }), bundle: true, write: false, minify, format: "iife", target, charset: "utf8", legalComments: "none", define, logLevel: "warning" });
  // 內嵌在網頁裡：不可以出現 </script>。
  return r.outputFiles[0].text.trim().replace(/<\/script/gi, "<\\/script");
}

/** 佈景的檔案是哪一份：任何一款的長相、文案、圖、聲音改了，這個編號就會變，手機裡存的舊畫面會馬上換新；改別的功能不會變。 */
async function lookFiles() {
  const root = join(here, "../../..");
  const dirs = ["packages/kit/src/skin", "packages/skins"].map((d) => join(root, d));
  const list = dirs.flatMap((d) => readdirSync(d, { recursive: true }).map((f) => join(d, String(f)))).filter((f) => /\.tsx?$/.test(f) && !/\/(tests|node_modules)\/|\/(done|slots)\.ts$/.test(f));
  // 全站的顏色表、先畫的網頁怎麼用這些顏色，也算長相。
  list.push(join(here, "view/tree.ts"), join(root, "packages/kit/src/theme/tokens.ts"));
  // 先壓縮再算：只改註解、排版不算換佈景。
  const code = await Promise.all(list.sort().map(async (f) => (await transform(readFileSync(f, "utf8"), { loader: f.endsWith("x") ? "tsx" : "ts", minify: true, jsx: "preserve" })).code));
  return hash(code.join("\n")).slice(0, 10);
}
export async function buildStage({ out = join(here, "dist"), v = "dev", minify = true, app = { js: [], css: [] } } = {}) {
  rmSync(join(out, "_hg"), { recursive: true, force: true });
  mkdirSync(join(out, "_hg"), { recursive: true });
  const save = (name, code, ext = "js") => {
    const file = `/_hg/${name}-${hash(code)}.${ext}`;
    writeFileSync(join(out, file), code);
    return file;
  };
  const tree = save("tree", treeSvg(), "svg");
  const squeeze = async (s) => (await transform(s, { loader: "css", minify: true, target: ["safari14", "chrome90"] })).code.trim();
  const [css, frameCss] = await Promise.all([squeeze(CSS.replace("__TREE__", tree)), squeeze(ROOT_CSS + NAV_CSS + FRAME_CSS)]);
  const [js, alone, head, frameJs, guide] = await Promise.all([pack("run/main.ts", { __STAGE_CSS__: '""' }, { minify }), pack("run/main.ts", { __STAGE_CSS__: JSON.stringify(css) }, { minify }), pack("run/head.ts"), pack("run/frame.ts"), pack("guide/boot.ts")]);
  // 別款佈景：過節的那幾天，伺服器才會把這些放進網頁（apps/learn/src/shell/fest.ts）。
  const skins = {};
  for (const [id, x] of Object.entries(STAGE_SKINS)) {
    const text = Object.entries(x.files).reduce((t, [name, svg]) => t.replaceAll(`__${name}__`, save(`${id}-${name.toLowerCase()}`, svg, "svg")), x.css);
    skins[id] = { css: await squeeze(text), guide: await pack(bootEntry(id)) };
  }
  const look = await lookFiles();
  const hls = save("hls", readFileSync(need.resolve("hls.js/dist/hls.min.js"), "utf8").replace(/\/\/# sourceMappingURL=.*$/m, ""));
  writeFileSync(join(out, "sw.js"), await pack("../sw/sw.ts", { __OFFLINE__: JSON.stringify(offlinePage()) }, { minify }));
  writeFileSync(join(out, "sw-off.js"), await pack("../sw/off.ts", {}, { minify }));
  const hashes = [head, js, frameJs, guide, ...Object.values(skins).map((x) => x.guide), TELEGRAM_BOOT, ROW_BOOT, ...DOWN_SCRIPTS].map(csp);
  // 先畫的真內容（view/real）用到的圖示；小事、徽章的圖示名稱寫在 packages/shared。
  // 鈴鐺（title-block.ts）、附件（file-icon.ts）的圖名寫在 packages/shared，掃描不到，直接列。
  const icons = iconMap([...usedIcons([join(here, "view/real"), join(here, "../../../packages/shared/src/walk")]), BELL.on, BELL.off, ...Object.values(FILE_ICON).map(([name]) => name)]);
  const shell = { v, css, js, frameCss, frameJs, head, guide, look, skins, hashes, icons, stage: save("stage", alone), hls, app };
  writeFileSync(join(out, "shell.json"), JSON.stringify(shell));
  return { ...shell, sizes: { "舞台程式（內嵌）": kb(js), "舞台樣式（內嵌）": kb(css), "開頭小程式（內嵌）": kb(head), "外框樣式（內嵌）": kb(frameCss), "外框程式（內嵌）": kb(frameJs), "內建瀏覽器那一頁": kb(guide), "單獨的舞台檔": kb(alone), "離線程式": kb(readFileSync(join(out, "sw.js"))), "串流播放程式": kb(readFileSync(join(out, hls))) } };
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { sizes } = await buildStage({ minify: !process.argv.includes("--dev") });
  console.log("短影音舞台打包完成（壓縮後大小）");
  for (const [k, n] of Object.entries(sizes)) console.log(`  ${k}：${n}`);
  if (!existsSync(join(here, "dist"))) process.exit(1);
}
