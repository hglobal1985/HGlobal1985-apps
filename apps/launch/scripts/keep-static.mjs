// 把這一版的網頁程式檔留一份在雲端儲存空間 static-old/（杜杜龍 2026-12-23；線上怎麼讀見 src/old-static.ts，規則見 docs/rules/performance-ops.md）。
// 為什麼：每次更新，舊版的程式檔就從網站上消失；手機裡還開著的舊畫面，點到還沒下載過的頁面就讀不到、整頁壞掉。
// 正式部署、預覽版部署打包完都會呼叫 keepStatic()。只傳沒傳過的檔（檔名有內容編號），留 14 天、至少 10 版，更舊又沒人用的自動刪。
// 傳檔失敗只警告、不擋部署（少了這一份，頂多和以前一樣自動重新載入）。
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const BUCKET = "learn";
const ROOT = "static-old";
export const KEEP_DAYS = 14;
export const KEEP_BUILDS = 10;
const api = (path) => `https://api.cloudflare.com/client/v4/accounts/${process.env.CLOUDFLARE_ACCOUNT_ID}/r2/buckets/${BUCKET}/objects${path}`;
const auth = `Authorization: Bearer ${process.env.CLOUDFLARE_API_TOKEN ?? ""}`;
const isBuildFile = (p) => /^\/(_expo\/static|assets)\/.+\.[a-z0-9]+$/i.test(p);

/** 和 src/old-static.ts 的 oldKey 同一條規則（tests/old-static.test.ts 會一起檢查）。 */
const oldKey = (p) => `${ROOT}${p.replace(/\.{2,}/g, "_dots_")}`;

/** 這次要留哪些檔：路徑 → 內容（有壓好的就留壓好的，檔名加 .br）。 */
export function buildFiles(files) {
  const out = new Map();
  for (const [p, f] of Object.entries(files)) if (isBuildFile(p)) out.set(`${oldKey(p)}${f.br ? ".br" : ""}`, f.br ?? f.data);
  return out;
}

/**
 * 哪些可以刪（純計算，tests/old-static.test.ts）：
 * builds＝[{ key, at, files }]（at＝毫秒）；objects＝[{ key, at }]。最近 KEEP_DAYS 天的版本、和最新的 KEEP_BUILDS 版都留著；
 * 檔案沒有任何留著的版本在用、而且傳上去也超過 KEEP_DAYS 天，才刪。
 */
export function toDelete(builds, objects, now) {
  const old = now - KEEP_DAYS * 86400_000;
  const sorted = [...builds].sort((a, b) => b.at - a.at);
  const kept = sorted.filter((b, i) => i < KEEP_BUILDS || b.at > old);
  if (!kept.length) return []; // 一版都讀不到：可能是讀取失敗，什麼都不刪
  const used = new Set(kept.flatMap((b) => [b.key, ...b.files]));
  return objects.filter((o) => o.key.startsWith(`${ROOT}/`) && !used.has(o.key) && o.at < old).map((o) => o.key);
}

/** 一次平行跑很多個請求（一支 curl，走系統設定的代理）。jobs＝[{ url, method, file?, type?, out? }]。 */
function curlAll(jobs, dir) {
  if (!jobs.length) return;
  const q = (v) => `"${v.replaceAll("\\", "\\\\").replaceAll('"', '\\"')}"`;
  const cfg = jobs
    .map((j) => [`url = ${q(j.url)}`, `header = ${q(auth)}`, j.file ? `upload-file = ${q(j.file)}` : `request = ${j.method}`, j.type ? `header = ${q(`Content-Type: ${j.type}`)}` : "", `output = ${q(j.out ?? "/dev/null")}`, "fail", "retry = 3", "globoff", "silent", "show-error"].filter(Boolean).join("\n"))
    .join("\nnext\n");
  const file = join(dir, "curl.cfg");
  writeFileSync(file, cfg, { mode: 0o600 });
  execFileSync("curl", ["--parallel", "--parallel-max", "12", "--parallel-immediate", "--fail-early", "-K", file], { stdio: ["ignore", "ignore", "inherit"] });
}
function listAll() {
  const out = [];
  let cursor = "";
  for (let i = 0; i < 50; i++) {
    const r = JSON.parse(execFileSync("curl", ["-sS", "-m", "60", "-H", auth, api(`?prefix=${ROOT}/&per_page=1000${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`)], { encoding: "utf8", maxBuffer: 64 << 20 }));
    if (!r.success) throw Error(JSON.stringify(r.errors));
    for (const o of r.result) out.push({ key: o.key, at: Date.parse(o.last_modified) });
    cursor = r.result_info?.is_truncated ? r.result_info.cursor : "";
    if (!cursor) break;
  }
  return out;
}

/** files＝打包好的檔案表（.generated/static-files.js 的 files）；label＝版本編號。 */
export function keepStatic(files, label) {
  const dir = mkdtempSync(join(tmpdir(), "keep-static-"));
  try {
    const want = buildFiles(files);
    const objects = listAll();
    const has = new Set(objects.map((o) => o.key));
    const add = [...want].filter(([key]) => !has.has(key));
    const up = (key, data, i) => {
      const file = join(dir, `f${i}`);
      writeFileSync(file, data);
      return { url: api(`/${encodeURIComponent(key)}`), file, type: "application/octet-stream" };
    };
    // 檔案先傳完，最後才寫「這一版有哪些檔」：傳到一半中斷也不會留下對不上的清單。
    curlAll(add.map(([key, data], i) => up(key, Buffer.from(data, "base64"), i)), dir);
    const now = Date.now();
    const mine = `${ROOT}/_builds/${new Date(now).toISOString().replace(/[:.]/g, "-")}-${label}.json`;
    curlAll([up(mine, JSON.stringify({ at: now, files: [...want.keys()] }), "m")], dir);
    console.log(`✓ 這一版的程式檔已留一份（共 ${want.size} 個，新傳 ${add.length} 個）：更新後舊畫面照常能用`);
    // 清掉太舊的
    const lists = objects.filter((o) => o.key.startsWith(`${ROOT}/_builds/`));
    if (lists.length < KEEP_BUILDS) return;
    const got = join(dir, "b");
    mkdirSync(got);
    curlAll(lists.map((o, i) => ({ url: api(`/${encodeURIComponent(o.key)}`), method: "GET", out: join(got, `${i}.json`) })), dir);
    if (readdirSync(got).length !== lists.length) return console.warn("⚠️ 有幾版的清單讀不到，這次先不清舊檔。");
    const builds = lists.map((o, i) => ({ key: o.key, ...JSON.parse(readFileSync(join(got, `${i}.json`), "utf8")) }));
    builds.push({ key: mine, at: now, files: [...want.keys()] });
    const gone = toDelete(builds, objects, now);
    curlAll(gone.map((key) => ({ url: api(`/${encodeURIComponent(key)}`), method: "DELETE" })), dir);
    if (gone.length) console.log(`✓ 清掉 ${gone.length} 個超過 ${KEEP_DAYS} 天、已經沒有版本在用的舊檔`);
  } catch (e) {
    console.warn("⚠️ 沒能留下這一版的程式檔（不影響部署，更新後舊畫面會改成自動重新載入）：", e.message);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

/** 部署腳本用：留下剛打包好的這一版。 */
export async function keepThisBuild(sha) {
  const { files } = await import(new URL("../.generated/static-files.js", import.meta.url).href);
  keepStatic(files, sha.slice(0, 7));
}
