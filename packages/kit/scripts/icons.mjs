/**
 * 圖示：全部是內嵌 SVG，不用圖示字型（舊網站的圖示字型一個就 1.3 MB）。
 *   node packages/kit/scripts/icons.mjs        重做「第一包就有的圖示」和名稱表（改了下面的 CORE 才需要跑）
 * 其他有用到的圖示由打包程式自動掃描、放進另一包，畫面第一次需要時才下載：看 usedIcons()、packSource()。
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const KIT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
/** 自己畫的圖示（24×24）。 */
const OWN = {
  "hg-crown": '<path d="M2.5 6.5 7.6 11 12 3.5 16.4 11l5.1-4.5-1.8 11.5H4.3zM4.5 19.5h15V22h-15z"/>',
  "hg-university": '<path d="M12 2.5 2.5 7v2h19V7zM5 11v6h3v-6zm5.5 0v6h3v-6zm5.5 0v6h3v-6zM2.5 19v2.5h19V19z"/>',
  "hg-seedling": '<path d="M12 21v-9M12 14c-5 .4-8-2-8-6.500 5 0 8 2 8 6.500zM12 11.500C12 7 15 4.500 20 4.500c0 4.700-3 7.200-8 7z" fill="none" stroke="currentColor" stroke-width="1.800" stroke-linecap="round" stroke-linejoin="round"/>',
  "hg-line": '<path d="M12 3C6.500 3 2 6.600 2 11.100c0 4 3.600 7.400 8.400 8 .300.100.800.200.900.500.100.300.100.600 0 .900l-.100.900c0 .300-.200 1 .900.500s5.800-3.400 7.900-5.800c1.500-1.600 2.200-3.200 2.200-5C22 6.600 17.500 3 12 3z"/>',
};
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
