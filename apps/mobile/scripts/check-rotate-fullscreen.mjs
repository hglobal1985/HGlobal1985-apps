#!/usr/bin/env node
// 手機打橫自動真正全螢幕的護欄（杜杜龍 2026-12-05 完成、要求防止被改壞，並抽成獨立元件 rotate-fullscreen.web.ts）。
// 這個功能靠「轉動手機的事件裡、同步呼叫 requestFullscreen」才會被 Chrome 允許（不能等計時器／matchMedia）。
// 下列關鍵片段只要任何一個消失就失敗、不能部署；真的要改請先讀 docs/rules/layout-responsive.md 的對應條目，並用實機打橫測試。
import { readFileSync } from "node:fs";

const src = readFileSync(new URL("../src/features/player/rotate-fullscreen.web.ts", import.meta.url), "utf8");
const player = readFileSync(new URL("../src/features/player/player-layer.web.tsx", import.meta.url), "utf8");
const m = src.match(/const onRotate = \(\) => \{([\s\S]*?)\n {4}\};/);
const must = [
  ["onRotate 存在", !!m],
  ["onRotate 內同步呼叫 box.requestFullscreen", !!m && /requestFullscreen\(\{ navigationUI: "hide" \}\)/.test(m[1])],
  ["onRotate 內沒有 setTimeout／await（會讓 Chrome 不再視為轉動手機）", !!m && !/setTimeout|await |requestAnimationFrame/.test(m[1])],
  ["監聽 window orientationchange", /addEventListener\("orientationchange", onRotate\)/.test(src)],
  ["監聽 screen.orientation change", /so\?\.addEventListener\?\.\("change", onRotate\)/.test(src)],
  ["播放器有呼叫 useRotateFullscreen", /useRotateFullscreen\(\{ boxRef, fullRef, realFs, dismissed, exitRef, setPFull, setFsHint \}\)/.test(player)],
  ["播放器裡沒有另一份打橫程式（唯一來源是 rotate-fullscreen.web.ts）", !/orientationchange/.test(player)],
  ["onRotate 不可因為縮成小視窗／小圓圖（collapsed）就不全螢幕（杜杜龍 2026-12-06 回報失效）", !!m && !/collapsed/.test(m[1]) && !/collapsed/.test((src.match(/const isVideo = \(\) => \{([\s\S]*?)\n {4}\};/) || [undefined, "collapsed"])[1])],
  ["離開時有移除監聽", /removeEventListener\("orientationchange", onRotate\)/.test(src) && /so\?\.removeEventListener\?\.\("change", onRotate\)/.test(src)],
];
const bad = must.filter(([, ok]) => !ok);
if (bad.length) {
  console.error("✖ 打橫自動全螢幕的關鍵程式被改動了（rotate-fullscreen.web.ts／player-layer.web.tsx）：");
  for (const [n] of bad) console.error("  - 缺少／被破壞：" + n);
  process.exit(1);
}
console.log("✔ 打橫自動全螢幕護欄通過");
