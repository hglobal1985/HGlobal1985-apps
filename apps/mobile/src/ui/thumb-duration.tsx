import { useState } from "react";
import { Platform, StyleSheet, View } from "react-native";
import { minutesText } from "@/features/format";
import { AppText } from "@/ui/text";

const NO_SCALE = Platform.OS === "web" ? ({ dataSet: { noScale: "" } } as object) : {};

/**
 * 縮圖內部下方的影片長度（杜杜龍 2026-11-25）：白色文字加陰影、沒有膠囊底色。
 * 強制單行、不可出現「…」：依縮圖寬度自動縮小字體（網頁不支援 adjustsFontSizeToFit，所以自己用字數估寬度算字級；App 另加 adjustsFontSizeToFit）。
 * 搜尋結果的單元列（超派 `ChapterList`、至尊 `ElderChapterRow`）共用；放在縮圖容器（relative、overflow hidden）裡，沒有長度（0）不顯示。
 */
export function ThumbDuration({ minutes, text: given, big = false, left = false, reserveRight = 0, reserveLeft = 0 }: { minutes?: number | null | undefined; /** 直接給要顯示的字（例如檔案大小 `sizeText`）；給了就不用 minutes。 */ text?: string; /** 至尊模式（縮圖大）用大一點的字。 */ big?: boolean; /** 靠左下角（右下角已有別的標記，例如區塊的教材數膠囊）。 */ left?: boolean; /** 右側要留給別的標記的寬度（px）：靠左時＝右邊留白；置中時＝右邊讓開右下角的小圖示（杜杜龍 2026-12-09）。 */ reserveRight?: number; /** 左側要留給別的標記的寬度（px）：左下角有「已完成」綠勾勾時，字往右讓開不重疊（杜杜龍 2026-12-08）。 */ reserveLeft?: number }) {
  const text = given || minutesText(minutes);
  const [w, setW] = useState(0);
  if (!text) return null;
  const base = big ? 18 : 12;
  // 中日文字約 1 個字寬、數字與英文約 0.58 個字寬；左右各留 4 的空隙。
  const units = [...text].reduce((n, ch) => n + (/[⺀-鿿]/.test(ch) ? 1 : 0.58), 0);
  const size = w ? Math.max(8, Math.min(base, Math.floor((w - 8 - reserveRight - reserveLeft) / units))) : base;
  return (
    <View style={[styles.wrap, left && { alignItems: "flex-start", paddingLeft: 6, paddingRight: reserveRight }, reserveLeft > 0 && { paddingLeft: (left ? 6 : 4) + reserveLeft }, !left && reserveRight > 0 && { paddingRight: 4 + reserveRight }]} pointerEvents="none" onLayout={(e) => setW(Math.floor(e.nativeEvent.layout.width))}>
      <AppText numberOfLines={1} ellipsizeMode="clip" adjustsFontSizeToFit minimumFontScale={0.5} {...NO_SCALE} style={[styles.text, { fontSize: size, lineHeight: size + 4 }]}>
        {text}
      </AppText>
    </View>
  );
}

/** 縮圖上白字／白色圖示共用的描邊＋陰影：正本在共用元件 `ui/thumb-fx.ts`（杜杜龍 2026-12-08 搬過去，相簿等共用元件也要用）。 */
export { THUMB_TEXT_FX } from "@/ui/thumb-fx";
import { THUMB_TEXT_FX, THUMB_TEXT_ROOM } from "@/ui/thumb-fx";

const styles = StyleSheet.create({
  wrap: { position: "absolute", left: 0, right: 0, bottom: 4, alignItems: "center", paddingHorizontal: 4 },
  text: { ...THUMB_TEXT_FX, ...THUMB_TEXT_ROOM, fontWeight: "800" }, // 陰影不被字框切掉（杜杜龍 2026-12-09）
});
