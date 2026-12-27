/**
 * 上線前自動做：用剛打包好的畫面開一個本機網站（示範資料、假的雲端），把「通過」「退回」這些按鈕用真的瀏覽器按一遍。
 * 有一顆按了沒有送出去，就不准上線（杜杜龍 2026-12-27）。單獨跑：npm run press -w @hg/learn
 * 接著把佈景走一遍：部署時只看線上現在這一款和經典校園，每晚總檢查看全部（npm run press -w @hg/learn -- --skins）。
 * 最後做染色測試：整個網站染成紫紅色，還有經典校園的綠就是哪裡寫死了（apps/app/tests/live/dye.mjs）。
 */
import { spawn } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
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
/** 都過了回空的；沒過回原因。skins＝要看哪幾款佈景（空的＝全部、null＝不看）。 */
export async function press(root, { buttons = true, skins = null } = {}) {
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
    const run = (file, ...more) => new Promise((ok) => {
      const p = spawn(process.execPath, ["--no-warnings", `apps/app/tests/live/${file}`, String(port), ...more], { cwd: root, stdio: ["ignore", "pipe", "pipe"], timeout: skins?.length === 0 ? 900_000 : 150_000 });
      let out = "";
      for (const s of [p.stdout, p.stderr]) s.on("data", (d) => (out += d));
      p.on("close", (code) => ok(code === 0 ? "" : out.slice(0, 2000) || "跑太久沒有結束"));
    });
    const why = buttons && (await run("buttons.mjs"));
    if (why) return `按鈕檢查沒有過，不可以上線：\n${why}`;
    const look = skins && (await run("skins.mjs", mkdtempSync(join(tmpdir(), "skins-")), ...(skins.length ? [skins.join(",")] : [])));
    if (look) return `佈景檢查沒有過，不可以上線：\n${look}`;
    // 染成怪顏色找漏掉的綠：上線前只看重要的十頁（大約二十秒），每晚看全部。
    const dye = skins && (await run("dye.mjs", ...(skins.length ? ["快"] : [])));
    return dye ? `染色測試沒有過，不可以上線：\n${dye}` : "";
  } finally {
    site.kill();
  }
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const all = process.argv.includes("--skins");
  const why = await press(join(fileURLToPath(import.meta.url), "../../../.."), all ? { buttons: false, skins: [] } : {});
  console.log(why || (all ? "佈景檢查、染色測試：都通過" : "按鈕檢查：全部通過"));
  process.exit(why ? 1 : 0);
}
