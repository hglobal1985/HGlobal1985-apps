/**
 * 誰最佔空間：npm run size -w @hg/app [-- 檔名開頭 層數 前幾名]
 *   npm run size -w @hg/app                 第一包，每個套件一行
 *   npm run size -w @hg/app -- index- 6 60  第一包，細到每個檔
 * 想知道某個檔是誰帶進來的：HG_WHO=檔名的一部分 npm run size -w @hg/app
 * 用的是「來源對照表」：每個 js 檔裡，每個原始檔佔多少字（還沒壓縮）。
 */
import { execFileSync } from "node:child_process";
import { readdirSync, readFileSync, rmSync, statSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";

const HERE = fileURLToPath(new URL("../", import.meta.url));
const ROOT = fileURLToPath(new URL("../../../", import.meta.url));
const [want = "index-", depth = "2", top = "30"] = process.argv.slice(2);
const out = join(HERE, ".expo/size");
rmSync(out, { recursive: true, force: true });
const log = execFileSync("npx", ["expo", "export", "--platform", "web", "--source-maps", "--output-dir", out, ...(process.env.HG_WHO ? ["--clear"] : [])], { cwd: HERE, encoding: "utf8", stdio: ["ignore", "pipe", "inherit"], env: { ...process.env, CI: "1", EXPO_NO_TELEMETRY: "1" } });
if (process.env.HG_WHO) console.log([...new Set(log.split("\n").filter((l) => l.startsWith("帶進來的是")))].join("\n").replaceAll(ROOT, ""));

const dir = join(out, "_expo/static/js/web");
const js = readdirSync(dir).filter((f) => f.endsWith(".js"));
console.log("壓縮後最大的檔：");
for (const [f, n] of js.map((f) => [f, gzipSync(readFileSync(join(dir, f)), { level: 9 }).length / 1024]).sort((a, b) => b[1] - a[1]).slice(0, 12)) console.log(`${n.toFixed(1).padStart(7)} KB  ${f}`);

/** 來源對照表的數字寫法（VLQ）：一段文字解成一串數字。 */
const B64 = Object.fromEntries([..."ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/"].map((c, i) => [c, i]));
function numbers(seg) {
  const v = [];
  let shift = 0;
  let value = 0;
  for (const ch of seg) {
    const d = B64[ch];
    value += (d & 31) << shift;
    if (d & 32) shift += 5;
    else {
      v.push(value & 1 ? -(value >> 1) : value >> 1);
      value = shift = 0;
    }
  }
  return v;
}
// 錄影那一包的檔名也是 index- 開頭：沒指定時，以網頁真的先載入的那一包為準。
const first = /\/(index-[0-9a-f]+\.js)/.exec(readFileSync(join(out, "index.html"), "utf8"))?.[1];
const file = want === "index-" && first ? first : js.filter((f) => f.startsWith(want)).sort((a, b) => statSync(join(dir, b)).size - statSync(join(dir, a)).size)[0];
if (!file) throw new Error(`沒有 ${want} 開頭的檔`);
const lines = readFileSync(join(dir, file), "utf8").split("\n");
const map = JSON.parse(readFileSync(join(dir, `${file}.map`), "utf8"));
const size = new Map();
for (const { map: m, offset } of map.sections ?? [{ map, offset: { line: 0, column: 0 } }]) {
  let src = 0;
  m.mappings.split(";").forEach((ln, i) => {
    let col = i ? 0 : offset.column;
    const segs = ln.split(",").filter(Boolean).map((s) => {
      const v = numbers(s);
      col += v[0];
      if (v.length > 1) src += v[1];
      return [col, v.length > 1 ? m.sources[src] : null];
    });
    const end = (lines[offset.line + i] ?? "").length;
    segs.forEach(([c, s], k) => size.set(s, (size.get(s) ?? 0) + (segs[k + 1]?.[0] ?? end) - c));
  });
}
const group = new Map();
for (const [s, n] of size) {
  const p = (s ?? "（打包工具自己的）").replace(/^.*node_modules\//, "套件/").replace(ROOT, "").replace(/^\//, "");
  const k = p.split("/").slice(0, Number(depth) + (p.startsWith("套件/@") ? 1 : 0)).join("/");
  group.set(k, (group.get(k) ?? 0) + n);
}
console.log(`\n${file} 裡面：`);
for (const [k, n] of [...group].sort((a, b) => b[1] - a[1]).slice(0, Number(top))) console.log(`${(n / 1024).toFixed(1).padStart(7)} KB  ${k}`);
