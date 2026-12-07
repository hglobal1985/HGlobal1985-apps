#!/usr/bin/env node
// 「用到才下載」護欄（杜杜龍 2026-12-08 深度健康檢查）：下面這些大畫面只能從指定的入口檔引入。
// 打包工具會把「被兩個以上按需下載包（或路由頁）共用」的檔案搬回每個人都要下載的共用程式檔，
// 所以任何地方直接 import 它們（而不是走 lazyPart 的入口）都會讓下載量變回去。發現就失敗、不能部署。
import { readdirSync, readFileSync, statSync } from "node:fs";
import { basename, join } from "node:path";

// 模組檔名 → 允許引入它的檔案（檔名）。要新增「用到才下載」的畫面：在這裡加一行，並在 docs/rules/performance-ops.md 登記。
const GUARDED = {
  "lightbox-library": ["lightbox-bundle.ts"],
  "edm-info": ["lightbox-bundle.ts"],
  "recipe-editor": ["lightbox-bundle.ts", "recipe-zone.tsx"],
  "recipe-zone": ["lightbox-bundle.ts", "lightbox-library.tsx"],
  "profile-prompt": ["profile-prompt-parts.tsx"],
  "assist-edit": ["assist-parts.tsx"],
  "short-link-sheet": ["admin-bundle.ts", "course-sections.tsx"],
  "youtube-import": ["admin-bundle.ts", "course-sections.tsx", "material-sheet.tsx"],
};

const roots = [new URL("../app", import.meta.url).pathname, new URL("../src", import.meta.url).pathname, new URL("../../../packages/ui/src", import.meta.url).pathname];
const bad = [];
const walk = (d) => {
  for (const f of readdirSync(d)) {
    const p = join(d, f);
    if (statSync(p).isDirectory()) walk(p);
    else if (/\.(tsx?|jsx?)$/.test(f)) {
      const text = readFileSync(p, "utf8");
      for (const m of text.matchAll(/(?:from|import)\s*\(?\s*["']([^"']+)["']/g)) {
        const mod = basename(m[1]);
        const allowed = GUARDED[mod];
        if (allowed && !allowed.includes(f) && !(m[1].startsWith("./") && f === mod + ".tsx")) bad.push(`${p} → ${m[1]}（只允許：${allowed.join("、")}）`);
      }
    }
  }
};
for (const r of roots) walk(r);
if (bad.length) {
  console.error("✖ 這些畫面要「用到才下載」，不可直接 import，請改走入口檔（lightbox-parts／profile-prompt-parts／admin-parts／assist-parts），原因見 docs/rules/performance-ops.md：");
  for (const b of bad) console.error("  - " + b);
  process.exit(1);
}
console.log("✔ 用到才下載的畫面引入檢查通過");
