#!/usr/bin/env node
// 舊功能總清單的核對工具（上線門檻）。
//   node tools/check-list.mjs                核對有沒有漏：每個舊網址、頁面、排程…都要出現在 docs/new/list 裡，少一個就失敗
//   node tools/check-list.mjs --left [3]     每一位還有幾項沒打勾（加號碼就把那一位沒打勾的列出來）
//   node tools/check-list.mjs --find 字      哪幾列提到這個字（網址、頁面、規則代號、功能都可以）
//   node tools/check-list.mjs --rule ui-modules#45   印出那一條規則的全文
//   node tools/check-list.mjs --done         上線前用：有任何一項沒打勾也算失敗
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { rulesOf, scan } from "./list/scan.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const DIR = path.join(ROOT, "docs/new/list");
const SOURCES = JSON.parse(fs.readFileSync(path.join(ROOT, "tools/list/sources.json"), "utf8"));
const FILES = ["0-帶頭.md", "1-會員.md", "2-看.md", "3-後台.md", "4-編.md", "5-說.md", "6-走.md", "拿掉.md"];
/** 清單裡反引號開頭的字 → 是哪一種來源。沒有開頭字的是舊網址（GET /…）和規則（檔名#號碼）。 */
const KINDS = ["會員中心排程", "會員中心表", "會員中心", "聊天表", "頁", "排程", "佇列", "通知", "設定", "LINE", "表", "新"];

function readRows() {
  const rows = [];
  for (const file of FILES) {
    const lines = fs.readFileSync(path.join(DIR, file), "utf8").split("\n");
    let part = "";
    lines.forEach((line, i) => {
      if (line.startsWith("## ")) part = line.slice(3);
      const m = line.match(/^\| (?:\[([ x])\] )?([0-6X]-\d+) \| (.*) \|$/);
      if (!m) return;
      const [what, old, rules, where, note] = m[3].split(" | ").map((c) => c.trim());
      rows.push({ id: m[2], file, line: i + 1, part, done: m[1] === undefined ? null : m[1] === "x", what, old, rules, where, note, raw: line });
    });
  }
  return rows;
}

/** 把每一列提到的東西收成「種類 → 名稱 → 哪幾列」。 */
function collect(rows) {
  const seen = Object.fromEntries([...KINDS, "網址", "規則"].map((k) => [k, new Map()]));
  const put = (kind, name, id) => seen[kind].set(name, [...(seen[kind].get(name) ?? []), id]);
  for (const r of rows) {
    for (const [, t] of r.raw.matchAll(/`([^`]+)`/g)) {
      const kind = KINDS.find((k) => t.startsWith(`${k} `));
      const rule = t.match(/^([a-z-]+)#([\d,-]+)$/);
      if (kind) put(kind, t.slice(kind.length + 1), r.id);
      else if (/^(GET|POST|PUT|PATCH|DELETE) \//.test(t)) put("網址", t, r.id);
      else if (rule) for (const n of numbers(rule[2])) put("規則", `${rule[1]}#${n}`, r.id);
    }
  }
  return seen;
}

const numbers = (text) => text.split(",").flatMap((p) => {
  const [a, b = a] = p.split("-").map(Number);
  return Array.from({ length: b - a + 1 }, (_, i) => a + i);
});

async function check(rows) {
  const seen = collect(rows);
  let live = {};
  // 舊網站的程式還在時，再掃一次：有人改了舊網站也抓得到。之後拆掉舊程式就只用快照。
  if (fs.existsSync(path.join(ROOT, "apps/launch/src/api.ts"))) live = await scan(ROOT);
  let bad = 0;
  const report = (label, all) => {
    const miss = all.filter((x) => !seen[label].has(x));
    bad += miss.length;
    console.log(`${miss.length ? "✗" : "✓"} ${label}：${all.length} 個${miss.length ? `，清單裡沒有 ${miss.length} 個：${miss.join("、")}` : "，都在清單裡"}`);
  };
  for (const kind of ["網址", ...KINDS]) report(kind, [...new Set([...(SOURCES[kind] ?? []), ...(live[kind] ?? [])])]);
  report("規則", Object.entries(SOURCES.規則).flatMap(([f, n]) => Array.from({ length: n }, (_, i) => `${f}#${i + 1}`)));
  // 反過來：清單寫了不存在的東西（打錯字），也要改掉，不然以為有對到
  for (const kind of ["網址", ...KINDS]) {
    const ok = new Set([...(SOURCES[kind] ?? []), ...(live[kind] ?? [])]);
    const wrong = [...seen[kind]].filter(([x]) => !ok.has(x));
    bad += wrong.length;
    if (wrong.length) console.log(`✗ ${kind}：清單寫了不存在的 ${wrong.map(([x, ids]) => `${x}（${ids.join("、")}）`).join("、")}`);
  }
  const ids = rows.map((r) => r.id);
  const twice = ids.filter((x, i) => ids.indexOf(x) !== i);
  if (twice.length) { bad += twice.length; console.log(`✗ 編號重複：${twice.join("、")}`); }
  return bad;
}

function left(rows, who) {
  let open = 0;
  for (const file of FILES) {
    const mine = rows.filter((r) => r.file === file && r.done !== null);
    if (!mine.length) continue;
    const todo = mine.filter((r) => !r.done);
    open += todo.length;
    console.log(`${file.replace(".md", "")}：共 ${mine.length} 項，還有 ${todo.length} 項沒打勾`);
    if (who === file[0]) for (const r of todo) console.log(`  ${r.id} ${r.part} › ${r.what}`);
  }
  console.log(open ? `合計還有 ${open} 項` : "全部打勾了");
  return open;
}

/** 規則的號碼是照當時那一版規則檔數的，所以從那一版讀，之後規則檔有增減也不會對錯條。 */
function printRule(id) {
  const [file, no] = id.split("#");
  const rel = `docs/rules/${file}.md`;
  let text;
  try { text = execFileSync("git", ["show", `${SOURCES.規則的版本}:${rel}`], { cwd: ROOT, encoding: "utf8", maxBuffer: 1 << 26 }); }
  catch { text = fs.readFileSync(path.join(ROOT, rel), "utf8"); }
  const rule = rulesOf(text)[Number(no) - 1];
  console.log(rule ? `${id}\n${rule.body}` : `沒有這一條：${id}`);
}

const [flag, value] = process.argv.slice(2);
const rows = readRows();
if (flag === "--rule") for (const id of process.argv.slice(3)) printRule(id);
else if (flag === "--find") for (const r of rows.filter((r) => r.raw.includes(value))) console.log(`${r.id} ${r.what}\n    新的位置：${r.where}  ${r.note ?? ""}`);
else if (flag === "--left") left(rows, value);
else {
  const bad = await check(rows);
  console.log("");
  const open = left(rows);
  // 後台選單上有、畫面還沒做的頁（名單在 apps/app/tests/shell.test.ts）。
  const soon = fs.readFileSync(path.join(ROOT, "apps/app/tests/shell.test.ts"), "utf8").match(/const SOON[^=]*= \[([^\]]*)\]/)?.[1].match(/"\/admin\/[^"]+"/g) ?? [];
  if (flag === "--done" && soon.length) console.log(`✗ 後台還有 ${soon.length} 頁沒有畫面：${soon.join("、")}`);
  if (bad) console.log(`\n清單有 ${bad} 個地方要補`);
  process.exitCode = bad || (flag === "--done" && (open || soon.length)) ? 1 : 0;
}
