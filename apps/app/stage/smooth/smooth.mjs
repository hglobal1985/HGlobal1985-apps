/**
 * 短影音順不順：
 *   node apps/app/stage/smooth/smooth.mjs                     考一次；及格就把「現在這個樣子考過了」記進 seal.json，要一起提交
 *   node apps/app/stage/smooth/smooth.mjs --seal "真機的結果"   考過以後重新封存。一定要杜杜龍用真的 iPad 滑過、說可以，才准用
 *   node apps/app/stage/smooth/smooth.mjs --restore [幾次以前]  播放核心換回封存的樣子（不寫＝最近一次；1＝再前一次），其他檔案都不動
 * 要有 Playwright（NODE_PATH 找得到就好）。
 */
import { execFileSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { BOOK, CORE, ROOT, around, book, changed, prints, whyNot } from "./seal.ts";

const [flag, more] = process.argv.slice(2);
const git = (...a) => execFileSync("git", a, { cwd: ROOT, encoding: "utf8" }).trim();
const today = new Date(Date.now() + 8 * 3600_000).toISOString().slice(0, 10);
const save = (b) => writeFileSync(join(ROOT, BOOK), `${JSON.stringify(b, null, 1)}\n`);
const stop = (text) => (console.error(text), process.exit(1));

if (flag === "--restore") {
  // 每一次封存都是一個提交；從那個提交拿回這幾個檔
  const want = book().封存[Number(more ?? 0)] ?? stop("沒有那麼早的封存");
  const at = git("log", "--format=%H", "--", BOOK).split("\n").find((c) => JSON.stringify(JSON.parse(git("show", `${c}:${BOOK}`)).封存[0]) === JSON.stringify(want));
  if (!at) stop("找不到那一次封存的提交，先補抓完整的紀錄：git fetch --unshallow origin main");
  git("checkout", at, "--", ...CORE);
  const b = book();
  save({ ...b, 封存: [want, ...b.封存.filter((x) => JSON.stringify(x) !== JSON.stringify(want))] });
  const left = changed();
  if (left.length) stop(`還是不一樣：${left.join("、")}`);
  console.log(`播放核心換回 ${want.日期} 封存的樣子了（${at.slice(0, 7)}）。接著再考一次：node apps/app/stage/smooth/smooth.mjs`);
  process.exit(0);
}
if (flag === "--seal" && !(more?.length >= 10)) stop('要寫真機的結果，例如：--seal "2026-12-27 杜杜龍 iPad 上下滑 55 次，每次 0.35 秒內就動"');

const { exam } = await import("./exam.mjs");
const { LIMITS, below } = await import("./limits.ts");
let score;
let bad;
for (let i = 1; i <= 3; i++) {
  score = await exam();
  bad = below(score);
  console.log(`第 ${i} 次：${Object.entries(score).map(([k, v]) => `${k} ${v}${k in LIMITS ? `（標準 ${LIMITS[k]}）` : ""}`).join("、")}`);
  if (!bad.length) break;
  console.log(`  沒過：${bad.join("；")}${i < 3 ? "。電腦忙的時候會慢，再考一次" : ""}`);
}
if (bad.length) stop("考三次都比封存的標準差，不可以上線。這次改的東西讓短影音變慢了。");
const b = book();
b.考過 = { 日期: today, 樣子: around(), 成績: score };
if (flag === "--seal") b.封存 = [{ 日期: today, 真機: more, 成績: score, 檔案: prints() }, ...b.封存];
save(b);
console.log(flag === "--seal" ? "考過了，已經重新封存。" : (whyNot() ?? "考過了，和封存的一樣順。記錄在 seal.json，一起提交。"));
process.exit(whyNot() ? 1 : 0);
