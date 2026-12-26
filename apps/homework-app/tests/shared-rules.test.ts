/**
 * 繳作業和共用元件（packages/ui）一定要守的規矩：直接讀原始碼檢查，違反就不能合併、不能部署。
 * 原本是舊的行動大學「型別檢查」後面接著跑的幾支小檢查，舊程式收起來以後由這裡顧著。規則原文在 docs/rules/shared-ui.md「共用規矩」。
 */
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { test } from "node:test";

const root = join(import.meta.dirname, "../../..");
const filesOf = (dir: string): { name: string; text: string }[] =>
  readdirSync(join(root, dir), { recursive: true, encoding: "utf8" })
    .filter((n) => /\.(tsx?|jsx?)$/.test(n))
    .map((n) => ({ name: relative(root, join(root, dir, n)), text: readFileSync(join(root, dir, n), "utf8") }));
const ui = filesOf("packages/ui/src");
const all = [...ui, ...filesOf("apps/homework-app/src"), ...filesOf("apps/homework-app/app")];
/** 一行一行找，註解不算。 */
const lines = (files: typeof all, bad: (line: string) => boolean) => files.flatMap((f) => f.text.split("\n").flatMap((l, i) => (!/^\s*(\/\/|\*|\/\*)/.test(l) && bad(l) ? [`${f.name}:${i + 1}`] : [])));

test("高危險動作一定要打字輸入 ok（杜杜龍 2026-12-04 永久規定）：標題有刪除、清除、永久、還原的確認視窗用 confirmDanger()", () => {
  const bad: string[] = [];
  for (const f of all) {
    const code = f.text.split("\n");
    code.forEach((l, i) => {
      if (!/confirm(Ask|Sheet)\(/.test(l) || /export (const|function|async function)/.test(l) || /^\s*(\/\/|\*)/.test(l)) return;
      // 取呼叫所在的那幾行當一組看
      const block = code.slice(i, i + 10).join("\n").split(/\)\)\)|\}\)\)|\}\);/)[0]!;
      const title = /confirm(?:Ask|Sheet)\(\s*(?:\{\s*title:\s*)?(["`][^"`]*["`])/.exec(block)?.[1] ?? /title:\s*(["`][^"`]*["`])/.exec(block)?.[1] ?? "";
      if (!/刪除|清除|永久|還原/.test(title)) return;
      if (/typeOk:\s*(true|\w)/.test(block) || /"[^"]*",\s*true,\s*true/.test(block)) return;
      if (/danger-ok:/.test(l) || /danger-ok:/.test(code[i - 1] ?? "")) return;
      bad.push(`${f.name}:${i + 1} ${title}`);
    });
  }
  assert.deepEqual(bad, [], "改用 confirmDanger()；真的不危險的，在同一行或上一行加註解「danger-ok: 原因」");
});

test('圖示一律寫 import Ionicons from "@expo/vector-icons/Ionicons"：從根引入會多下載約 470KB', () => {
  assert.deepEqual(lines(all, (l) => /from\s+["']@expo\/vector-icons["']/.test(l)), []);
});

test("不可以清空整個瀏覽器儲存：會把登入一起清掉（登入永久維持）", () => {
  assert.deepEqual(lines(all, (l) => /(localStorage|sessionStorage|AsyncStorage)\??\.clear\(/.test(l)), []);
});

test("返回＝回到真正的上一頁（杜杜龍 2026-12-17 永久）：同一頁裡的切換用 replace 或 setParams，不可以用 push 推到自己這一頁", () => {
  const here = all.filter((f) => /usePathname\(\)/.test(f.text));
  assert.deepEqual(lines(here, (l) => /router\.(push|navigate)\(\s*(\{\s*pathname:\s*)?(path|pathname|here)\b(?!:)/.test(l)), []);
  assert.deepEqual(lines(ui.filter((f) => !f.name.endsWith("lib/nav-trail.ts")), (l) => /router\.canGoBack\(\)/.test(l)), [], "共用元件回上一頁一律用 leavePage");
});

test("橫的還是直的用 useIsLandscape()，不可以比寬和高：iPhone 打開鍵盤時高度會變矮，比了會把整個畫面拆掉重來", () => {
  const layout = ui.find((f) => f.name.endsWith("theme/layout.ts"))!.text;
  assert.match(layout, /export function useLayout[\s\S]*?useIsLandscape\(\)/);
});
