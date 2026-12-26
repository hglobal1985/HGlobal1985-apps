/**
 * 上線以後、杜杜龍看過新網站，才跑這一支：把舊網站的程式從 main 收起來（原文都在標籤 old-site-final，隨時拿得回來）。
 *   node tools/move/retire.mjs        只改這個資料夾裡的檔案，不提交、不碰雲端。跑完要 npm install、npm run check:all，再開 PR。
 * 做的事：拿掉 apps/launch、apps/mobile 和核對用的工具；舊規則原文搬去 docs/old-rules；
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

// 寰宇繳作業系統還在用舊網站的三個檔（送出靜態檔、圖示字型瘦身、Logo）：搬去共用的地方，只改「從哪裡拿」，內容一個字不動
const MOVED = [
  ["apps/launch/src/site.ts", "packages/server-shared/src/site.ts"],
  ["apps/launch/scripts/subset-icons.mjs", "packages/server-shared/deploy/subset-icons.mjs"],
  ["apps/launch/tests/site.test.ts", "apps/homework-api/tests/site.test.ts"],
  ["apps/launch/tests/subset-icons.test.ts", "apps/homework-api/tests/subset-icons.test.ts"],
  ["apps/mobile/assets/logo.png", "apps/homework-app/assets/hg-logo.png"],
  // 舊網站建的聊天室還會用很久：留著舊的存法，測試一直確認新程式讀得懂
  ["apps/launch/src/chat-do.ts", "apps/learn/tests/old-chat/chat-do.ts"],
  ["apps/launch/src/core/chat-room-core.ts", "apps/learn/tests/old-chat/core/chat-room-core.ts"],
];
execFileSync("mkdir", ["-p", "apps/learn/tests/old-chat/core"]);
for (const [a, b] of MOVED) git("mv", a, b);
edit("apps/homework-api/src/index.ts", (s) => s.replace("../../launch/src/site.ts", "../../../packages/server-shared/src/site.ts"));
edit("apps/homework-api/scripts/embed-static.mjs", (s) => s.replace("../../launch/scripts/subset-icons.mjs", "../../../packages/server-shared/deploy/subset-icons.mjs"));
edit("apps/homework-app/src/lib/app-assets.ts", (s) => s.replace("../../../mobile/assets/logo.png", "../../assets/hg-logo.png"));
edit("apps/homework-api/tests/site.test.ts", (s) => s.replaceAll("../src/site.ts", "../../../packages/server-shared/src/site.ts"));
edit("apps/homework-api/tests/subset-icons.test.ts", (s) => s.replaceAll("../scripts/subset-icons.mjs", "../../../packages/server-shared/deploy/subset-icons.mjs").replaceAll("../../mobile/", "../../homework-app/"));

edit("apps/learn/tests/chat-room.test.ts", (s) => s.replace("../../launch/src/chat-do.ts", "./old-chat/chat-do.ts"));
edit("apps/learn/tests/old-chat/core/chat-room-core.ts", (s) => s.replace('import { CHAT_MSG_PAGE } from "../contract/chat.ts";', "const CHAT_MSG_PAGE = 40;"));

git("rm", "-r", "-q", "apps/launch", "apps/mobile");
// 要讀舊畫面原始碼來對照的那一條測試，舊的收起來就對不了
edit("apps/id/tests/keep-login.test.ts", (s) => s.replace(/\ntest\("新畫面讀舊登入的位置[\s\S]*?\n\}\);\n/, "\n"));
// 核對舊功能的工具用完了；搬家的工具（tools/move）先留著：會員中心的測試靠它把舊資料換成新的
git("rm", "-r", "-q", "tools/list", "tools/check-list.mjs", "tools/check-old.mjs", "tools/check-proof.mjs", "tools/old-pages.mjs", "tools/move/old-site.mjs");
// 上線那一天的測試也用完了；平常部署會用到的在 deploy.test.ts，留著
git("rm", "-q", "apps/learn/tests/launch.test.ts", "apps/learn/tests/launch-pull.test.ts");
edit("apps/learn/tests/after.test.ts", (s) => s.replace(/\ntest\("舊截圖的清單：[\s\S]*?\n\}\);\n/, "\n"));

edit("package.json", (s) => s.replace('    "apps/launch",\n', "").replace('    "apps/mobile",\n', ""));
edit("eslint.config.mjs", (s) => s.replace(/ \/\/ 直接放進網頁的小程式（短影音第一支先連線）[^\n]*\n \{files:\['apps\/launch[^\n]*\n/, ""));
edit(".github/workflows/checks.yml", (s) =>
  s
    .replace(/ {6}- run: [^\n]*@learn\/(?:mobile|launch)\n/g, "")
    .replace("      - run: npm run lint\n", "      - run: npm run check:new\n      - run: npm run build -w @hg/app\n      - run: npm run lint\n"),
);
console.log("改好了。接著：npm install → npm run check:all → 提交、開 PR。");
