// 檢查：前往底部主選單的分頁一律用 openTab（src/lib/open-tab.ts，原因寫在那裡）。
// 直接用 router.push／router.navigate 會在上面再疊一整份分頁，短影音變成好幾份同時搶播放器（杜杜龍 2026-12-23 iPhone 錄影）。
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
const root = new URL("..", import.meta.url).pathname;
const walk = (d) => readdirSync(d).flatMap((n) => (statSync(join(d, n)).isDirectory() ? walk(join(d, n)) : /\.tsx?$/.test(n) ? [join(d, n)] : []));
const TAB = '(?:learning|courses|me|notices|search)?';
const BAD = new RegExp(`router\\.(?:push|navigate)\\(\\s*(?:"/${TAB}(?:\\?[^"]*)?"|\\{\\s*pathname:\\s*"/${TAB}")`);
const bad = [];
for (const f of [...walk(join(root, "src")), ...walk(join(root, "app"))]) {
  if (f.endsWith("lib/open-tab.ts")) continue;
  readFileSync(f, "utf8").split("\n").forEach((l, i) => BAD.test(l) && bad.push(`${relative(root, f)}:${i + 1}`));
}
if (bad.length) {
  console.error(`✗ 前往底部主選單的分頁請改用 openTab（@/lib/open-tab）：\n${bad.join("\n")}`);
  process.exit(1);
}
console.log("✓ 前往底部分頁都走 openTab");
