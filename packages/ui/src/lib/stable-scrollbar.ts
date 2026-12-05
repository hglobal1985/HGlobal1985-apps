import { Platform } from "react-native";

/**
 * 網頁版：頁面主要捲動區（Screen）預留捲軸的位置（scrollbar-gutter: stable）。
 * 原因（杜杜龍 2026-11-17 錄影）：電腦版視窗在某個尺寸時，內容高度剛好卡在「需不需要捲軸」的邊界——
 * 捲軸出現 → 可用寬度變窄 → 卡片重排（一列 3 張變 2 張）→ 內容變高／變矮 → 捲軸消失 → 寬度又變寬……無限循環，畫面一直閃爍、像重影。
 * 預留捲軸位置後，有沒有捲軸寬度都一樣，就不會再來回重排。手機的捲軸本來就不佔寬度，不受影響。
 */
/**
 * overflow-anchor:none（杜杜龍 2026-12-06 錄影：很慢很慢下滑時封面一直在迷你／展開間跳來跳去）：上方封面隨捲動縮矮時，瀏覽器的「捲動錨定」會把捲動位置往回補，
 * 補回去又讓封面變高、形成來回循環；慢慢滑時每一步都被補回，快滑才會衝過去。關掉錨定，捲動位置只聽手指。
 */
export function installStableScrollbar(): () => void {
  if (Platform.OS !== "web" || typeof document === "undefined") return () => undefined;
  const style = document.createElement("style");
  // 只套用在頁面主要捲動區（Screen 的 ScrollView 帶 data-stable-gutter）：套用到全部元素時，每一層外框都會各自預留一條捲軸寬度，電腦版內容被擠窄（2026-11-17 修正）。
  style.textContent = "[data-stable-gutter]{scrollbar-gutter:stable;overflow-anchor:none}";
  document.head.appendChild(style);
  return () => style.remove();
}
