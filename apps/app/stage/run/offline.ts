/** 跟離線程式（apps/app/sw）說話。它在背後把下一次要用的整頁準備好，下次一打開就有畫面。 */
export type SwNote = { hg: "idle" } | { hg: "bye"; seen: number } | { hg: "took" } | { hg: "who"; id: string | null } | { hg: "out" };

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
    .then((r) => r.active?.postMessage({ hg: "idle" } satisfies SwNote))
    .catch(() => undefined);
}
