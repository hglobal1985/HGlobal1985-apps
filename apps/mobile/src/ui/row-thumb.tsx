import { sizeText } from "@/features/format";
import { View } from "react-native";
import { resolveUrl } from "@/api/client";
import { useThumb } from "@/lib/thumb";
import { CardThumb } from "@/ui/thumb-badge";
import { ThumbDuration } from "@/ui/thumb-duration";
import { CoverFill } from "@/ui/cover-fill";
import { ThumbLock } from "@/ui/thumb-lock";
import { ThumbCornerMark, type ThumbMarkKind } from "@/ui/thumb-corner-mark";
import { ThumbDone } from "@/ui/thumb-done";

/**
 * 清單列的「縮圖模式」統一元件（杜杜龍 2026-12-07：全站統一，個人卡也要像課程卡一樣在縮圖下方顯示長度）：
 * 16:9、寬 96、有封面用封面（沒有用預設圖）、下方白字顯示影片長度（0 或沒給就不顯示）、鎖住時蓋鎖頭。
 * 課程頁章節／教材列、搜尋結果、會員個人頁的教材與課程列都用它；要改縮圖列的長相只改這個檔案。
 */
export const ROW_THUMB_STYLE = { width: 96, aspectRatio: 16 / 9, borderRadius: 8, overflow: "hidden" as const, backgroundColor: "#fff" };
export function RowThumb({ url, courseId, minutes, fileBytes, locked, lockLabel, direct, marks, completed, style, children }: { url?: string | null; /** 已完成：左下角綠色勾勾（只有圖示，杜杜龍 2026-12-08）。 */ completed?: boolean; courseId: string; /** 右上角白色小圖示：安麗、主題、總結、短片、檔案、音檔（杜杜龍 2026-12-08，取代標題前面的綠色圖示；用 `lessonMarks(lesson, course)` 產生）。 */ marks?: ThumbMarkKind[]; minutes?: number | null; /** 檔案教材的大小：沒有時長時改顯示「x.xMB」（杜杜龍 2026-12-07）。 */ fileBytes?: number | null; locked?: boolean; /** 鎖住時鎖頭下方的字（`unlockLabel`：免費解鎖／付費解鎖）。 */ lockLabel?: string; /** url 已經是縮好的網址（例如影片截圖），不再轉縮圖網址。 */ direct?: boolean; style?: object; /** 蓋在縮圖上的東西（例如播放中動畫）。 */ children?: React.ReactNode }) {
  const thumb = useThumb();
  return (
    <View style={[ROW_THUMB_STYLE, style]}>
      {url ? <CoverFill uri={direct ? url : thumb(resolveUrl(url), 120)} /> : <CardThumb kind="course" id={courseId} />}
      {locked ? <ThumbLock size={lockLabel ? 22 : 26} label={lockLabel} reserveLeft={completed ? 18 : 0} /> : null}
      {children}
      {marks?.length ? <ThumbCornerMark kinds={marks} /> : null}
      {completed ? <ThumbDone /> : null}
      {!locked && minutes ? <ThumbDuration minutes={minutes} reserveLeft={completed ? 18 : 0} /> : !locked && fileBytes ? <ThumbDuration text={sizeText(fileBytes)} reserveLeft={completed ? 18 : 0} /> : null /* 有綠勾勾時字往右讓開（杜杜龍 2026-12-08） */}
    </View>
  );
}
