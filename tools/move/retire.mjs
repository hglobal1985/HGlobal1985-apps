/**
 * 上線以後、杜杜龍看過新網站，才跑這一支：把舊網站的程式從 main 收起來（原文都在提交 2917ea8f，隨時拿得回來）。
 *   node tools/move/retire.mjs        只改這個資料夾裡的檔案，不提交、不碰雲端。跑完要 npm install、npm run check:all，再提交、開 PR。
 * 做的事：拿掉 apps/launch、apps/mobile 和核對用的工具；舊規則原文搬去 docs/old-rules；CLAUDE.md 換成上線後的版本；每晚總檢查改看新程式。
 * 繳作業、點餐、共用元件還在用的程式、規則（三份）、測試全部留著：檔案搬了位置，就只改「從哪裡拿」。
 * 每一處要改的字都要找得到，少一處就停下來說是哪一個檔（舊網站凍結以後才寫的，字應該都還在）。
 */
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";

process.chdir(new URL("../../", import.meta.url).pathname);
const git = (...a) => execFileSync("git", a, { stdio: ["ignore", "pipe", "inherit"], encoding: "utf8", maxBuffer: 1 << 28 });
const move = (from, to) => {
  mkdirSync(dirname(to), { recursive: true });
  git("mv", from, to);
};
const remove = (...paths) => git("rm", "-r", "-q", ...paths);
/** 改一個檔案：每一組 [原本的字, 換成] 都要找得到。 */
const edit = (file, ...pairs) => {
  let text = readFileSync(file, "utf8");
  for (const [from, to] of pairs) {
    const next = typeof from === "string" ? text.split(from).join(to) : text.replace(from, to);
    if (next === text) throw new Error(`${file} 找不到要改的字：${from}`);
    text = next;
  }
  writeFileSync(file, text);
};
if (git("status", "--porcelain").trim()) throw new Error("還有沒提交的修改，先處理好再跑");

