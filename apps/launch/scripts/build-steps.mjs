// 套件齊全檢查（杜杜龍 2026-11-21：邀請按鈕壞掉，因為雲端環境沒裝到新加的 qrcode-generator，打包照樣成功、到使用者手機才當掉）。
// package.json 列的每個套件都要真的裝在 node_modules；缺了就先自動 npm install，還缺就停下來，不可以帶著缺的套件部署。
// 正式部署（safe-deploy.mjs）與預覽版（preview-deploy.mjs）共用。
import { existsSync, readFileSync } from "node:fs";
import { die, run } from "../../../packages/server-shared/deploy/guard.mjs";
const missingDeps = () => {
  const out = [];
  for (const pkg of ["../../mobile/package.json", "../package.json", "../../../package.json"]) {
    const url = new URL(pkg, import.meta.url);
    if (!existsSync(url)) continue;
    const j = JSON.parse(readFileSync(url, "utf8"));
    for (const name of Object.keys({ ...j.dependencies, ...j.devDependencies })) {
      if (name.startsWith("@learn/")) continue;
      const found = [`../../../node_modules/${name}/package.json`, `../../mobile/node_modules/${name}/package.json`, `../node_modules/${name}/package.json`].some((p) => existsSync(new URL(p, import.meta.url)));
      if (!found) out.push(name);
    }
  }
  return out;
};
export function ensureDeps() {
  if (!missingDeps().length) return;
  console.warn(`⚠️ 缺少套件：${missingDeps().join("、")}，自動執行 npm install…`);
  run("npm install");
  const still = missingDeps();
  if (still.length) die(`套件還是缺：${still.join("、")}。不可以帶著缺的套件部署，請檢查 package.json 與網路。`);
}

/** 打包：至尊／超派模式同步檢查（杜杜龍 2026-11-24）→ 網頁打包 → 嵌入 Worker。 */
export function buildAll() {
  ensureDeps();
  run(`node ${new URL("../../mobile/scripts/check-mode-parity.mjs", import.meta.url).pathname}`);
  run("npm run build:web -w @learn/mobile");
  run("npm run embed");
}

/** 共用 KV（SHARED）的命名空間與「目前的預覽版」鍵（preview.ts）。 */
export const SHARED_KV = "0287ee74946943298b5a7b7885930829";
export const PREVIEW_KEY = "learn:preview";
