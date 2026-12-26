/**
 * 打包好的前台裡，一定要和程式同一版的幾個檔（shell.json、sw.js、sw-off.js、加到主畫面的設定檔）→ .generated/front.js，包進伺服器程式。
 * 其他的（程式檔、字型、圖示）由 keep.mjs 放進檔案桶。用法：node scripts/pack.mjs（部署腳本會自己叫）。
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = fileURLToPath(new URL("..", import.meta.url));
const FILES = ["shell.json", "sw.js", "sw-off.js", "manifest.webmanifest"];

export function pack(dist = join(HERE, "dist"), out = join(HERE, ".generated/front.js")) {
  const lost = FILES.filter((f) => !existsSync(join(dist, f)));
  if (lost.length) throw new Error(`前台還沒打包好，少了 ${lost.join("、")}。先執行 npm run build -w @hg/app`);
  const files = Object.fromEntries(FILES.map((f) => [`/${f}`, readFileSync(join(dist, f), "utf8")]));
  mkdirSync(join(out, ".."), { recursive: true });
  writeFileSync(out, `export const files = ${JSON.stringify(files)};\n`);
  return files;
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const files = pack();
  console.log(`包進程式：${Object.entries(files).map(([k, v]) => `${k} ${(v.length / 1024).toFixed(0)} KB`).join("、")}`);
}
