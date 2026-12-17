// 把 apps/launch/big-static/ 裡的大型靜態檔（字幕字體、PDF 閱讀元件）傳到雲端儲存空間的 static-web/。
// 新增或更新檔案後跑一次：node apps/launch/scripts/upload-big-static.mjs（雲端環境設 CLOUDFLARE_API_TOKEN=dummy）
import { execFileSync } from "node:child_process";
import { readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
const root = new URL("../big-static/", import.meta.url).pathname;
const walk = (d) => readdirSync(d).flatMap((n) => (statSync(join(d, n)).isDirectory() ? walk(join(d, n)) : [join(d, n)]));
const only = process.argv[2]; // 可給開頭篩選，例如 fonts/
let n = 0;
for (const f of walk(root)) {
  const rel = relative(root, f).split("\\").join("/");
  if (only && !rel.startsWith(only)) continue;
  execFileSync("npx", ["--yes", "wrangler@4", "r2", "object", "put", `learn/static-web/${rel}`, "--file", f, "--remote"], { stdio: ["ignore", "ignore", "inherit"], cwd: new URL("..", import.meta.url).pathname });
  n++;
  if (n % 20 === 0) console.log(`已上傳 ${n} 個…`);
}
console.log(`✓ 上傳完成，共 ${n} 個檔案`);