// ── 一、文件 ──
/** 留在原地的：兩款還在用舊寫法的 App、共用元件的規則，和新網站現在照著做的（佈景主題、帳號九條）。 */
const KEEP = new Set(["homework-app.md", "hglobal-join.md", "shared-ui.md", "skins.md", "accounts.md", "README.md"]);
const gone = readdirSync("docs/rules").filter((f) => !KEEP.has(f));
for (const f of gone) move(`docs/rules/${f}`, `docs/old-rules/${f}`);
for (const f of ["v2-handoff.md", "session-handoff.md"]) move(`docs/${f}`, `docs/old-rules/${f}`);
move("CLAUDE.md", "docs/old-rules/CLAUDE-舊版.md");
move("docs/new/CLAUDE-上線後.md", "CLAUDE.md");
remove("docs/新帳號第一則訊息.md");
move("docs/new/新帳號第一則訊息-上線後.md", "docs/新帳號第一則訊息.md");
edit("docs/rules/shared-ui.md", [
  "`npm run typecheck -w @learn/mobile`、`npx tsc --noEmit -p apps/homework-app/tsconfig.json`，兩個都過才能合併",
  "`npm run check:all`（新網站、繳作業、點餐一次跑完），過了才能合併",
], [
  "`apps/mobile/tests/push-sw.test.ts`",
  "`apps/homework-app/tests/push-sw.test.ts`",
], [
  /^(# .*)\n/,
  "$1\n\n> **新網站上線以後**：行動大學改用 `packages/kit`；`packages/ui` 現在由繳作業系統使用（新網站只拿 `lib/open-system-browser.ts` 一支）。`packages/server-shared` 行動大學、會員中心、繳作業、點餐都還在用。\n> 下面提到的 `apps/mobile`、`apps/launch` 在提交 `2917ea8f`；改這兩個資料夾以後，合併前跑 `npm run check:all`。\n",
]);
edit("docs/hglobal-color-standard.md", ["`apps/mobile/src/theme/tokens.ts`（行動大學）", "`packages/kit/src/theme/tokens.ts`（行動大學、會員中心）、`packages/ui/src/theme/tokens.ts`（繳作業系統）"]);
edit("docs/ai-collab-template/README.md", ["參考行動大學 `apps/launch/scripts/safe-deploy.mjs`", "參考 `packages/server-shared/deploy/guard.mjs`"]);
edit("docs/new/08-功能清單.md", [/^(# .*)\n/, "$1\n\n> **上線了，這份清單已經核對完**，留著查「舊功能搬到哪裡、當初的規則是哪一條」。下面教的核對工具（`check-list`、`check-old`、`check-proof`）和舊網站的程式都收起來了，在提交 `2917ea8f`。\n"]);

// ── 二、還有人在用的程式：搬到用它的人旁邊，內容一個字不動 ──
for (const [from, to] of [
  // 繳作業系統還在用的三個檔（送出靜態檔、圖示字型瘦身、Logo）
  ["apps/launch/src/site.ts", "packages/server-shared/src/site.ts"],
  ["apps/launch/scripts/subset-icons.mjs", "packages/server-shared/deploy/subset-icons.mjs"],
  ["apps/mobile/assets/logo.png", "apps/homework-app/assets/hg-logo.png"],
  // 繳作業、點餐、共用元件還在用的程式，測試原本放在舊網站這邊
  ...["site", "subset-icons", "error-digest", "keys-unavailable", "deploy-history"].map((n) => [`apps/launch/tests/${n}.test.ts`, `apps/homework-api/tests/${n}.test.ts`]),
  ...["scroll-click", "nav-trail", "select-toolbar"].map((n) => [`apps/mobile/tests/${n}.test.ts`, `apps/homework-app/tests/${n}.test.ts`]),
  // 舊網站建的聊天室還會用很久：留著舊的存法，測試一直確認新程式讀得懂
  ["apps/launch/src/chat-do.ts", "apps/learn/tests/old-chat/chat-do.ts"],
  ["apps/launch/src/core/chat-room-core.ts", "apps/learn/tests/old-chat/core/chat-room-core.ts"],
  // 「已登入的人不可以被登出」「繳作業、點餐照舊能登入」的測試，會先建一個舊網站的資料庫：建表檔不留著，那十二項會悄悄跳過
  ["apps/launch/migrations", "apps/id/tests/old-site/migrations"],
  ["apps/launch/migrations-chat", "apps/id/tests/old-site/migrations-chat"],
])
  move(from, to);
edit("apps/homework-api/src/index.ts", ["../../launch/src/site.ts", "../../../packages/server-shared/src/site.ts"]);
edit("apps/homework-api/scripts/embed-static.mjs", ["../../launch/scripts/subset-icons.mjs", "../../../packages/server-shared/deploy/subset-icons.mjs"]);
edit("apps/homework-app/src/lib/app-assets.ts", ["../../../mobile/assets/logo.png", "../../assets/hg-logo.png"]);
edit("apps/homework-api/tests/site.test.ts", ["../src/site.ts", "../../../packages/server-shared/src/site.ts"]);
edit("apps/homework-api/tests/subset-icons.test.ts", ["../scripts/subset-icons.mjs", "../../../packages/server-shared/deploy/subset-icons.mjs"], ["../../mobile/", "../../homework-app/"]);
edit("apps/learn/tests/chat-room.test.ts", ["../../launch/src/chat-do.ts", "./old-chat/chat-do.ts"]);
edit("apps/learn/tests/old-chat/core/chat-room-core.ts", ['import { CHAT_MSG_PAGE } from "../contract/chat.ts";', "const CHAT_MSG_PAGE = 40;"]);
edit("apps/id/tests/old.ts", ["../../launch/", "./old-site/"]);
edit(
  "tools/move/domains/media.mjs",
  ["// 縮圖的簽名直接用舊網站的程式算：", "// 縮圖的簽名照舊網站的算法："],
  ['import { thumbFormat, thumbSig } from "../../../apps/launch/src/core/course-admin.ts";\nimport { normalizeThumb } from "../../../apps/launch/src/ui-config.ts";', 'import { normalizeThumb, thumbFormat, thumbSig } from "../lib/old-thumb.mjs";'],
);
edit("tools/move/lib/old-thumb.mjs", [/\n \* 舊程式還在的時候[^\n]*/, ""]);
// 還沒打開過新網站的人，登入還存在舊的位置：舊畫面的原始碼不在了，位置的名字改成直接寫在測試裡
edit(
  "apps/id/tests/keep-login.test.ts",
  ['"新畫面讀舊登入的位置，和舊畫面存的一模一樣（差一個字就會全部的人被登出）", { skip }', '"新畫面照樣讀舊畫面存登入的那幾個位置：還沒打開過新網站的人靠它，差一個字就會被登出"'],
  ['const [was, now] = [read("apps/mobile/src/api/central.ts"), read("packages/kit/src/session/old.web.ts")];', 'const now = read("packages/kit/src/session/old.web.ts");'],
  ['    assert.ok(was.includes(`"${key}"`), `舊畫面沒有 ${key}`);\n', ""],
  [`was.includes('createObjectStore("kv")') && `, ""],
);

// ── 三、收起來 ──
remove("apps/launch", "apps/mobile");
// 核對舊功能的工具用完了；搬家的工具（tools/move）先留著：會員中心的測試靠它把舊資料換成新的
remove("tools/list", "tools/check-list.mjs", "tools/check-old.mjs", "tools/check-proof.mjs", "tools/old-pages.mjs", "tools/move/old-site.mjs");
edit("apps/learn/tests/after.test.ts", [/\ntest\("舊截圖的清單：[\s\S]*?\n\}\);\n/, "\n"]);
// 上線那一天的測試也用完了；平常部署會用到的在 deploy.test.ts，留著
remove("apps/learn/tests/launch.test.ts", "apps/learn/tests/launch-pull.test.ts");

edit("package.json", ['    "apps/launch",\n', ""], ['    "apps/mobile",\n', ""]);
edit("eslint.config.mjs", [/ \/\/ 直接放進網頁的小程式（短影音第一支先連線）[^\n]*\n \{files:\['apps\/launch[^\n]*\n/, ""], ["'apps/launch/big-static/**',", ""]);
edit(".github/workflows/checks.yml", [/ {6}- run: [^\n]*@learn\/(?:mobile|launch)\n/g, ""], ["      - run: npm run lint\n", "      - run: npm run check:new\n      - run: npm run build -w @hg/app\n      - run: npm run lint\n"]);

// ── 四、說明文字裡的位置跟著改 ──
// 網頁直接下載的檔（public）和已經套用的資料庫檔不動：繳作業打包出來要和原本一模一樣。短影音舞台（apps/app/stage）也不動：播放核心是封存的，差一個字就不給過
const names = new RegExp(`docs/rules/(?=(?:${gone.map((f) => f.replace(".md", "")).join("|")})\\.md)`, "g");
const files = git("-c", "core.quotepath=false", "ls-files").split("\n").filter((f) => /\.(md|tsx?|m?js|cjs|sql|sh|py)$/.test(f) && !/^docs\/old-rules\/|^apps\/app\/stage\/|\/public\/|\/(old-site|old-chat)\/|\/migrations[^/]*\/|tools\/move\/retire\.mjs/.test(f));
for (const f of files) {
  const text = readFileSync(f, "utf8");
  const next = text.replace(names, "docs/old-rules/").replaceAll("docs/session-handoff.md", "docs/old-rules/session-handoff.md").replaceAll("docs/v2-handoff.md", "docs/old-rules/v2-handoff.md");
  if (next !== text) writeFileSync(f, next);
}
edit("packages/ui/src/features/courses/album-select.ts", ["apps/mobile/tests/album-select.test.ts", "apps/homework-app/tests/select-toolbar.test.ts"]);
edit("packages/ui/src/lib/select-set.ts", ["`apps/mobile/tests/locker-select.test.ts`、`select-set.test.ts`", "`apps/homework-app/tests/select-set.test.ts`"]);
edit("packages/ui/src/ui/scroll-click-core.ts", ["apps/mobile/tests/", "apps/homework-app/tests/"]);
edit("packages/server-shared/src/in-app-ua.ts", ["（apps/launch 的 open-guide.ts）", "（apps/learn 的 shell/guide.ts、apps/id 的登入）"]);
edit("packages/server-shared/src/central-verify.ts", ["（行動大學 apps/launch 與寰宇繳作業系統 apps/homework-api 共用同一份；", "（寰宇繳作業系統 apps/homework-api、點餐 apps/hglobal-join 共用同一份；"]);

console.log("改好了。接著：npm install → npm run check:all → 提交、開 PR。");
