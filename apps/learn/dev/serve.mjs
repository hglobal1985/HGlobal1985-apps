/**
 * 本機伺服器：真的伺服器程式＋假的雲端。
 *   npm run dev:learn                                        示範資料，http://localhost:8801
 *   npm run dev:learn -- --port 8861 --data <資料夾>          用搬資料工具做出來的資料（打過碼的，不可以提交）
 * 其他：環境變數 AS_PREVIEW=1 看預覽版的樣子；--cron 每分鐘跑排程；--closed 停機中的樣子；--no-live 不去正式站拿公開的圖片。
 * 換身分：http://localhost:8801/dev
 */
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import "../../../packages/devkit/src/hooks.mjs";

const args = process.argv.slice(2);
const opt = (n) => (args.includes(n) ? args[args.indexOf(n) + 1] : undefined);
// 要連正式站拿公開圖片，得先讓 Node 認得環境裡的代理設定（只能在啟動時決定）。
if (process.env.HTTPS_PROXY && !process.env.NODE_USE_ENV_PROXY) {
  const p = spawn(process.execPath, ["--no-warnings", fileURLToPath(import.meta.url), ...args], { stdio: "inherit", env: { ...process.env, NODE_USE_ENV_PROXY: "1" } });
  p.on("exit", (c) => process.exit(c ?? 0));
  for (const s of ["SIGINT", "SIGTERM"]) process.on(s, () => p.kill(s));
} else {
  const { startDev } = await import("./start.ts");
  const s = await startDev({ port: Number(opt("--port") ?? 8801), data: opt("--data"), live: !args.includes("--no-live"), cron: args.includes("--cron"), closed: args.includes("--closed") });
  console.log(`本機網站：${s.url}/ ，換身分：${s.url}/dev`);
}
