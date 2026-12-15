// 安全部署（杜杜龍 2026-11-20）：多個 AI 對話輪流或同時開發時，避免後部署的人蓋掉先部署的成果。
// 規則：只有「乾淨的 main、而且已經包含線上版本」才准部署；部署時把 git 提交編號寫進 Worker（GET /api/v2/version）。
// 用法：npm run deploy -w @learn/launch（先把自己的修改合併進 main 再執行）。緊急情況才用 --force（會警告）。
// 安全檢查本身是共用程式（packages/server-shared/deploy/guard.mjs，每款 App 同一份）。
import { deployGuard, run } from "../../../packages/server-shared/deploy/guard.mjs";

const head = await deployGuard({ versionUrl: "https://learn.hglobal1985.com/api/v2/version" });

import { buildAll, PREVIEW_KEY, SHARED_KV } from "./build-steps.mjs";
buildAll();
// 更新絕不登出（杜杜龍 2026-12-15，串接指令三、28 (4)）：清除登入的地方只能有兩種＋「舊版登入資料 → 新版仍然已登入」實測，沒過就不部署。
run("node ../mobile/scripts/check-login-clear.mjs");
run("node scripts/login-persist-check.mjs");
run("npx --yes wrangler@4 d1 migrations apply learn-v2 --remote");
// PREVIEW:0＝明確標成正式版（keep_vars 會沿用上一個版本的變數，預覽版的 PREVIEW:1 不可以帶進正式版）。
run(`npx --yes wrangler@4 deploy --var GIT_SHA:${head} --var PREVIEW:0 --var PREVIEW_BRANCH:- --var PREVIEW_NOTE:- --var PREVIEW_CHANGES:-`);
// 正式部署後部署裡只剩正式版，預覽版自動消失；清掉「目前的預覽版」紀錄（預覽模式的手機會自動回到正式版）。
try {
  run(`npx --yes wrangler@4 kv key put ${PREVIEW_KEY} "{}" --namespace-id ${SHARED_KV} --remote`);
} catch {
  console.warn("⚠️ 清除預覽版紀錄失敗（不影響正式版）。");
}
console.log(`\n🚀 已部署版本 ${head.slice(0, 7)}`);
