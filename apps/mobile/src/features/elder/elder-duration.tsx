import { View } from "react-native";
import { minutesText, sizeText } from "@/features/format";
import { AppText } from "@/ui";

/**
 * 至尊（大字）模式專用的縮圖長度標示（杜杜龍 2026-12-07）：縮圖左下角一顆深色半透明膠囊＋大字白字（比超派模式的 ThumbDuration 更大、更好讀）。
 * 至尊模式所有要在縮圖上顯示影片／課程長度的地方（搜尋結果的單元列、課程列…）一律用它；沒有長度（0）不顯示。
 */
export function ElderThumbDuration({ minutes, fileBytes, size = 18, left = 6 }: { minutes: number | null | undefined; /** 檔案教材沒有長度時改顯示大小（MB 小數一位，杜杜龍 2026-12-07）。 */ fileBytes?: number | null; size?: number; /** 離左邊多遠：左下角有「已完成」綠勾勾時往右讓開（杜杜龍 2026-12-08）。 */ left?: number }) {
  const text = minutesText(minutes) || sizeText(fileBytes);
  if (!text) return null;
  return (
    <View pointerEvents="none" style={{ position: "absolute", left, bottom: 6, maxWidth: "94%", paddingHorizontal: 8, paddingVertical: 3, borderRadius: 999, backgroundColor: "rgba(0,0,0,0.68)" }}>
      <AppText numberOfLines={1} ellipsizeMode="clip" style={{ color: "#fff", fontWeight: "800", fontSize: size, lineHeight: size + 4 }}>
        {text}
      </AppText>
    </View>
  );
}
