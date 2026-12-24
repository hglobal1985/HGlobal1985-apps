// 預覽版部署（杜杜龍 2026-12-13 同意：固定網址、資料共用正式站；原理見 src/preview.ts）。
// 用法：在自己的分支提交後執行 npm run preview -w @learn/launch（可加 -- --note "這次要給杜杜龍看什麼"）。
// 做的事：打包 → 套用資料庫 migration（共用正式資料庫，所以 migration 一定要「舊版正式站也能照常運作」）→
// 上傳一個新版本（不直接上線）→ 部署成「正式版 100%＋預覽版 0%」→ 把預覽版編號記進 KV → 檢查正式站沒有被換掉。
// ⚠️ 預覽版存在期間，不要在 Cloudflare 後台改金鑰或變數（Cloudflare 會拿「最後一次上傳的版本」＝預覽版重新上線 100%）；
//    要改請先做一次正式部署（npm run deploy -w @learn/launch）結束預覽版。
// （2026-12-13 的「正式版複本」prod-copy.mjs 已於 2026-12-15 撤掉：Cloudflare 下載程式的 API 不認版本編號、永遠回最新上傳的版本，
//   結果「複本」其實是預覽版的程式，正式站一直在跑預覽版。）
// 杜杜龍打開 https://learn.hglobal1985.com/preview 就進入預覽模式；一般使用者完全不受影響。
// 同一時間只有一個預覽版：後上傳的蓋掉前一個。正式部署（npm run deploy）會自動結束預覽版。
import { execFileSync } from "node:child_process";
import { die, run, sh } from "../../../packages/server-shared/deploy/guard.mjs";
import { buildAll, PREVIEW_KEY, SHARED_KV, setPreviewRule } from "./build-steps.mjs";
import { keepThisBuild } from "./keep-static.mjs";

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

// 正式站（沒有預覽記號）首頁載入的程式檔名：預覽版部署前後必須一模一樣，不一樣＝正式站被換成別的版本。
const prodEntry = () => {
  try {
    return (/entry-[0-9a-f]+\.js/.exec(execFileSync("curl", ["-sS", "-m", "20", `https://learn.hglobal1985.com/?t=${Date.now()}`], { encoding: "utf8", maxBuffer: 16 << 20 })) ?? [""])[0];
  } catch {
    return "";
  }
};
const before = prodEntry();

// 用量保全（杜杜龍 2026-12-24）與 AI 每日上限：暫停時背景工作不執行、恢復後接著做、不遺失不重複付費、會員功能不受影響。沒過就不能部署。
run("node --no-warnings --test --test-reporter=dot tests/guard.test.ts tests/ai-gate.test.ts");
buildAll();
// 更新絕不登出（杜杜龍 2026-12-15，串接指令三、28 (4)）：清除登入的地方只能有兩種＋「舊版登入資料 → 新版仍然已登入」實測，沒過就不部署。
run("node ../mobile/scripts/check-login-clear.mjs");
run("node scripts/login-persist-check.mjs");
await keepThisBuild(head); // 預覽版換新、離開預覽時，開著的畫面照樣讀得到程式檔（keep-static.mjs）
run("npx --yes wrangler@4 d1 migrations apply learn-v2 --remote");
// 聊天專用資料庫（migrations-chat/）。
run("npx --yes wrangler@4 d1 migrations apply learn-chat --remote");

// 目前正式版（流量最高的那個版本）。
const status = JSON.parse(wrangler(["deployments", "status", "--json"]));
const prod = [...(status.versions ?? [])].sort((a, b) => b.percentage - a.percentage)[0]?.version_id;
if (!prod) die("讀不到目前正式版的版本編號。");

const up = wrangler(["versions", "upload", "--tag", "preview", "--message", `預覽版：${note}`.slice(0, 100), "--var", `GIT_SHA:${head}`, "--var", "PREVIEW:1", "--var", `PREVIEW_BRANCH:${branch}`, "--var", `PREVIEW_NOTE:${note || "-"}`, "--var", `PREVIEW_CHANGES:${changes || "-"}`]);
const id = /Worker Version ID:\s*([0-9a-f-]{36})/.exec(up)?.[1];
if (!id) die("上傳預覽版失敗（找不到版本編號）。");

const main = prod;
wrangler(["versions", "deploy", `${main}@100%`, `${id}@0%`, "--yes", "--message", `正式版 100%＋預覽版 0%（${branch}）`]);
const rec = JSON.stringify({ id, sha: head, branch, note, at: new Date().toISOString() });
wrangler(["kv", "key", "put", PREVIEW_KEY, rec, "--namespace-id", SHARED_KV, "--remote"]);
setPreviewRule(id);
const after = prodEntry();
if (before && after && before !== after) die(`正式站的程式在這次預覽版部署後變了（${before} → ${after}）！一般使用者可能正在看到預覽版。請立刻從最新的 main 做一次正式部署（npm run deploy -w @learn/launch）恢復。`);
console.log(before && after ? "✓ 正式站沒有被動到（首頁程式檔相同）" : "⚠️ 沒辦法確認正式站有沒有被動到（讀不到首頁），請手動確認。");
console.log(`\n👀 預覽版已更新（${head.slice(0, 7)}，${branch}）：https://learn.hglobal1985.com/preview`);
