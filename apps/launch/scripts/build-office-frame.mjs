// 打包「App 內看 Word／PowerPoint」的元件 → apps/launch/big-static/office/office.min.mjs
// 平常不用跑；要更新套件版本時：
//   1. 在任一個暫存資料夾：npm i docx-preview@0.4.1 jszip@3.10.1 esbuild（簡報是自己寫的 office-frame/pptx-render.mjs，不用套件）
//   2. NODE_PATH=那個資料夾/node_modules node apps/launch/scripts/build-office-frame.mjs
//   3. node apps/launch/scripts/upload-big-static.mjs office/
import { createRequire } from "node:module";
const require = createRequire(`${process.env.NODE_PATH ?? process.cwd()}/`);
const esbuild = require("esbuild");
await esbuild.build({
  entryPoints: [new URL("./office-frame/frame.mjs", import.meta.url).pathname],
  outfile: new URL("../big-static/office/office.min.mjs", import.meta.url).pathname,
  bundle: true,
  minify: true,
  format: "esm",
  target: "es2020",
  legalComments: "none",
  nodePaths: [process.env.NODE_PATH ?? ""],
});
console.log("✓ 已打包 office.min.mjs");
