// 登入清除點自動檢查（串接指令 2026-12-15.4，三、28 (4)(d)，檢查清單 83；杜杜龍 2026-12-15「更新絕不登出」）：
// 程式裡會清除登入憑證的地方只能有兩種——會員自己按登出（clearCentral("signout")）、會員中心明確回 401 invalid_refresh（clearCentral("invalid_refresh")，只能在 refresh 裡）。
// 多出別的清除點、清空整個儲存、或直接刪登入憑證的鍵，一律失敗（型別檢查與部署都會跑這個檢查）。
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";

const root = new URL("../../..", import.meta.url).pathname;
const dirs = ["apps/mobile/src", "apps/mobile/app", "packages/ui/src", "apps/mobile/public"];
const files = [];
const walk = (d) => {
  for (const n of readdirSync(d)) {
    if (n === "node_modules") continue;
    const p = join(d, n);
    if (statSync(p).isDirectory()) walk(p);
    else if (/\.(tsx?|jsx?|mjs)$/.test(n)) files.push(p);
  }
};
for (const d of dirs) walk(join(root, d));

const problems = [];
const calls = [];
for (const f of files) {
  const rel = relative(root, f);
  const text = readFileSync(f, "utf8");
  const lines = text.split("\n");
  lines.forEach((line, i) => {
    const at = `${rel}:${i + 1}`;
    if (/^\s*(\/\/|\*)/.test(line)) return; // 註解不算
    for (const m of line.matchAll(/clearCentral\(([^)]*)\)/g)) {
      if (/export async function clearCentral/.test(line)) continue;
      const arg = m[1].trim();
      calls.push(`${at} ${arg}`);
      if (arg !== '"signout"' && arg !== '"invalid_refresh"') problems.push(`${at}：clearCentral 的原因只能是 "signout" 或 "invalid_refresh"（現在是 ${arg || "空的"}）`);
      if (arg === '"invalid_refresh"' && !rel.endsWith("apps/mobile/src/api/central.ts")) problems.push(`${at}：invalid_refresh 只能出現在 api/central.ts 的 refresh 裡`);
    }
    if (/(localStorage|sessionStorage|AsyncStorage)\??\.clear\(/.test(line)) problems.push(`${at}：不可以清空整個儲存空間（會把登入一起清掉）`);
    if (/hglobal\.learn\.(refresh|access|access-expiry)/.test(line) && !rel.endsWith("apps/mobile/src/api/central.ts") && !rel.endsWith("check-login-clear.mjs")) problems.push(`${at}：登入憑證的鍵名只能出現在 api/central.ts`);
  });
  if (rel.endsWith("apps/mobile/src/api/central.ts")) {
    // 把憑證設成 null 的地方只能在 clearCentral 函式本體裡。
    const body = /export async function clearCentral[\s\S]*?\n}\n/.exec(text)?.[0] ?? "";
    const outside = text.replace(body, "");
    if (/storage\.set\((REFRESH_KEY|ACCESS_KEY|ACCESS_EXP_KEY), null\)/.test(outside)) problems.push(`${rel}：只有 clearCentral 可以把登入憑證設成空的`);
    const inv = (text.match(/clearCentral\("invalid_refresh"\)/g) ?? []).length;
    if (inv !== 1) problems.push(`${rel}：clearCentral("invalid_refresh") 應該剛好一處（在 refresh 裡），現在 ${inv} 處`);
    if (!/e\.status === 401 && e\.code === "invalid_refresh"/.test(text)) problems.push(`${rel}：refresh 只能在 401 invalid_refresh 時清除登入`);
  }
}
if (problems.length) {
  console.error("✗ 登入清除點檢查沒過（串接指令 2026-12-15.4：只有「會員登出」與「401 invalid_refresh」可以清除登入）：\n  " + problems.join("\n  "));
  process.exit(1);
}
console.log(`✔ 登入清除點檢查通過（${calls.length} 處，全部是 signout 或 invalid_refresh）`);
