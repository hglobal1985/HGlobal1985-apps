/**
 * 打包短影音舞台：
 *   node apps/app/stage/build.mjs            → apps/app/stage/dist（自己看、示範伺服器用）
 *   buildStage({ out: "apps/learn/dist" })   → 由 apps/app/scripts/build.mjs 呼叫
 *
 * 產生：
 *   out/_hg/*.js        網址帶內容編號、可以存一年的檔案（單獨的舞台、串流播放程式）
 *   out/sw.js           離線程式
 *   out/shell.json      伺服器先畫的頁面要內嵌的東西（格式見 apps/learn/src/shell/types.ts 的 ShellAssets）
 */
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";
import { build, transform } from "esbuild";
import { CSS } from "./view/all-css.ts";
import { treeSvg } from "./view/tree.ts";

const here = fileURLToPath(new URL("./", import.meta.url));
const need = createRequire(import.meta.url);
const TARGET = ["es2020"]; // iPhone iOS 14 以上、安卓 Chrome 80 以上
const hash = (s) => createHash("sha256").update(s).digest("hex").slice(0, 16);
const kb = (s) => `${(gzipSync(s, { level: 9 }).length / 1024).toFixed(1)} KB`;

async function pack(entry, define = {}, { minify = true, target = TARGET } = {}) {
  const r = await build({ entryPoints: [join(here, entry)], bundle: true, write: false, minify, format: "iife", target, charset: "utf8", legalComments: "none", define, logLevel: "warning" });
  // 內嵌在網頁裡：不可以出現 </script>。
  return r.outputFiles[0].text.trim().replace(/<\/script/gi, "<\\/script");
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
  const css = (await transform(CSS.replace("__TREE__", tree), { loader: "css", minify: true, target: ["safari14", "chrome90"] })).code.trim();
  const [js, alone, head] = await Promise.all([pack("run/main.ts", { __STAGE_CSS__: '""' }, { minify }), pack("run/main.ts", { __STAGE_CSS__: JSON.stringify(css) }, { minify }), pack("run/head.ts")]);
  const hls = save("hls", readFileSync(need.resolve("hls.js/dist/hls.min.js"), "utf8").replace(/\/\/# sourceMappingURL=.*$/m, ""));
  const shell = { v, css, js, frameCss: "", frameJs: "", head, guide: "", stage: save("stage", alone), hls, app };
  writeFileSync(join(out, "shell.json"), JSON.stringify(shell));
  return { ...shell, sizes: { "舞台程式（內嵌）": kb(js), "舞台樣式（內嵌）": kb(css), "開頭小程式（內嵌）": kb(head), "單獨的舞台檔": kb(alone), "串流播放程式": kb(readFileSync(join(out, hls))) } };
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { sizes } = await buildStage({ minify: !process.argv.includes("--dev") });
  console.log("短影音舞台打包完成（壓縮後大小）");
  for (const [k, n] of Object.entries(sizes)) console.log(`  ${k}：${n}`);
  if (!existsSync(join(here, "dist"))) process.exit(1);
}
