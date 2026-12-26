/** 圖示從哪裡來：第一包就有的直接拿；其他的第一次用到時整包下載一次，之後都在記憶體裡。 */
import { createStore } from "../../store/store.ts";
import { ICON_CORE } from "./core.ts";
import type { IconName } from "./names.ts";

const pack = createStore<Record<string, string> | null>(null);
let asked = false;
/** 先把其他圖示準備好（閒下來時由外框呼叫一次，使用者就看不到「圖示晚一點才出現」）。 */
export function loadIcons(): void {
  if (asked) return;
  asked = true;
  import("./pack").then(
    (m) => pack.set(m.ICON_PACK),
    () => void (asked = false), // 網路斷了：下次有圖示要用時再試
  );
}
/** 圖示的 SVG 內容；還沒下載好先回 null（位置會先留著）。 */
export function useIconMarkup(name: IconName): string | null {
  const core = ICON_CORE[name];
  const extra = pack.use((p) => (core ? null : (p?.[name] ?? null)));
  if (!core && !extra) loadIcons();
  return core ?? extra;
}
/** 畫布大小：三套圖示各自的座標系。 */
export const iconBox = (name: string): number => (name.startsWith("ph-") ? 256 : name.startsWith("hg-") ? 24 : 512);
