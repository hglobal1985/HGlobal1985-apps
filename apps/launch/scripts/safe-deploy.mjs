// 安全部署（杜杜龍 2026-11-20）：多個 AI 對話輪流或同時開發時，避免後部署的人蓋掉先部署的成果。
// 規則：只有「乾淨的 main、而且已經包含線上版本」才准部署；部署時把 git 提交編號寫進 Worker（GET /api/v2/version）。
// 用法：npm run deploy -w @learn/launch（先把自己的修改合併進 main 再執行）。緊急情況才用 --force（會警告）。
// 安全檢查本身是共用程式（packages/server-shared/deploy/guard.mjs，每款 App 同一份）。
import { deployGuard, die, run, sh } from "../../../packages/server-shared/deploy/guard.mjs";

const head = await deployGuard({ versionUrl: "https://learn.hglobal1985.com/api/v2/version" });

import { buildAll, PREVIEW_KEY, SHARED_KV } from "./build-steps.mjs";
import { keepThisBuild } from "./keep-static.mjs";
// 用量保全（杜杜龍 2026-12-24）與 AI 每日上限：暫停時背景工作不執行、恢復後接著做、不遺失不重複付費、會員功能不受影響。沒過就不能部署。
run("node --no-warnings --test --test-reporter=dot tests/guard.test.ts tests/ai-gate.test.ts");
buildAll();
// 更新絕不登出（杜杜龍 2026-12-15，串接指令三、28 (4)）：清除登入的地方只能有兩種＋「舊版登入資料 → 新版仍然已登入」實測，沒過就不部署。
run("node ../mobile/scripts/check-login-clear.mjs");
run("node scripts/login-persist-check.mjs");
// 這一版的程式檔先留一份：下次更新後，還開著這一版的手機照樣讀得到（keep-static.mjs）。
await keepThisBuild(head);
run("npx --yes wrangler@4 d1 migrations apply learn-v2 --remote");
// 聊天專用資料庫（migrations-chat/）。
run("npx --yes wrangler@4 d1 migrations apply learn-chat --remote");
// PREVIEW:0＝明確標成正式版（keep_vars 會沿用上一個版本的變數，預覽版的 PREVIEW:1 不可以帶進正式版）。
const PROD_VARS = `--var GIT_SHA:${head} --var PREVIEW:0 --var PREVIEW_BRANCH:- --var PREVIEW_NOTE:- --var PREVIEW_CHANGES:-`;
const clearPreview = () => {
  try {
    run(`npx --yes wrangler@4 kv key put ${PREVIEW_KEY} "{}" --namespace-id ${SHARED_KV} --remote`);
  } catch {
    console.warn("⚠️ 清除預覽版紀錄失敗（不影響正式版）。");
  }
};
// 預覽版不因正式部署消失（杜杜龍 2026-12-15：「還沒上線以前，預覽版經常消失」）：
// 以前每次正式部署（修錯字、修錯誤，任何對話都可能）都會把預覽版清掉，杜杜龍還沒看就不見了。
// 現在：目前有預覽版、而且它的內容還沒併進這次要上線的 main → 正式版換新，預覽版原封不動留著（部署成「新正式版 100%＋原預覽版 0%」）。
// 預覽版的內容已經在 main 裡（杜杜龍說「上線」後合併）→ 才清掉預覽版。
let keep = null;
try {
  const rec = JSON.parse(sh(`npx --yes wrangler@4 kv key get ${PREVIEW_KEY} --namespace-id ${SHARED_KV} --remote`) || "{}");
  if (rec.id && rec.sha) {
    let merged = false;
    try {
      sh(`git merge-base --is-ancestor ${rec.sha} HEAD`);
      merged = true;
    } catch {
      merged = false; // 不是祖先（或本機沒有這個提交）＝還沒上線
    }
    // 預覽版用「壓成一個提交」合併進 main 時（杜杜龍 2026-12-16 回報「上線了為什麼還是預覽版」），預覽版的提交不會是 main 的祖先；
    // 改成檢查「預覽版的修改內容是不是都已經在 main 裡」：把預覽版的差異反向套用到目前程式試試看，套得上＝內容已經在 main。
    if (!merged) {
      try {
        if (rec.branch) sh(`git fetch -q origin ${rec.branch}`);
        const base = sh(`git merge-base ${rec.sha} HEAD`);
        // 一定要在程式庫最上層套用（在子資料夾執行 git apply 會略過子資料夾以外的檔案）。
        sh(`cd "$(git rev-parse --show-toplevel)" && git diff --binary ${base} ${rec.sha} | git apply --reverse --check`);
        merged = true;
      } catch {
        merged = false;
      }
    }
    if (!merged) keep = rec;
  }
} catch {
  keep = null;
}
if (keep) {
  console.log(`👀 目前有還沒上線的預覽版（${keep.branch}，${String(keep.sha).slice(0, 7)}）：正式部署後繼續保留。`);
  const up = sh(`npx --yes wrangler@4 versions upload --message "正式版 ${head.slice(0, 7)}" ${PROD_VARS}`);
  const id = /Worker Version ID:\s*([0-9a-f-]{36})/.exec(up)?.[1];
  if (!id) die("上傳正式版失敗（找不到版本編號）。");
  try {
    run(`npx --yes wrangler@4 versions deploy ${id}@100% ${keep.id}@0% --yes --message "正式版 100%＋保留預覽版 0%（${keep.branch}）"`);
  } catch {
    // 預覽版本已經不在了（例如 Cloudflare 清掉舊版本）：只上正式版，預覽版紀錄清掉。
    console.warn("⚠️ 保留預覽版失敗，改成只部署正式版（預覽版需要重新放一次）。");
    run(`npx --yes wrangler@4 versions deploy ${id}@100% --yes --message "正式版 ${head.slice(0, 7)}"`);
    clearPreview();
  }
  // versions upload 不會更新排程設定：另外套用 wrangler.jsonc 的排程（triggers）。
  run("npx --yes wrangler@4 triggers deploy");
} else {
  run(`npx --yes wrangler@4 deploy ${PROD_VARS}`);
  // 部署裡只剩正式版，預覽版（已經上線或本來就沒有）自然消失；清掉紀錄（預覽模式的手機會自動回到正式版）。
  clearPreview();
}
console.log(`\n🚀 已部署版本 ${head.slice(0, 7)}`);
