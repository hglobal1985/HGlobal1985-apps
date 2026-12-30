/**
 * 圖示：全部是內嵌 SVG，不用圖示字型（舊網站的圖示字型一個就 1.3 MB）。
 *   node packages/kit/scripts/icons.mjs        重做「第一包就有的圖示」和名稱表（改了下面的 CORE 才需要跑）
 * 其他有用到的圖示由打包程式自動掃描、放進另一包，畫面第一次需要時才下載：看 usedIcons()、packSource()。
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const KIT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const ISHARE = fs.readFileSync(path.join(KIT, "assets/ishare.png")).toString("base64");
const line = (d) => `<g fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${d}</g>`;
/** 自己畫的圖示（24×24）。 */
const OWN = {
  "hg-crown": '<path d="M2.5 6.5 7.6 11 12 3.5 16.4 11l5.1-4.5-1.8 11.5H4.3zM4.5 19.5h15V22h-15z"/>',
  "hg-university": '<path d="M12 2.5 2.5 7v2h19V7zM5 11v6h3v-6zm5.5 0v6h3v-6zm5.5 0v6h3v-6zM2.5 19v2.5h19V19z"/>',
  "hg-seedling": '<path d="M12 21v-9M12 14c-5 .4-8-2-8-6.500 5 0 8 2 8 6.500zM12 11.500C12 7 15 4.500 20 4.500c0 4.700-3 7.200-8 7z" fill="none" stroke="currentColor" stroke-width="1.800" stroke-linecap="round" stroke-linejoin="round"/>',
  // 聊天室長按選單和截圖用的細線圖示，照 LINE 的樣子畫（杜杜龍 2026-12-29）。
  "hg-copy": line('<rect x="8.2" y="8.2" width="12.8" height="12.8" rx="2.4"/><path d="M5 15.6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h8.6a2 2 0 0 1 2 2"/>'),
  "hg-recall": line('<path d="M3.8 4.5v5.2H9"/><path d="M4.3 9.7a8.3 8.3 0 1 1-.4 4.8"/>'),
  "hg-reply": line('<path d="M8.5 7.8h3a9 9 0 0 1 9 9v2.4"/><path d="M2.8 7.8 8.7 4.2v7.2z" fill="currentColor"/>'),
  "hg-share-dots": line('<circle cx="5.5" cy="12" r="2.6"/><circle cx="18.2" cy="5" r="2.6"/><circle cx="18.2" cy="19" r="2.6"/><path d="M7.8 10.7 15.9 6.3M7.8 13.3l8.1 4.4"/>'),
  "hg-trash": line('<path d="M3 6.3h18M8.5 6V4.5A1.5 1.5 0 0 1 10 3h4a1.5 1.5 0 0 1 1.5 1.5V6M5 6.5l.8 12.7A2 2 0 0 0 7.8 21h8.4a2 2 0 0 0 2-1.8L19 6.5M10 10.5v6M14 10.5v6"/>'),
  "hg-shot": line('<path d="M3 7.5V5.2A2.2 2.2 0 0 1 5.2 3h2.3M16.5 3h2.3A2.2 2.2 0 0 1 21 5.2v2.3M21 16.5v2.3a2.2 2.2 0 0 1-2.2 2.2h-2.3M7.5 21H5.2A2.2 2.2 0 0 1 3 18.8v-2.3"/><rect x="7.8" y="7.8" width="8.4" height="8.4" rx="1.4"/>'),
  "hg-save-down": line('<path d="M12 3v11.5M7.3 10l4.7 4.7 4.7-4.7M3 15.5V21h18v-5.5"/>'),
  "hg-pen": '<path d="M4 20l1.3-5L16.2 4.1a1.6 1.6 0 0 1 2.3 0l1.4 1.4a1.6 1.6 0 0 1 0 2.3L9 18.7z"/>',
  "hg-line": '<path d="M12 3C6.500 3 2 6.600 2 11.100c0 4 3.600 7.400 8.400 8 .300.100.800.200.900.500.100.300.100.600 0 .900l-.100.900c0 .300-.200 1 .900.500s5.800-3.400 7.900-5.800c1.500-1.600 2.200-3.200 2.200-5C22 6.600 17.500 3 12 3z"/>',
};
/** 官方的彩色標誌（和會員中心 apps/id/src/members/icons.ts 的 amway_ishare 同一張，杜杜龍給的）：不跟著文字變色，底是白的。 */
OWN["hg-ishare"] = `<rect width="24" height="24" rx="5" fill="#fff"/><image x="1" y="1" width="22" height="22" href="data:image/png;base64,${ISHARE}"/>`;
/** 第一包就要有的圖示：分頁列、上方工具列、共用元件自己用到的。越少越好。 */
const CORE = [
  "home", "search", "play-circle", "chatbubble-ellipses", "person-circle",
  "volume-medium-outline", "volume-mute-outline", "settings-outline", "chevron-back", "chevron-forward", "chevron-down", "chevron-up", "close", "close-circle",
  "checkmark", "checkmark-circle", "alert-circle", "information-circle", "ellipsis-vertical", "ellipsis-horizontal", "add", "remove",
  "arrow-up", "arrow-down", "play", "pause", "refresh", "lock-closed", "volume-high", "volume-mute", "cloud-offline-outline",
  "share-outline", "share-social-outline", "hg-seedling",
];

