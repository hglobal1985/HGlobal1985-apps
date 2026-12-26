/**
 * 逐項核對的證據：docs/new/list/證據.txt 每一行「編號 證據 證據…」，每一個證據都要真的在新網站的程式裡找得到。
 *   node --no-warnings tools/check-proof.mjs            找不到的、缺「真的在做事的程式」的，全部列出來
 *   node --no-warnings tools/check-proof.mjs --miss 5   第 5 區已打勾、還沒寫證據的
 * 證據的寫法：/路徑＝行動大學後端登記的網址　id:路徑＝會員中心內部窗口　v1:/路徑＝會員中心舊接法　頁:/路徑＝打得開的頁
 *   時:名字＝排程　工:名字＝背景工作　提:名字＝主動提醒　待:名字＝「今天」的待辦　通:名字＝通知種類　表:名字＝資料表
 *   用:檔案#名字＝那個檔有做這個功能（export），而且別的檔真的有用到它（沒人用的不算）　看:檔案#字＝程式裡真的有這個字
 *   （檔案從 apps/app/src/features 起算；d/＝apps/learn/src/domains、srv/＝apps/learn/src、st/＝apps/app/stage、app/＝apps/app/src、sh/＝packages/shared/src、kit/＝packages/kit/src、id/＝apps/id/src、sw/＝apps/app/sw、mv/＝tools/move）
 */
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { basename, join } from "node:path";
import { PAGES } from "../packages/shared/src/pages/index.ts";

