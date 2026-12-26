/**
 * 開機（網頁版）：畫面開始畫之前要先做完的事，只做一次。順序不能換：
 * 返回鍵要比換頁程式早登記，才攔得到「上一頁」；資料和登入狀態要先放好，第一個畫面才不會閃「載入中」。
 */
import "@kit/theme/kit.css";
import { installBack, wirePages } from "@kit/layers";
import { startSession } from "@kit/session";
import { startSkin } from "@kit/skin";
import { noPageZoom } from "@kit/theme/no-zoom";
import type { Boot } from "@shared/boot.ts";
import { KEPT_MARK } from "@kit/data/shelf-rules.ts";
import { firstData } from "@shared/first/index.ts";
import { movedPath, TABS } from "@shared/routes.ts";
import { installCrashReport } from "./crash-report";
import { loadPage } from "./routes";
import { badges } from "./slots.ts";
import { renewBy } from "./watch";

/** 伺服器寫在網頁裡的第一批資料；短影音頁由舞台先讀好放在 window，其他頁自己讀。 */
function readBoot(): Boot | null {
  if (window.__BOOT__) return window.__BOOT__;
  try {
    const text = document.getElementById("hg-data")?.textContent;
    return text ? ((JSON.parse(text) as { boot?: Boot }).boot ?? null) : null;
  } catch {
    return null;
  }
}
/** 這一頁是手機裡存的（離線程式存的時候在 <html> 上做了記號），或是瀏覽器自己留著的舊頁：先照著畫，馬上在背後重新問。 */
const isKept = (boot: Boot): boolean => document.documentElement.hasAttribute(KEPT_MARK) || Date.now() - boot.at > 60_000;
export function start(): void {
  installCrashReport();
  noPageZoom();
  installBack((path) => TABS.some((t) => t.path === path));
  wirePages({ load: loadPage, first: firstData, moved: movedPath, renew: renewBy });
  const boot = readBoot();
  if (boot) window.__BOOT__ = boot;
  // 外框上已經有聊天的數字：接手時照樣有，不會先消失再出現。
  const { unread } = window.__HG ?? {};
  if (unread) badges.set((b) => ({ ...b, chat: unread }));
  startSession(boot, !!boot && isKept(boot));
  startSkin();
}
