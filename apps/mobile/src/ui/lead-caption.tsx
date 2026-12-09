import { AppText } from "@/ui/text";
import { UI_SCALE } from "@/theme/ui-scale";

/**
 * 2026-12-09 杜杜龍：時間長度字再小、更細、更淡（9px、細體、60% 透明），不要太醒目。
 * 清單列左側「圖示」底下的小字（杜杜龍 2026-12-07 統一成模組）：影音教材顯示長度（minutesText），檔案教材顯示大小（sizeText，MB 小數一位）。
 * 教材列、下載分頁…凡是「圖示＋下方小字」都用它；要改字級或寬度只改這裡。縮圖上的長度／大小用 `ThumbDuration`（給 text）。
 */
export function LeadCaption({ text }: { text: string }) {
  if (!text) return null;
  return (
    <AppText variant="caption" tone="muted" numberOfLines={1} ellipsizeMode="clip" style={{ fontSize: 9, lineHeight: 11, fontWeight: "300", opacity: 0.6, marginTop: 1, width: Math.round(66 * UI_SCALE), marginHorizontal: -Math.round(12 * UI_SCALE), textAlign: "center" }}>
      {text}
    </AppText>
  );
}
