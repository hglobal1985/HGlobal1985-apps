/** App 的標誌（書本幼苗）。網址固定：伺服器先畫的外框（apps/app/stage/view/frame.ts）用同一張，換手時不會閃。換圖時兩邊的 v 一起加 1。 */
import { useTheme } from "../theme/theme.tsx";

export const MARK_URL = "/mark.webp?v=1";
export function AppMark({ size = 38 }: { size?: number }) {
  const { sz } = useTheme();
  const w = sz(size);
  return <img src={MARK_URL} alt="" width={w} height={w} style={{ display: "block", flexShrink: 0, borderRadius: w * 0.24 }} />;
}
