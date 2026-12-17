import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";

/**
 * 返回＝回到真正的上一頁（杜杜龍 2026-12-17 永久）：同一頁裡的切換（標籤、分頁、篩選）一律用 router.replace／router.setParams，
 * 不可以用 router.push／router.navigate 推到「自己這一頁」——那樣每切一次就多一步，按返回會在標籤之間來回。
 */
const roots = [join(import.meta.dirname, "../src"), join(import.meta.dirname, "../app"), join(import.meta.dirname, "../../../packages/ui/src")];
const files = (dir: string): string[] =>
  readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? files(p) : /\.tsx?$/.test(n) ? [p] : [];
  });

test("同一頁裡的切換不可以用 push（要用 replace 或 setParams）", () => {
  const bad: string[] = [];
  for (const f of roots.flatMap(files)) {
    const src = readFileSync(f, "utf8");
    if (!/usePathname\(\)/.test(src)) continue; // 沒有讀「目前這一頁的路徑」的檔案，不會推到自己這一頁
    src.split("\n").forEach((line, i) => {
      // 推到「目前這一頁的路徑變數」＝同一頁換參數
      if (/router\.(push|navigate)\(\s*(\{\s*pathname:\s*)?(path|pathname|here)\b(?!:)/.test(line)) bad.push(`${f}:${i + 1}`);
    });
  }
  assert.deepEqual(bad, []);
});

test("設定功能頁上方的同組分頁用 replace 切換", () => {
  const s = readFileSync(join(import.meta.dirname, "../src/features/settings/group-tabs.tsx"), "utf8");
  assert.match(s, /router\.replace\(/);
  assert.doesNotMatch(s, /router\.push\(/);
});

test("回上一頁只有一個做法：頁面不可以自己寫 router.canGoBack()（一律用 leavePage）", () => {
  const bad = roots.flatMap(files).filter((f) => !f.endsWith("lib/nav-trail.ts") && /router\.canGoBack\(\)/.test(readFileSync(f, "utf8")));
  assert.deepEqual(bad, []);
});
