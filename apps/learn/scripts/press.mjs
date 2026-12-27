/**
 * 上線前自動做：用剛打包好的畫面開一個本機網站（示範資料、假的雲端），把「通過」「退回」這些按鈕用真的瀏覽器按一遍。
 * 有一顆按了沒有送出去，就不准上線（杜杜龍 2026-12-27）。單獨跑：npm run press -w @hg/learn
 */
import { spawn } from "node:child_process";
import { createServer } from "node:net";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

/** 找一個沒有人用的埠號；會員中心開在加一千的地方，也要空著。 */
const free = (port) => new Promise((ok) => {
  const s = createServer().once("error", () => ok(false)).listen(port, () => s.close(() => ok(true)));
});
async function room() {
  for (let p = 8870; p < 8900; p++) if ((await free(p)) && (await free(p + 1000))) return p;
  throw new Error("找不到空的埠號可以開本機網站");
}
/** 都過了回空的；沒過回原因。 */
export async function press(root) {
  const port = await room();
  const site = spawn(process.execPath, ["--no-warnings", "apps/learn/dev/serve.mjs", "--port", String(port), "--no-live"], { cwd: root, env: { ...process.env, NODE_USE_ENV_PROXY: "1" }, stdio: ["ignore", "pipe", "pipe"] });
  let said = "";
  for (const s of [site.stdout, site.stderr]) s.on("data", (d) => (said += d));
  try {
    const end = Date.now() + 60_000;
    while (!(await fetch(`http://localhost:${port}/api/v3/version`).then((r) => r.ok, () => false))) {
      if (site.exitCode !== null || Date.now() > end) return `按鈕檢查：本機網站開不起來。\n${said.slice(-800)}`;
      await new Promise((ok) => setTimeout(ok, 400));
    }
    const run = () => new Promise((ok) => {
      const p = spawn(process.execPath, ["apps/app/tests/live/buttons.mjs", String(port)], { cwd: root, stdio: ["ignore", "pipe", "pipe"], timeout: 150_000 });
      let out = "";
      for (const s of [p.stdout, p.stderr]) s.on("data", (d) => (out += d));
      p.on("close", (code) => ok(code === 0 ? "" : out.slice(0, 2000) || "跑太久沒有結束"));
    });
    const why = await run();
    return why && `按鈕檢查沒有過，不可以上線：\n${why}`;
  } finally {
    site.kill();
  }
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const why = await press(join(fileURLToPath(import.meta.url), "../../../.."));
  console.log(why || "按鈕檢查：全部通過");
  process.exit(why ? 1 : 0);
}
