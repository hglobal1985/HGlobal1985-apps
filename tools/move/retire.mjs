/**
 * 上線以後、杜杜龍看過新網站，才跑這一支：把舊網站的程式從 main 收起來（原文都在標籤 old-site-final，隨時拿得回來）。
 *   node tools/move/retire.mjs        只改這個資料夾裡的檔案，不提交、不碰雲端。跑完要 npm install、npm run check:all，再開 PR。
 * 做的事：拿掉 apps/launch、apps/mobile 和搬家用的工具；舊規則原文搬去 docs/old-rules；
 * CLAUDE.md 換成上線後的版本；每晚總檢查改看新程式。繳作業、點餐用的規則（三份）留在 docs/rules。
 */
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, readdirSync, writeFileSync } from "node:fs";

process.chdir(new URL("../../", import.meta.url).pathname);
const git = (...a) => execFileSync("git", a, { stdio: ["ignore", "pipe", "inherit"], encoding: "utf8" });
const edit = (file, change) => {
  const was = readFileSync(file, "utf8");
  const now = change(was);
  if (now === was) throw new Error(`${file} 沒有改到，先看一下是不是寫法變了`);
  writeFileSync(file, now);
};
if (git("status", "--porcelain").trim()) throw new Error("還有沒提交的修改，先處理好再跑");

/** 還在用舊寫法的兩款 App 要看的規則：留在原地。 */
const KEEP = new Set(["homework-app.md", "hglobal-join.md", "shared-ui.md"]);
execFileSync("mkdir", ["-p", "docs/old-rules"]);
for (const f of readdirSync("docs/rules")) if (!KEEP.has(f)) git("mv", `docs/rules/${f}`, `docs/old-rules/${f}`);
if (existsSync("docs/v2-handoff.md")) git("mv", "docs/v2-handoff.md", "docs/old-rules/v2-handoff.md");
git("mv", "CLAUDE.md", "docs/old-rules/CLAUDE-舊版.md");
git("mv", "docs/new/CLAUDE-上線後.md", "CLAUDE.md");

git("rm", "-r", "-q", "apps/launch", "apps/mobile");
// 靠舊程式對照的測試，搬完就用不到了
git("rm", "-q", "apps/id/tests/keep-login.test.ts");
edit("apps/learn/tests/after.test.ts", (s) => s.replace(/\ntest\("舊截圖的清單：[\s\S]*?\n\}\);\n/, "\n"));
git("rm", "-r", "-q", "tools/move", "tools/list", "tools/check-list.mjs", "tools/check-old.mjs", "tools/check-proof.mjs", "tools/old-pages.mjs");

edit("package.json", (s) => s.replace('    "apps/launch",\n', "").replace('    "apps/mobile",\n', ""));
edit("eslint.config.mjs", (s) => s.replace(/ \/\/ 直接放進網頁的小程式（短影音第一支先連線）[^\n]*\n \{files:\['apps\/launch[^\n]*\n/, ""));
edit(".github/workflows/checks.yml", (s) =>
  s
    .replace(/      - run: [^\n]*@learn\/(?:mobile|launch)\n/g, "")
    .replace("      - run: npm run lint\n", "      - run: npm run check:new\n      - run: npm run build -w @hg/app\n      - run: npm run lint\n"),
);
console.log("改好了。接著：npm install → npm run check:all → 提交、開 PR。");