const all = () => ({ ...JSON.parse(fs.readFileSync(path.join(KIT, "assets/icons.json"), "utf8")), ...OWN });
const lines = (map, names) => names.map((n) => `  ${JSON.stringify(n)}: ${JSON.stringify(map[n])},`).join("\n");

function walk(dir, out = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (e.name === "node_modules" || e.name.startsWith(".")) continue;
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, out);
    else if (/\.(ts|tsx|mjs|js)$/.test(e.name) && !p.includes(`${path.sep}icons${path.sep}`)) out.push(p);
  }
  return out;
}
/** 掃描程式裡出現過的圖示名稱（只要是引號裡、剛好等於某個圖示的名字就算）。 */
export function usedIcons(dirs) {
  const map = all();
  const used = new Set();
  for (const d of dirs) if (fs.existsSync(d)) for (const f of walk(d)) for (const m of fs.readFileSync(f, "utf8").matchAll(/["'`]([a-z][a-z0-9]*(?:-[a-z0-9]+)*)["'`]/g)) if (Object.hasOwn(map, m[1])) used.add(m[1]);
  return [...used].sort();
}
/** 這幾個圖示的 SVG 內容（伺服器先畫的第一個畫面要用的）。 */
export const iconMap = (names) => {
  const map = all();
  return Object.fromEntries(names.map((n) => [n, map[n]]));
};
/** 「其他圖示」那一包的內容。names 不給＝全部（開發時用，加新圖示不用重跑任何東西）。 */
export function packSource(names) {
  const map = all();
  const list = (names ?? Object.keys(map)).filter((n) => !CORE.includes(n));
  return `// 自動產生（packages/kit/scripts/icons.mjs），不要手改\nmodule.exports = { ICON_PACK: {\n${lines(map, list)}\n} };\n`;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const map = all();
  const lost = CORE.filter((n) => !map[n]);
  if (lost.length) throw new Error(`沒有這些圖示：${lost.join("、")}`);
  const dir = path.join(KIT, "src/ui/icons");
  fs.writeFileSync(path.join(dir, "core.ts"), `// 自動產生（packages/kit/scripts/icons.mjs），不要手改。第一包就有的圖示。\nexport const ICON_CORE: Record<string, string> = {\n${lines(map, CORE)}\n};\n`);
  const names = Object.keys(map).sort();
  fs.writeFileSync(path.join(dir, "names.ts"), `// 自動產生（packages/kit/scripts/icons.mjs），不要手改。只有型別，不會打包進網站。\nexport type IconName =\n${names.map((n) => `  | ${JSON.stringify(n)}`).join("\n")};\n`);
  console.log(`第一包 ${CORE.length} 個圖示，全部可以用的有 ${names.length} 個`);
}
