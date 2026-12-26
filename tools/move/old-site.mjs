/**
 * 舊版封存：把舊網站每一頁的畫面（打碼資料拍的，沒有真的會員資料）做成後台「舊版封存」看得到的樣子。
 *   node --no-warnings tools/move/old-site.mjs <截圖資料夾> <輸出資料夾>        只做成檔案（本機看畫面用）
 *   NODE_USE_ENV_PROXY=1 node --no-warnings tools/move/old-site.mjs <截圖資料夾> <輸出資料夾> --put   再放進檔案桶 old-site/
 * 要在拆掉舊程式（apps/mobile）以前跑：每一頁的程式在哪裡是從那裡查出來的。
 */
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { bucket, each } from "../../apps/learn/scripts/cloud.mjs";

const ROOT = fileURLToPath(new URL("../..", import.meta.url));
const OLD = join(ROOT, "apps/mobile/app");
const read = (p) => readFileSync(p, "utf8");
/** 主要的幾頁：功能清單寫的是「在做什麼」，這裡給它平常叫的名字。 */
const MAIN = { "/": "首頁（短影音）", "/courses": "課程", "/search": "搜尋", "/learning": "我的學習", "/me": "我", "/notices": "通知" };

/** 截圖的檔名（tabs-courses、admin-usage…）→ 舊程式的檔案。 */
export function codeFiles(files) {
  const out = new Map();
  for (const f of files) {
    const p = f.replace(/\.tsx$/, "");
    const name = p.replace(/[()[\].]/g, "").replaceAll("/", "-");
    out.set(name, `apps/mobile/app/${f}`);
    if (name.endsWith("-index") && !out.has(name.slice(0, -6))) out.set(name.slice(0, -6), `apps/mobile/app/${f}`);
  }
  return out;
}
/** 舊截圖的 index.md → 一頁一筆。names＝舊後台頁的中文名字、items＝功能清單的號碼 → 那一項在做什麼。 */
export function pagesOf(md, { code, names, items }) {
  return md.split("\n").filter((l) => l.startsWith("| `")).flatMap((l) => {
    const [, path, note, files, nos] = l.split("|").map((x) => x.trim());
    const url = path.replaceAll("`", "").replace(/([?&]\w+=)[0-9a-f]{8}-[0-9a-f-]{27}/g, "$1…"); // 會員編號不留
    const shots = {};
    for (const f of files.split("、")) {
      const m = /^(admin|partner|consumer|guest)\/(.+)\.jpg(（＋-長）)?$/.exec(f);
      if (m) shots[m[1]] = [`${m[2]}.jpg`, ...(m[3] ? [`${m[2]}-長.jpg`] : [])];
    }
    const first = Object.values(shots)[0]?.[0];
    if (!first) return [];
    const no = nos.split(/\s+/).filter((x) => /^\d-\d{3}$/.test(x));
    const what = no.map((n) => items.get(n)).filter(Boolean);
    const name = names.get(url.split("?")[0]) ?? what[0]?.split(/[：，（]/)[0] ?? url;
    return [{ name: note && note !== "—" ? `${name}・${note}` : name, url, what, code: code.get(first.replace(/(@.*)?\.jpg$/, "")) ?? "", shots }];
  });
}
/** 檔案改成短的英文編號（中文檔名放在雲端不好處理）；同一張只放一次。 */
export function numbered(pages) {
  const at = new Map();
  const id = (who, f) => {
    const k = `${who}/${f}`;
    if (!at.has(k)) at.set(k, `${at.size + 1}.jpg`);
    return at.get(k);
  };
  return { pages: pages.map((p) => ({ ...p, shots: Object.fromEntries(Object.entries(p.shots).map(([who, list]) => [who, list.map((f) => id(who, f))])) })), files: at };
}

async function main([from, to, put]) {
  const walk = (d) => readdirSync(d, { withFileTypes: true }).flatMap((x) => (x.isDirectory() ? walk(join(d, x.name)) : /\.tsx$/.test(x.name) && !/^[_+]/.test(x.name) ? [relative(OLD, join(d, x.name))] : []));
  const names = new Map([...Object.entries(MAIN), ...read(join(ROOT, "apps/mobile/src/features/settings/menu.ts")).matchAll(/item\("([^"]+)", "([^"]+)"/g).map((m) => [`/${m[1]}`, m[2]])]);
  const items = new Map();
  for (const f of readdirSync(join(ROOT, "docs/new/list"))) for (const m of read(join(ROOT, "docs/new/list", f)).matchAll(/^\| \[.\] (\d-\d{3}) \| (.+?) \|/gm)) items.set(m[1], m[2]);
  const { pages, files } = numbered(pagesOf(read(join(from, "index.md")), { code: codeFiles(walk(OLD)), names, items }));
  mkdirSync(to, { recursive: true });
  const miss = [];
  for (const [src, name] of files) {
    if (existsSync(join(from, src))) copyFileSync(join(from, src), join(to, name));
    else miss.push(src);
  }
  writeFileSync(join(to, "index.json"), JSON.stringify({ version: /線上版 ([0-9a-f]{7,})/.exec(read(join(from, "index.md")))?.[1] ?? "", pages }));
  console.log(`做好了：${pages.length} 頁、${files.size - miss.length} 張圖${miss.length ? `，少了 ${miss.join("、")}` : ""}；查不到程式檔案的：${pages.filter((p) => !p.code).map((p) => p.url).join("、") || "沒有"}`);
  if (put !== "--put") return;
  const b = bucket("hg-learn-files");
  const list = readdirSync(to);
  await each(list, 8, (f) => b.put(`old-site/${f}`, readFileSync(join(to, f)), f.endsWith(".json") ? "application/json" : "image/jpeg"));
  console.log(`放進檔案桶 ${list.length} 個檔案`);
}
if (process.argv[1] === fileURLToPath(import.meta.url)) await main(process.argv.slice(2));
