import Ionicons from "@expo/vector-icons/Ionicons";
import { View } from "react-native";
import { ThumbDuration } from "@/ui/thumb-duration";
import { THUMB_TEXT_FX } from "@/ui/thumb-fx";

/**
 * 縮圖中央的鎖頭標記（杜杜龍 2026-11-25）：搜尋結果裡「沒有權限」的課程、教材、照片也要找得到，
 * 縮圖上蓋半透明灰色＋置中鎖頭；要放在縮圖容器最後一個子元素。
 * label（杜杜龍 2026-12-08）：鎖頭下方的字（「免費解鎖」／「付費解鎖」，見 `unlockLabel`），字型與特效和影片長度 `ThumbDuration` 完全一樣，鎖頭稍微上移讓出位置；
 * 原本寫在列右側的「報名後才能使用」已移除，詳細原因點下去時再用 flashText 顯示。
 */
export function ThumbLock({ size = 32, label, big = false, reserve = 0 }: { size?: number; label?: string; /** 至尊模式（縮圖大）用大一點的字。 */ big?: boolean; /** 右下角有小圖示時，置中的字兩邊讓開（杜杜龍 2026-12-09）。 */ reserve?: number }) {
  return (
    <View pointerEvents="none" style={{ position: "absolute", left: 0, right: 0, top: 0, bottom: 0, backgroundColor: "rgba(70,76,72,0.62)", alignItems: "center", justifyContent: "center", paddingBottom: label ? (big ? 26 : 16) : 0 }}>
      <Ionicons name="lock-closed" size={size} color="#fff" style={THUMB_TEXT_FX} {...({ uiOnly: true } as object)} /> {/* 描邊陰影和縮圖上的白字一致（杜杜龍 2026-12-08） */}
      {label ? <ThumbDuration text={label} big={big} reserveLeft={reserve} reserveRight={reserve} /> : null}
    </View>
  );
}
