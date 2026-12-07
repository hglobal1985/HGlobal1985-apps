#!/usr/bin/env node
// 圖示引入護欄（杜杜龍 2026-12-08 健康檢查）：`import { Ionicons } from "@expo/vector-icons"` 會把十幾套圖示集的字表（約 470KB，
// 其中 MaterialCommunityIcons 一套就 185KB）全部打包進每個人都要下載的共用程式檔；App 只用 Ionicons，
// 一律寫成 `import Ionicons from "@expo/vector-icons/Ionicons"`。發現根引入就失敗、不能部署。
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

const roots = [new URL("../app", import.meta.url).pathname, new URL("../src", import.meta.url).pathname, new URL("../../../packages/ui/src", import.meta.url).pathname];
const bad = [];
const walk = (d) => {
  for (const f of readdirSync(d)) {
    const p = join(d, f);
    if (statSync(p).isDirectory()) walk(p);
    else if (/\.(tsx?|jsx?)$/.test(f) && /from\s+["']@expo\/vector-icons["']/.test(readFileSync(p, "utf8"))) bad.push(p);
  }
};
for (const r of roots) walk(r);
if (bad.length) {
  console.error('✖ 不可從 "@expo/vector-icons" 根引入（會多打包約 470KB 圖示字表），請改成 import Ionicons from "@expo/vector-icons/Ionicons"：');
  for (const b of bad) console.error("  - " + b);
  process.exit(1);
}
console.log("✔ 圖示引入檢查通過");
