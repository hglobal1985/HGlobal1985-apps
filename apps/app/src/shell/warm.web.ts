/** 先把課程、中心、系列這幾種頁的程式下載好（網頁版）。開了省流量、網路慢的不先抓。 */
type Net = { connection?: { saveData?: boolean; effectiveType?: string } };

export async function warmShort(): Promise<void> {
  const n = (navigator as Net).connection;
  if (n?.saveData || /2g|3g/.test(n?.effectiveType ?? "")) return;
  const parts = [() => import("./short.tsx"), () => import("@/features/play/course-page"), () => import("@/features/centers/center-page"), () => import("@/features/find/series-page"), () => import("@/features/lists/list-page")];
  // 一個一個來，不跟正在看的搶。
  for (const load of parts) await load().catch(() => undefined);
}
