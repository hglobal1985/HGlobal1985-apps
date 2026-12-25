/**
 * 開機（網頁版）：畫面開始畫之前要先做完的事，只做一次。順序不能換：
 * 返回鍵要比換頁程式早登記，才攔得到「上一頁」；資料和登入狀態要先放好，第一個畫面才不會閃「載入中」。
 */
import "@kit/theme/kit.css";
import { installBack, wirePages } from "@kit/layers";
import { startSession } from "@kit/session";
import type { Boot } from "@shared/boot.ts";
import { firstData } from "@shared/first/index.ts";
import { installCrashReport } from "./crash-report";
import { loadPage } from "./routes";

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
export function start(): void {
  installCrashReport();
  installBack();
  wirePages({ load: loadPage, first: firstData });
  const boot = readBoot();
  if (boot) window.__BOOT__ = boot;
  startSession(boot);
}
/** 第一個畫面畫好了：請伺服器先畫的那一層淡出收掉（apps/app/stage/run/frame.ts），中間不會閃白。 */
export const firstPaint = (): void => window.__shellDone?.();
