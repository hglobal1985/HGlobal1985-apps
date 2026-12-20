// 打包「App 內看 Word／PowerPoint」的元件 → apps/launch/big-static/office/office-<版本號>.min.mjs
// 檔名帶版本號（杜杜龍 2026-12-18）：這個檔放在雲端檔案區，正式站和預覽版共用同一份；
// 如果每次都蓋掉同一個檔名，還在預覽版試的改動會直接跑到正式站。所以每次改 office-frame/ 都要：
//   a. 把下面的 VER 加 1（舊檔留著，還開著舊版頁面的人才不會壞掉）
//   b. 把 apps/mobile/src/features/locker/office-view.web.tsx 的 OFFICE_VER 改成同一個數字
// 打包步驟：
//   1. 在任一個暫存資料夾：npm i docx-preview@0.4.1 jszip@3.10.1 esbuild（簡報是自己寫的 office-frame/pptx-render.mjs，不用套件）
//   2. NODE_PATH=那個資料夾/node_modules node apps/launch/scripts/build-office-frame.mjs
//   3. node apps/launch/scripts/upload-big-static.mjs office/
import { createRequire } from "node:module";
const require = createRequire(`${process.env.NODE_PATH ?? process.cwd()}/`);
const esbuild = require("esbuild");
const VER = 5;
await esbuild.build({
  entryPoints: [new URL("./office-frame/frame.mjs", import.meta.url).pathname],
  outfile: new URL(`../big-static/office/office-${VER}.min.mjs`, import.meta.url).pathname,
  bundle: true,
  minify: true,
  format: "esm",
  target: "es2020",
  legalComments: "none",
  nodePaths: [process.env.NODE_PATH ?? ""],
});
console.log(`✓ 已打包 office-${VER}.min.mjs（記得 office-view.web.tsx 的 OFFICE_VER 也要是 ${VER}）`);
