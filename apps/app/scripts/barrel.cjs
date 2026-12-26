/**
 * 「總名單」是一個只負責轉出的檔（例如 packages/kit/src/ui/index.ts）。寫程式的人從那裡拿最方便，
 * 但打包工具會因此把名單上的每一個檔都算成「這一頁要用」。這裡在打包時把
 *   import { Button, List } from "@kit/ui"
 * 換成
 *   import { Button } from "…/ui/button.tsx"; import { List } from "…/ui/list";
 */
const fs = require("node:fs");
const path = require("node:path");

const ROOT = path.resolve(__dirname, "../../..");
/** 名稱 → 總名單的檔案。 */
const BARRELS = {
  "@kit/ui": "packages/kit/src/ui/index.ts",
  "@kit/ui/index.ts": "packages/kit/src/ui/index.ts",
  "@kit/data": "packages/kit/src/data/index.ts",
  "@kit/session": "packages/kit/src/session/index.ts",
  "@kit/layers": "packages/kit/src/layers/index.ts",
  "@kit/theme": "packages/kit/src/theme/index.ts",
  "@kit/store": "packages/kit/src/store/index.ts",
  "@kit/feel": "packages/kit/src/feel/index.ts",
  "@kit/skin": "packages/kit/src/skin/index.ts",
  "@kit/content": "packages/kit/src/content/index.ts",
  "@shared": "packages/shared/src/index.ts",
  "@shared/index": "packages/shared/src/index.ts",
  "@shared/index.ts": "packages/shared/src/index.ts",
  // expo-router 自己的總名單會把抽屜、原生分頁…全部帶進來：網頁版也直接拿那一個檔。
  "expo-router": "node_modules/expo-router/build/exports.d.ts",
  // 讀資料的套件：只要「讀、一頁一頁讀」，其他（預先打包、串流、多筆一起讀…）不要跟進來。
  "@tanstack/react-query": "node_modules/@tanstack/react-query/build/modern/index.js",
  "@tanstack/query-core": "node_modules/@tanstack/query-core/build/modern/index.js",
};
const files = new Set();
const read = (f) => (files.add(f), fs.readFileSync(f, "utf8"));
/** 路徑沒寫副檔名的（有網頁版和手機版兩個檔），找其中一個來看它有哪些名字。 */
const real = (f) => [f, `${f}.ts`, `${f}.tsx`, `${f}.d.ts`, path.join(f, "index.ts"), path.join(f, "index.d.ts")].find((x) => fs.existsSync(x) && fs.statSync(x).isFile());

/** 這個檔轉出哪些名字：名字 → { file（不含或含副檔名，照原本寫的）, from（在那個檔裡叫什麼） } */
function namesOf(file, seen = new Set()) {
  const out = new Map();
  const here = real(file);
  if (!here || seen.has(here)) return out;
  seen.add(here);
  const src = read(here);
  const dir = path.dirname(here);
  // 先拿進來、再轉出去的寫法：import { A } from "./a"; export { A };
  const got = new Map();
  for (const m of src.matchAll(/^import\s+\{([^}]*)\}\s*from\s*["']([^"']+)["']/gm)) for (const part of m[1].split(",").map((x) => x.trim()).filter(Boolean)) got.set(part.split(/\s+as\s+/).pop(), { file: path.join(dir, m[2]), from: part.split(/\s+as\s+/)[0] });
  for (const m of src.matchAll(/^export\s+(?!type\b)\{([^}]*)\}\s*(?:from\s*["']([^"']+)["'])?/gm)) {
    for (const part of m[1].split(",").map((s) => s.trim()).filter(Boolean)) {
      if (part.startsWith("type ")) continue;
      const [from, as = from] = part.split(/\s+as\s+/);
      const deep = m[2] ? namesOf(path.join(dir, m[2]), new Set(seen)).get(from) : undefined;
      out.set(as, deep ?? (m[2] ? { file: path.join(dir, m[2]), from } : (got.get(from) ?? { file, from })));
    }
  }
  for (const m of src.matchAll(/^export\s+\*\s+from\s*["']([^"']+)["']/gm)) for (const [k, v] of namesOf(BARRELS[m[1]] ? path.join(ROOT, BARRELS[m[1]]) : path.join(dir, m[1]), seen)) if (!out.has(k)) out.set(k, v);
  for (const m of src.matchAll(/^export\s+(?:declare\s+)?(?:async\s+)?(?:const|let|function\*?|class)\s+([A-Za-z_$][\w$]*)/gm)) out.set(m[1], { file, from: m[1] });
  return out;
}
const tables = new Map();
function table(name) {
  if (!tables.has(name)) tables.set(name, BARRELS[name] ? namesOf(path.join(ROOT, BARRELS[name])) : null);
  return tables.get(name);
}

function barrelPlugin({ types: t }, { web = true } = {}) {
  return {
    name: "hg-barrel",
    visitor: {
      ImportDeclaration(p) {
        const name = p.node.source.value;
        const list = p.node.importKind === "type" || (name === "expo-router" && !web) ? null : table(name);
        if (!list) return;
        const keep = [];
        const out = new Map();
        for (const s of p.node.specifiers) {
          if (s.importKind === "type") continue;
          const hit = t.isImportSpecifier(s) ? list.get(s.imported.name ?? s.imported.value) : null;
          if (!hit) {
            keep.push(s);
            continue;
          }
          const at = out.get(hit.file) ?? [];
          at.push(t.importSpecifier(s.local, t.identifier(hit.from)));
          out.set(hit.file, at);
        }
        if (!out.size && keep.length === p.node.specifiers.length) return;
        const next = [...out].map(([f, specs]) => t.importDeclaration(specs, t.stringLiteral(f)));
        if (keep.length) next.push(t.importDeclaration(keep, p.node.source));
        p.replaceWithMultiple(next);
      },
    },
  };
}
/** 總名單改了，打包快取要重做。 */
function barrelKey() {
  for (const n of Object.keys(BARRELS)) table(n);
  const h = require("node:crypto").createHash("sha1").update(fs.readFileSync(__filename));
  // 另一個編譯外掛改了，也要全部重新編譯。
  for (const f of ["one-copy.cjs", "web-lite/interop.js"]) h.update(fs.readFileSync(path.join(__dirname, f)));
  for (const f of [...files].sort()) h.update(f).update(fs.readFileSync(f));
  return h.digest("hex").slice(0, 12);
}
module.exports = { barrelPlugin, barrelKey, namesOf, BARRELS, ROOT };