const root = join(import.meta.dirname, "..");
const list = join(root, "docs/new/list");
const read = (p) => readFileSync(join(root, p), "utf8");
const walk = (d) => readdirSync(d).flatMap((n) => (statSync(join(d, n)).isDirectory() ? walk(join(d, n)) : [join(d, n)]));
const code = (d) => walk(join(root, d)).filter((f) => /\.tsx?$/.test(f)).map((f) => readFileSync(f, "utf8")).join("\n");
const srv = code("apps/learn/src"), id = code("apps/id/src");
const all = (text, re) => new Set([...text.matchAll(re)].map((m) => m[1]));
const routes = all(srv, /\b(?:get|post|put|del)\("(\/[^"]+)"/g);
const idPaths = all(id, /^\s*"([a-z]+\/[a-z/-]+)":/gm);
const v1 = all(id, /"(?:GET|POST|PUT|PATCH|DELETE)", "(\/[^"]+)"/g);
const crons = all(srv, /name: "([a-z]+\.[\w.-]+)", label: /g);
const jobs = all(srv, /"([a-z]+\.[\w.-]+)": \{ label: /g);
const kinds = all(srv, /kind: "([\w.-]+)"/g);
const tables = all(srv + id, /^\s*([a-z][a-z0-9_]+): \{ what: /gm);
const types = all(code("packages/shared/src/notice-types"), /^\s+([a-z_]+): \{ label: /gm);
const PLACE = { "d/": "apps/learn/src/domains/", "sw/": "apps/app/sw/", "srv/": "apps/learn/src/", "st/": "apps/app/stage/", "app/": "apps/app/src/", "sh/": "packages/shared/src/", "kit/": "packages/kit/src/", "id/": "apps/id/src/", "mv/": "tools/move/", "dep/": "apps/learn/scripts/", "guard/": "apps/guard/src/" };
const page = (p) => {
  if (p.startsWith("/admin")) return existsSync(join(root, "apps/app/pages", `${p}.tsx`)) || existsSync(join(root, "apps/app/pages", p, "index.tsx")) || PAGES.some((x) => x.path === p && p === "/admin");
  return [`${p}.tsx`, `${p}/index.tsx`, `/(tabs)${p}.tsx`, `/(tabs)${p}/index.tsx`].some((f) => existsSync(join(root, "apps/app/app", f)));
};
/** 「檔案#字」→ 真正的檔案位置和那個字。 */
const where = (v) => {
  const [file, ...word] = v.split("#");
  const at = Object.keys(PLACE).find((k) => file.startsWith(k));
  return [join(root, at ? PLACE[at] + file.slice(at.length) : `apps/app/src/features/${file}`), word.join("#")];
};
let sources = null;
const SOURCES = () => (sources ??= ["apps/learn/src", "apps/id/src", "apps/guard/src", "apps/app/src", "apps/app/app", "apps/app/pages", "apps/app/stage", "apps/app/sw", "packages/shared/src", "packages/kit/src", "packages/member-kit/src"].filter((d) => existsSync(join(root, d))).flatMap((d) => walk(join(root, d)).filter((f) => /\.tsx?$/.test(f)).map((f) => [f, readFileSync(f, "utf8")])));
const LOOK = {
  id: (v) => idPaths.has(v), v1: (v) => v1.has(v), 頁: page, 時: (v) => crons.has(v), 工: (v) => jobs.has(v), 提: (v) => kinds.has(v), 待: (v) => kinds.has(v), 通: (v) => types.has(v), 表: (v) => tables.has(v),
  看: (v) => { const [path, word] = where(v); return !!word && existsSync(path) && readFileSync(path, "utf8").includes(word) || (!!word && existsSync(path) && readFileSync(path, "utf8").includes(word.replaceAll("_", " "))); },
  用: (v) => {
    const [path, name] = where(v);
    if (!name || !existsSync(path) || !new RegExp(`^export (?:default )?(?:async )?(?:function\\*?|const|class) ${name}\\b`, "m").test(readFileSync(path, "utf8"))) return false;
    // 整頁的（export default）別人是用檔名接的
    if (new RegExp(`^export default (?:async )?function ${name}\\b`, "m").test(readFileSync(path, "utf8"))) return SOURCES().some(([, text]) => new RegExp(`/${basename(path).replace(/\.tsx?$/, "")}(?:\\.tsx?)?"`).test(text));
    return SOURCES().some(([f, text]) => f !== path && new RegExp(`\\b${name}\\b`).test(text));
  },
};
/** 這個證據在不在；純頁面、純資料表不算「真的在做事」。 */
const good = (t) => (t.startsWith("/") ? routes.has(t) : (LOOK[t.split(":")[0]]?.(t.slice(t.indexOf(":") + 1)) ?? false));
const acts = (t) => !/^(頁|表):/.test(t);

const proof = new Map(readFileSync(join(list, "證據.txt"), "utf8").split("\n").filter((l) => /^\d-\d{3} /.test(l)).map((l) => { const [k, ...v] = l.trim().split(/\s+/); return [k, v]; }));
const done = readdirSync(list).filter((n) => /^\d-/.test(n)).flatMap((n) => [...readFileSync(join(list, n), "utf8").matchAll(/^\| \[x\] (\d-\d{3}) \| ([^|]*)/gm)].map((m) => [m[1], m[2].trim()]));
const args = process.argv.slice(2);
if (args.includes("--miss")) {
  const z = args[args.indexOf("--miss") + 1];
  for (const [k, say] of done) if (k.startsWith(`${z}-`) && !proof.has(k)) console.log(k, say);
} else {
  let bad = 0;
  for (const [k, v] of proof) {
    if (v[0] === "不做") continue;
    const lost = v.filter((t) => !good(t));
    if (lost.length || !v.some(acts)) (bad++, console.log(`✗ ${k} ${lost.length ? `找不到：${lost.join("　")}` : "沒有寫真的在做事的程式"}`));
  }
  const by = (z) => done.filter(([k]) => k.startsWith(`${z}-`));
  console.log(`證據 ${proof.size} 項，${bad ? `${bad} 項對不到` : "全部對得到"}；${["0", "1", "2", "3", "4", "5", "6"].map((z) => `${z}：${by(z).filter(([k]) => proof.has(k)).length}／${by(z).length}`).join("　")}`);
  if (bad) process.exitCode = 1;
}
