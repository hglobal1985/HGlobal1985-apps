/** 這支手機是哪一種（網頁版）：只有瀏覽器本來就會告訴每個網站的那些，查「誰的手機有問題」用。 */
import type { DeviceRaw } from "@shared/device.ts";

type Hints = { getHighEntropyValues?: (k: string[]) => Promise<{ model?: string; platformVersion?: string }> };
export async function deviceNow(): Promise<DeviceRaw> {
  const n = navigator as Navigator & { userAgentData?: Hints; connection?: { effectiveType?: string }; deviceMemory?: number; standalone?: boolean };
  // 安卓的 Chrome 要另外問才會說真正的型號
  const more = await n.userAgentData?.getHighEntropyValues?.(["model", "platformVersion"]).catch(() => undefined);
  return {
    ua: n.userAgent, w: screen.width, h: screen.height, dpr: devicePixelRatio, viewport: `${innerWidth}x${innerHeight}`, standalone: n.standalone === true || matchMedia("(display-mode: standalone)").matches,
    model: more?.model ?? "", osVer: more?.platformVersion ?? "", touch: n.maxTouchPoints > 0, lang: n.language, net: n.connection?.effectiveType ?? "", memory: n.deviceMemory ?? 0, app: "",
  };
}
/** 這個分頁一開始打開的網址（後來換到別頁也不變）。 */
export const firstUrl = (): string => performance.getEntriesByType("navigation")[0]?.name ?? location.href;
export const pageTitle = (): string => document.title;
