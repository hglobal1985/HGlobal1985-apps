// 寰宇點餐系統的安全部署（與行動大學、繳作業系統同一套保護：packages/server-shared/deploy/guard.mjs）。
// 只有「乾淨的 main、而且已經包含線上版本」才准部署；部署時把 git 提交編號寫進 Worker（GET /api/version 的 sha）。
// 用法：npm run deploy -w @hglobal-join/api（先把自己的修改合併進 main 再執行）。
import { deployGuard, run } from "../../../packages/server-shared/deploy/guard.mjs";

const head = await deployGuard({ versionUrl: "https://hglobal-join.hglobal1985-static.workers.dev/api/version" });
const here = new URL("..", import.meta.url).pathname;
run(`cd ${here} && node scripts/build-web.mjs`);
run(`cd ${here} && npx --yes wrangler@4 d1 migrations apply hglobal-join --remote`);
run(`cd ${here} && npx --yes wrangler@4 deploy --var GIT_SHA:${head}`);
console.log(`\n🚀 已部署寰宇點餐系統版本 ${head.slice(0, 7)}`);
