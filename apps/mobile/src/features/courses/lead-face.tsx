import Ionicons from "@expo/vector-icons/Ionicons";
import { useState } from "react";
import { Image, View } from "react-native";
import { resolveUrl, type Lesson } from "@/api/client";
import { useThumb } from "@/lib/thumb";
import { useTheme } from "@/theme/theme";

/**
 * 【一鍵復原開關】播放清單左側用分享者大頭照取代播放三角形（杜杜龍 2026-12-09 試做）。
 * 不喜歡：把 true 改成 false 再部署，全站立刻恢復成播放三角形（右下角徽章、綠色鎖頭不受影響）。
 */
export const SHARER_FACE_LEAD = true;

/** 大頭照圓形的直徑（杜杜龍 2026-12-09：再放大，比播放三角形大一些）。 */
const FACE = 40;

/**
 * 播放清單左側的主圖示（尚未播放時；播放中／暫停／讀取中仍由 `NowPlayingIcon` 負責，不經過這裡）：
 * 分享者有大頭照（`lesson.sharerFace`）就顯示圓形大頭照；沒有就是原本的播放三角形（音檔＝音符）。
 * 鎖住不再換成鎖頭圖示（杜杜龍 2026-12-09：改用右下角綠色鎖頭徽章，見 `LeadMarks` 的 locked）。
 */
export function LeadIcon({ lesson, color, size = 28 }: { lesson: Pick<Lesson, "sharerFace" | "kind">; color: string; size?: number }) {
  const thumb = useThumb();
  const { c } = useTheme();
  const [failed, setFailed] = useState(false);
  const face = SHARER_FACE_LEAD && !failed ? lesson.sharerFace : undefined;
  if (face) {
    return (
      <View style={{ width: FACE, height: FACE, borderRadius: FACE / 2, overflow: "hidden", backgroundColor: c.accentSoft }}>
        <Image source={{ uri: thumb(resolveUrl(face), FACE * 2) }} style={{ width: FACE, height: FACE }} resizeMode="cover" onError={() => setFailed(true)} accessibilityIgnoresInvertColors />
      </View>
    );
  }
  return <Ionicons name={lesson.kind === "audio" ? "musical-notes-outline" : "play-circle-outline"} size={size} color={color} />;
}
