import { useState } from "react";
import { Image, StyleSheet, View } from "react-native";
import { APP_FALLBACK_BG, APP_FALLBACK_COVER } from "@/lib/app-assets";

/**
 * 沒有圖片時的預設封面：**App 圖示**（行動大學＝新版「書本幼苗」；杜杜龍 2026-12-09 永久指示：舊版綠色學士帽全站永久刪除，
 * 沒設定封面、封面圖失聯時一律改用新版 App 圖示）。圖檔與底色由各 App 的轉接檔 `@/lib/app-assets`（APP_FALLBACK_COVER、APP_FALLBACK_BG）提供。
 * 放進封面／縮圖框裡會自動鋪滿：圖示底色＋圖示置中（正方形，邊長＝框的短邊；`size` 可指定圖示邊長）。
 * 所有封面、縮圖沒圖時一律用它，不可留空白方塊、也不可改用文字封面、學士帽或別的圖示（唯一例外：固定格式文字封面，見 `CourseCover`）。
 * 圖片載入失敗（失聯）時的自動替換見 `SafeImage`。
 */
export function ThumbFallback({ size }: { size?: number }) {
  const [box, setBox] = useState(0);
  const side = size ?? box;
  return (
    <View style={[StyleSheet.absoluteFill, styles.box]} accessible={false} onLayout={(e) => setBox(Math.min(e.nativeEvent.layout.width, e.nativeEvent.layout.height))}>
      {side > 0 ? <Image source={APP_FALLBACK_COVER} style={{ width: side, height: side }} resizeMode="contain" /> : null}
    </View>
  );
}

const styles = StyleSheet.create({ box: { alignItems: "center", justifyContent: "center", backgroundColor: APP_FALLBACK_BG, overflow: "hidden" } });
