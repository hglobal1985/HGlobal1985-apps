// 合併前的完整檢查（杜杜龍 2026-12-25 同意「減少重複檢查」）：GitHub 不再每次上傳都跑，改成每天晚上總檢查一次，
// 所以合併進 main 之前一定要自己跑這一支：npm run check:all
// 要跑哪些，直接讀 .github/workflows/checks.yml 的步驟（只有那一份清單，新增 App 時改那裡就好）；同時跑幾項，比一項一項跑快。
import { spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import { cpus } from "node:os";

const root = new URL("..", import.meta.url).pathname;
const steps = readFileSync(`${root}.github/workflows/checks.yml`, "utf8")
  .split("\n")
  .map((l) => /^\s*- run: (.+?)\s*$/.exec(l)?.[1])
  .filter((c) => c && !c.startsWith("npm install"));
if (steps.length < 10) {
  console.error("讀不到檢查清單（.github/workflows/checks.yml），先不要合併");
  process.exit(1);
}

const run = (cmd) =>
  new Promise((done) => {
    const from = Date.now();
    let out = "";
    const p = spawn(cmd, { cwd: root, shell: true, env: { ...process.env, CI: "1" } });
    p.stdout.on("data", (d) => (out += d));
    p.stderr.on("data", (d) => (out += d));
    p.on("close", (code) => done({ cmd, code, out, sec: Math.round((Date.now() - from) / 1000) }));
  });

const queue = [...steps];
const failed = [];
await Promise.all(
  Array.from({ length: Math.max(1, Math.min(3, cpus().length - 1)) }, async () => {
    for (let cmd = queue.shift(); cmd; cmd = queue.shift()) {
      const r = await run(cmd);
      console.log(`${r.code === 0 ? "✅" : "❌"} ${r.cmd}（${r.sec} 秒）`);
      if (r.code !== 0) failed.push(r);
    }
  }),
);
for (const r of failed) console.log(`\n===== 沒過：${r.cmd}\n${r.out.split("\n").slice(-80).join("\n")}`);
console.log(failed.length ? `\n有 ${failed.length} 項沒過，修好再合併` : `\n${steps.length} 項全部通過，可以合併`);
process.exit(failed.length ? 1 : 0);
