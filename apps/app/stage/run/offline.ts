/** 跟離線程式（apps/app/sw）說話。它在背後把下一次要用的整頁準備好，下次一打開就有畫面。 */
import { HASHED, NEXT, PAGES } from "../../sw/names.ts";

export type SwNote = { hg: "idle" } | { hg: "bye"; seen: number } | { hg: "took" } | { hg: "who"; id: string | null } | { hg: "out" } | { hg: "files"; list: string[] };

/** 第一次來的這一頁還不歸它管，所以從登記簿找它，不用 controller。 */
export const tellSw = (m: SwNote): void => void navigator.serviceWorker?.getRegistration("/").then((r) => r?.active?.postMessage(m)).catch(() => undefined);
let on = false;
/** 畫面閒下來了才登記、才準備下一次的，不跟正在看的搶。 */
export function readySw(): void {
  const s = navigator.serviceWorker;
  if (!s || on) return;
  on = true;
  void s
    .register("/sw.js", { updateViaCache: "none" })
    .then(() => s.ready)
    .then((r) => {
      r.active?.postMessage({ hg: "idle" } satisfies SwNote);
      if (s.controller) return;
      // 第一次來：程式檔是它登記以前就下載的，交給它存起來，沒網路時才打得開。離開時再交一次（後來才用到的）。
      const hand = () => r.active?.postMessage({ hg: "files", list: used() } satisfies SwNote);
      setTimeout(hand, 4000);
      document.addEventListener("visibilitychange", () => document.visibilityState === "hidden" && hand());
    })
    .catch(() => undefined);
}
const used = (): string[] => [...new Set(performance.getEntriesByType("resource").map((e) => new URL(e.name)).filter((u) => u.origin === location.origin && HASHED.test(u.pathname)).map((u) => u.pathname))];

/** 網站有新版了：手機裡存的整頁是舊版畫的，丟掉再重新打開，才真的換得到新的。最多等半秒。 */
export const dropPages = (): Promise<unknown> =>
  Promise.race([Promise.all([NEXT, PAGES].map((k) => caches.delete(k))), new Promise((ok) => setTimeout(ok, 500))]).catch(() => undefined);
