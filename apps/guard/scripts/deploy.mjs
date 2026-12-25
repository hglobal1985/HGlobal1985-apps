/**
 * 部署用量保全（npm run deploy -w @hg/guard）。它沒有公開網址，安全檢查看行動大學的線上版本：乾淨、最新的 main 才准部署。
 * 用量金鑰（GUARD_KEY 加密過）存在它自己的小資料庫，部署不會動到。
 */
import { deployGuard, run } from "../../../packages/server-shared/deploy/guard.mjs";
import { account, wrangler } from "../../learn/scripts/cloud.mjs";

const cwd = new URL("..", import.meta.url).pathname;
process.chdir(cwd);
await deployGuard({ versionUrl: "https://learn.hglobal1985.com/api/v2/version" });
run("npm run typecheck");
run("npm test");
wrangler(["deploy", "-c", "wrangler.jsonc", "--var", `CF_ACCOUNT_ID:${account()}`], { cwd });
console.log("用量保全已更新；下一個五分鐘就會用新的程式檢查。");
