// 轉檔容器部署（npm run deploy -w @learn/convert）。要先開著 Docker（會在本機建映像、推到 Cloudflare 的映像庫）。
// 帳號編號只從環境變數 CLOUDFLARE_ACCOUNT_ID 來（公開程式庫不放）；沒有就停下不部署。
import { execSync } from "node:child_process";

if (!process.env.CLOUDFLARE_ACCOUNT_ID) {
  console.error("沒有 CLOUDFLARE_ACCOUNT_ID，停下不部署（請在部署環境設定）。");
  process.exit(1);
}
try {
  execSync("docker info", { stdio: "ignore" });
} catch {
  console.error("Docker 沒有開著，沒辦法建轉檔容器的映像。請先啟動 Docker 再部署。");
  process.exit(1);
}
execSync("npx wrangler deploy", { stdio: "inherit", cwd: new URL("..", import.meta.url) });
