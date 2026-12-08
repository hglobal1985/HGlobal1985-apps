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
export function ThumbDuration({ minutes, text: given, big = false, left = false, reserveRight = 0 }: { minutes?: number | null | undefined; /** 直接給要顯示的字（例如檔案大小 `sizeText`）；給了就不用 minutes。 */ text?: string; /** 至尊模式（縮圖大）用大一點的字。 */ big?: boolean; /** 靠左下角（右下角已有別的標記，例如區塊的教材數膠囊）。 */ left?: boolean; /** 右側要留給別的標記的寬度（px，靠左時用）。 */ reserveRight?: number }) {
  const text = given || minutesText(minutes);
  const [w, setW] = useState(0);
  if (!text) return null;
  const base = big ? 18 : 12;
  // 中日文字約 1 個字寬、數字與英文約 0.58 個字寬；左右各留 4 的空隙。
  const units = [...text].reduce((n, ch) => n + (/[⺀-鿿]/.test(ch) ? 1 : 0.58), 0);
  const size = w ? Math.max(8, Math.min(base, Math.floor((w - 8 - reserveRight) / units))) : base;
  return (
    <View style={[styles.wrap, left && { alignItems: "flex-start", paddingLeft: 6, paddingRight: reserveRight }]} pointerEvents="none" onLayout={(e) => setW(Math.floor(e.nativeEvent.layout.width))}>
      <AppText numberOfLines={1} ellipsizeMode="clip" adjustsFontSizeToFit minimumFontScale={0.5} {...NO_SCALE} style={[styles.text, { fontSize: size, lineHeight: size + 4 }]}>
        {text}
      </AppText>
    </View>
  );
}

/**
 * 縮圖上白字／白色圖示共用的描邊＋陰影（杜杜龍 2026-12-07：封面圖花俏時也要看得清楚，陰影加深＋極細灰色描邊；網頁用 text-stroke，App 只有陰影）。
 * 影片長度、鎖頭下方的字、縮圖右上角的主題／總結小圖示（`ThumbCornerMark`）都用這一份，改一處全部一起變。
 */
export const THUMB_TEXT_FX = { color: "#fff", textShadowColor: "rgba(0,0,0,1)", textShadowOffset: { width: 0, height: 1 }, textShadowRadius: 4, ...(Platform.OS === "web" ? ({ WebkitTextStroke: "0.5px rgba(70,70,70,0.9)", paintOrder: "stroke fill", textShadow: "0 1px 4px rgba(0,0,0,1), 0 0 2px rgba(0,0,0,0.9)" } as object) : null) } as const;

const styles = StyleSheet.create({
  wrap: { position: "absolute", left: 0, right: 0, bottom: 4, alignItems: "center", paddingHorizontal: 4 },
  text: { ...THUMB_TEXT_FX, fontWeight: "800" },
});
