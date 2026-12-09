import { router } from "expo-router";
import { Pressable, View } from "react-native";
import { centerKeyOf } from "@/features/format";
import { saveAlbumPos } from "@/lib/album-memory";
import { useTheme } from "@/theme/theme";
import { AppText, Icon } from "@/ui";

/**
 * 中心頁「課表／EDM／相簿」分頁最下方的文字連結（杜杜龍 2026-12-09）：跳到「課程 › 相簿」直接打開這個中心的資料夾看完整版。
 * 做法和人物頭像跳相簿一樣：先記下「上次位置」＝這個中心的資料夾，再開相簿頁（相簿頁會開回那個資料夾）。
 * scope：edm＝中心 EDM 資料夾；cover＝中心封面照片（活動相片）資料夾；schedule＝相簿「中心課表」類別裡這個中心的資料夾。
 */
export function CenterAlbumLink({ center, scope }: { center: string; scope: "edm" | "cover" | "schedule" }) {
  const { c } = useTheme();
  const open = () => {
    saveAlbumPos({ group: scope, folder: scope === "schedule" ? `schedule:${centerKeyOf(center)}` : `center:${centerKeyOf(center)}:${scope}`, photo: null, mode: "library" });
    router.push("/album");
  };
  return (
    <View style={{ alignItems: "center", paddingVertical: 14 }}>
      <Pressable accessibilityRole="link" onPress={open} hitSlop={10} style={{ flexDirection: "row", alignItems: "center", gap: 4, minHeight: 44, paddingHorizontal: 8 }}>
        <Icon name="images-outline" size={18} color={c.accentText} />
        <AppText variant="callout" style={{ color: c.accentText, fontWeight: "700", textDecorationLine: "underline" }}>到「課程 › 相簿」看完整版</AppText>
        <Icon name="chevron-forward" size={16} color={c.accentText} />
      </Pressable>
    </View>
  );
}
