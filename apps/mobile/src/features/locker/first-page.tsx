import type { ReactNode } from "react";

/** App 版的替身：第一頁封面只有網頁版做得出來（見 first-page.web.tsx），這裡直接顯示原本的預覽。 */
export function FirstPageCover(p: { id: string; url: string; name: string; mime: string; bytes: number; text: boolean; save: boolean; fallback: ReactNode }) {
  return <>{p.fallback}</>;
}
