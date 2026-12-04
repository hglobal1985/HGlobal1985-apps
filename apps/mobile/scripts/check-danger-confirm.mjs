#!/usr/bin/env node
// 高危險動作一定要打字輸入 ok（杜杜龍 2026-12-04 永久規定）：自動檢查，違反就失敗，不能部署。
// 規則：確認視窗標題含「刪除／清除／永久／還原」時，必須用 confirmDanger()／typeOk: true（共用元件：packages/ui/src/features/confirm.tsx）。
// 真的是低風險、不需要打字的例外：在同一行或前一行加註解 `// danger-ok: 原因`。
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";

const root = new URL("../../../", import.meta.url).pathname;
const dirs = ["apps/mobile/src", "apps/mobile/app", "apps/homework-app/src", "apps/homework-app/app", "packages/ui/src"];
const files = [];
const walk = (d) => {
  for (const n of readdirSync(d)) {
    const p = join(d, n);
    if (n === "node_modules") continue;
    if (statSync(p).isDirectory()) walk(p);
    else if (/\.tsx?$/.test(n)) files.push(p);
  }
};
for (const d of dirs) walk(join(root, d));
const WORDS = /刪除|清除|永久|還原/;
const bad = [];
for (const f of files) {
  const lines = readFileSync(f, "utf8").split("\n");
  lines.forEach((l, i) => {
    if (!/confirm(Ask|Sheet)\(/.test(l) || /export (const|function|async function)/.test(l) || l.trim().startsWith("*") || l.trim().startsWith("//")) return;
    // 取呼叫所在的 1～6 行當一組看
    const block = lines.slice(i, i + 10).join("\n").split(/\)\)\)|\}\)\)|\}\);/)[0];
    const title = (block.match(/confirm(?:Ask|Sheet)\(\s*(?:\{\s*title:\s*)?(["`][^"`]*["`])/)?.[1] ?? block.match(/title:\s*(["`][^"`]*["`])/)?.[1] ?? "");
    if (!WORDS.test(title)) return;
    if (/typeOk:\s*true|typeOk:\s*\w/.test(block) || /"[^"]*",\s*true,\s*true/.test(block)) return;
    if (/danger-ok:/.test(l) || /danger-ok:/.test(lines[i - 1] ?? "")) return;
    bad.push(`${relative(root, f)}:${i + 1}  ${title}`);
  });
}
if (bad.length) {
  console.error("高危險動作的確認視窗沒有要求輸入 ok（改用 confirmDanger()，或加 `// danger-ok: 原因`）：\n" + bad.map((x) => "  " + x).join("\n"));
  process.exit(1);
}
console.log(`danger-confirm: ok（${files.length} 個檔案）`);
