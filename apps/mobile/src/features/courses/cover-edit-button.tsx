import Ionicons from "@expo/vector-icons/Ionicons";
import { Pressable, StyleSheet } from "react-native";
import { AppText } from "@/ui";

/**
 * 封面右上角「封面」鈕（杜杜龍 2026-12-11「EDM 和封面是同一個東西，整合成模組化元件」）：
 * 課程卡／清單卡（EdmStage）、系列頁與中心頁封面（CenterHero）一律用這一顆，按了打開同一個「封面」面板（CoverSheet：EDM 封面圖＋封面輪播相簿）。
 * 數字＝封面輪播相簿裡的照片與短片數。不可再另做「封面相簿」「EDM 與封面」「更換封面圖」之類的鈕。
 */
export function CoverEditButton({ count, onPress }: { count: number; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={`編輯封面（輪播相簿 ${count} 張）`} onPress={onPress} style={styles.btn}>
      <Ionicons name="images-outline" size={18} color="#fff" />
      <AppText variant="callout" style={{ color: "#fff", fontWeight: "800" }}>{count ? `封面 ${count}` : "封面"}</AppText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  btn: { position: "absolute", right: 12, top: 12, minHeight: 44, flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 14, borderRadius: 999, backgroundColor: "rgba(0,0,0,0.55)" },
});
