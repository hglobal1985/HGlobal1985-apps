// 檢查：iPhone 打字、轉橫時不可以把整個 App 拆掉重建；短影音只能有一份、離開就讓出播放器（杜杜龍 2026-12-23）。
// 原因與規則：docs/rules/layout-responsive.md「iPhone 打字、轉橫不重新載入」、docs/rules/reels-home.md「短影音只留一份」。
import { readFileSync } from "node:fs";
const root = new URL("../../..", import.meta.url).pathname;
const read = (p) => readFileSync(root + p, "utf8").replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, "");
const bad = [];
const must = (ok, msg) => ok || bad.push(msg);

const top = read("apps/mobile/src/lib/iphone-top.tsx");
const shell = /export function IphoneTopInset[\s\S]*?\n}/.exec(top)?.[0] ?? "";
must((shell.match(/return /g) ?? []).length === 1 && /return <SafeAreaInsetsContext\.Provider/.test(shell), "iphone-top.tsx：IphoneTopInset 只能有一個 return，而且永遠回傳同一種外殼（換外殼＝整個 App 重建）");
must(/useIsLandscape\(\)/.test(top) && !/(?:width|innerWidth|winW)\s*>/.test(top), "iphone-top.tsx：橫直向要用 useIsLandscape()，不可比較寬和高（鍵盤打開時高度會變矮）");

const lay = read("packages/ui/src/theme/layout.ts");
must(/export function useLayout[\s\S]*?useIsLandscape\(\)/.test(lay), "theme/layout.ts：useLayout 的橫直向要用 useIsLandscape()");

const reels = read("apps/mobile/src/features/reels/reels-screen.tsx");
must(/useReelOwner\(/.test(reels), "reels-screen.tsx：要用 useReelOwner（同時只有一份短影音可以用播放器、記錄觀看）");
must(/useState\(\s*\(?\)?\s*=?>?\s*nav\.isFocused\(\)/.test(reels), "reels-screen.tsx：focused 的初始值要問 nav.isFocused()（背景疊出來的那一份不可以自己開始播）");
must(/h > 0/.test(reels), "reels-screen.tsx：被蓋住時量到的高度 0 要忽略（不然清單會整個重建）");

if (bad.length) {
  console.error(`✗ iPhone 穩定性檢查沒過：\n${bad.join("\n")}`);
  process.exit(1);
}
console.log("✓ iPhone 打字、轉橫不會重建 App；短影音只留一份");
