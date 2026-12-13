// 預覽版部署（杜杜龍 2026-12-13 同意：固定網址、資料共用正式站；原理見 src/preview.ts）。
// 用法：在自己的分支提交後執行 npm run preview -w @learn/launch（可加 -- --note "這次要給杜杜龍看什麼"）。
// 做的事：打包 → 套用資料庫 migration（共用正式資料庫，所以 migration 一定要「舊版正式站也能照常運作」）→
// 上傳一個新版本（不直接上線）→ 把正式版原封不動再上傳一次（prod-copy.mjs，讓最新版本永遠是正式版）→
// 部署成「正式版 100%＋預覽版 0%」→ 把預覽版編號記進 KV。
// 杜杜龍打開 https://learn.hglobal1985.com/preview 就進入預覽模式；一般使用者完全不受影響。
// 同一時間只有一個預覽版：後上傳的蓋掉前一個。正式部署（npm run deploy）會自動結束預覽版。
import { execFileSync } from "node:child_process";
import { die, run, sh } from "../../../packages/server-shared/deploy/guard.mjs";
import { buildAll, PREVIEW_KEY, SHARED_KV, setPreviewRule } from "./build-steps.mjs";
import { reuploadVersion } from "./prod-copy.mjs";

if (!/^[0-9a-f]{32}$/.test(process.env.CLOUDFLARE_ACCOUNT_ID ?? "")) die("沒有設定環境變數 CLOUDFLARE_ACCOUNT_ID（寰宇 Cloudflare 帳號編號）。");
if (sh("git status --porcelain")) die("有還沒提交的修改。請先提交，預覽版才對得上是哪一份程式。");
run("git fetch -q origin main");
const head = sh("git rev-parse HEAD");
const branch = sh("git rev-parse --abbrev-ref HEAD");
const ni = process.argv.indexOf("--note");
const note = (ni > 0 ? process.argv[ni + 1] : sh("git log -1 --format=%s")).replace(/[\r\n]+/g, " ").slice(0, 80);

// 這個預覽版的修改紀錄（杜杜龍 2026-12-13：橘色橫條要看得到每一條修改的標題）＝這個分支比 main 多的提交標題，舊的在前；
// 用全形「｜」串成一個變數（PREVIEW_CHANGES），預覽版的 /version 拆回清單。
// 已經單獨直接上線的修正（同一個提交挑去 main、合併成「標題 (#PR編號)」）不重複列出。
const live = new Set(sh("git log origin/main -n 300 --format=%s").split("\n").map((x) => x.replace(/\s*\(#\d+\)$/, "").trim()));
const changes = sh("git log origin/main..HEAD --no-merges --reverse --format=%s")
  .split("\n")
  .map((x) => x.trim())
  .filter((x, i, a) => x && !live.has(x) && a.indexOf(x) === i) // 同標題只列一次
  .map((x) => x.replace(/｜/g, "|").slice(0, 80))
  .slice(-30)
  .join("｜");

const wrangler = (args) => execFileSync("npx", ["--yes", "wrangler@4", ...args], { encoding: "utf8", stdio: ["ignore", "pipe", "inherit"] });

buildAll();
run("npx --yes wrangler@4 d1 migrations apply learn-v2 --remote");

// 目前正式版（流量最高的那個版本）。
const status = JSON.parse(wrangler(["deployments", "status", "--json"]));
const prod = [...(status.versions ?? [])].sort((a, b) => b.percentage - a.percentage)[0]?.version_id;
if (!prod) die("讀不到目前正式版的版本編號。");

const up = wrangler(["versions", "upload", "--tag", "preview", "--message", `預覽版：${note}`.slice(0, 100), "--var", `GIT_SHA:${head}`, "--var", "PREVIEW:1", "--var", `PREVIEW_BRANCH:${branch}`, "--var", `PREVIEW_NOTE:${note || "-"}`, "--var", `PREVIEW_CHANGES:${changes || "-"}`]);
const id = /Worker Version ID:\s*([0-9a-f-]{36})/.exec(up)?.[1];
if (!id) die("上傳預覽版失敗（找不到版本編號）。");

// 把正式版原封不動再上傳一次，讓「最後一次上傳的版本」是正式版（杜杜龍 2026-12-13，原因見 prod-copy.mjs）。
// 失敗不擋預覽版，但要大聲提醒：這段期間不要在 Cloudflare 後台改金鑰或變數。
let main = prod;
try {
  main = reuploadVersion(prod, `正式版複本（預覽版 ${branch} 上傳後放回最新）`);
  console.log(`✓ 正式版已放回最新（${main}）`);
} catch (e) {
  console.warn(`⚠️ 正式版放回最新失敗：${e.message}\n   在下次正式部署前，不要在 Cloudflare 後台改金鑰或變數，否則正式站會變成預覽版！`);
}
wrangler(["versions", "deploy", `${main}@100%`, `${id}@0%`, "--yes", "--message", `正式版 100%＋預覽版 0%（${branch}）`]);
const rec = JSON.stringify({ id, sha: head, branch, note, at: new Date().toISOString() });
wrangler(["kv", "key", "put", PREVIEW_KEY, rec, "--namespace-id", SHARED_KV, "--remote"]);
setPreviewRule(id);
console.log(`\n👀 預覽版已更新（${head.slice(0, 7)}，${branch}）：https://learn.hglobal1985.com/preview`);
