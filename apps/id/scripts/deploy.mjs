/**
 * 部署會員中心（npm run deploy -w @hg/id）。安全檢查和其他 App 同一份：乾淨的 main、而且包含線上版本才准部署。
 * 順序：測試 → 兩個資料庫的建表檔 → 名冊窗口（App 們等著問）→ 會員中心。
 */
import { readFileSync } from "node:fs";
import { deployGuard, die, run } from "../../../packages/server-shared/deploy/guard.mjs";

process.chdir(new URL("..", import.meta.url).pathname);
for (const f of ["wrangler.jsonc", "wrangler.roster.jsonc"]) if (readFileSync(f, "utf8").includes("00000000-0000-0000-0000-000000000000")) die(`${f} 的 database_id 還沒有換成真的資料庫編號。`);
const head = await deployGuard({ versionUrl: "https://id.hglobal1985.com/version" });
run("npm run typecheck");
run("npm test");
run("npx --yes wrangler@4 d1 migrations apply hg-roster --remote -c wrangler.jsonc");
run("npx --yes wrangler@4 d1 migrations apply hg-vault --remote -c wrangler.jsonc");
run("npx --yes wrangler@4 deploy -c wrangler.roster.jsonc");
run(`npx --yes wrangler@4 deploy -c wrangler.jsonc --var SHA:${head}`);
const live = await fetch("https://id.hglobal1985.com/version").then((r) => r.json(), () => null);
console.log(live?.sha === head ? `會員中心已更新到 ${head.slice(0, 7)}` : `已部署，但線上回報的版本是 ${live?.sha ?? "讀不到"}，請再確認一次。`);
