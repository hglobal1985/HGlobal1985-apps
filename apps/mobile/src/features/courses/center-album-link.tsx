import { router } from "expo-router";
import { Pressable } from "react-native";
import { centerKeyOf } from "@/features/format";
import { saveAlbumPos, setAlbumDirect } from "@/lib/album-memory";
import { useTheme } from "@/theme/theme";
import { AppText } from "@/ui";

export type CenterAlbumScope = "edm" | "cover" | "schedule";

/**
 * 從中心卡直接開「課程 › 相簿」裡這個中心的資料夾（杜杜龍 2026-12-09）：
 * edm＝中心 EDM 資料夾；cover＝中心封面照片（活動相片）資料夾；schedule＝「中心課表」類別裡這個中心的資料夾。
 * 先記下相簿「上次位置」＝這個資料夾，並標記「直接開」：在這個資料夾按上方工具列的返回＝回到中心卡（真正的上一頁）。
 */
export function openCenterAlbum(center: string, scope: CenterAlbumScope): void {
  const folder = scope === "schedule" ? `schedule:${centerKeyOf(center)}` : `center:${centerKeyOf(center)}:${scope}`;
  saveAlbumPos({ group: scope, folder, photo: null, mode: "library" });
  setAlbumDirect(folder);
  router.push("/finder");
}

/** 「完整版 ›」文字連結（中心頁 EDM／相簿分頁搜尋列右邊）：樣式與課表卡的「歷年課表 ›」一致。 */
export function CenterAlbumLink({ center, scope, label = "完整版" }: { center: string; scope: CenterAlbumScope; label?: string }) {
  const { c } = useTheme();
  return (
    <Pressable accessibilityRole="link" accessibilityLabel={`${label}（到課程 › 相簿）`} onPress={() => openCenterAlbum(center, scope)} hitSlop={8} style={{ minHeight: 44, justifyContent: "center" }}>
      <AppText variant="callout" style={{ color: c.accentText, fontWeight: "800" }}>{`${label} ›`}</AppText>
    </Pressable>
  );
}
