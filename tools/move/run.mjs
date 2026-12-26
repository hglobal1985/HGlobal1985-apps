/**
 * 搬資料第 2 步：把本機的舊資料換成新的樣子（全部在本機做，不連雲端）。
 * 用法：node --no-warnings tools/move/run.mjs <舊資料資料夾> <新資料資料夾> [--only 區1,區2] [--now 2026-12-26T00:00:00Z] [--strict]
 * 跑完：新資料資料夾裡有新的資料庫檔案、報告.md、report.json。--strict＝有任何對不上、沒人認領就算失敗（上線那次一定要加）。
 */
import { readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { makeNew, openOld, stampVersions } from "./lib/dbs.mjs";
import { makeMove, reportText } from "./lib/frame.mjs";
import { saveLeft } from "./lib/left.mjs";

const args = process.argv.slice(2);
const opt = (name) => (args.includes(name) ? args.splice(args.indexOf(name), 2)[1] : null);
const only = opt("--only")?.split(",");
const now = opt("--now") ?? new Date().toISOString();
const strict = args.includes("--strict");
const [from, to] = args.filter((a) => !a.startsWith("--"));
if (!from || !to) throw new Error("用法：node tools/move/run.mjs <舊資料資料夾> <新資料資料夾>");

const started = Date.now();
const old = openOld(from);
const out = makeNew(to);
const dir = new URL("./domains/", import.meta.url);
const all = await Promise.all(readdirSync(dir).filter((f) => f.endsWith(".mjs")).sort().map(async (f) => (await import(new URL(f, dir))).default));
// 只跑幾區時，它們要等的區也一起跑
const need = new Set();
const add = (n) => {
  const d = all.find((x) => x.name === n);
  if (!d) throw new Error(`沒有「${n}」這一區`);
  if (!need.has(n)) for (const a of (need.add(n), d.after ?? [])) add(a);
};
for (const n of only ?? all.map((d) => d.name)) add(n);

const move = makeMove({ old, out, now, log: console.log });
const report = await move.run(all.filter((d) => need.has(d.name)));
saveLeft(out.learn, report);
stampVersions(out.learn, now);
for (const d of Object.values(out)) d.close();
writeFileSync(join(to, "report.json"), JSON.stringify(report, null, 1));
writeFileSync(join(to, "報告.md"), reportText(report));
console.log(`完成（${((Date.now() - started) / 1000).toFixed(1)} 秒）：對不上 ${report.problems.length}、沒人認領的舊表 ${report.nobody.length}、沒人認領的設定 ${report.freeKeys.length}、沒搬 ${report.skipped.length} 筆 → ${join(to, "報告.md")}`);
for (const p of report.problems.slice(0, 20)) console.log(`  ✗ ${p.area}：${p.text}`);
if (strict && (report.problems.length || report.nobody.length || report.freeKeys.length)) process.exitCode = 1;
