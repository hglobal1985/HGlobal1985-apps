import Ionicons from "@expo/vector-icons/Ionicons";
import { Image, View } from "react-native";
import { resolveUrl } from "@/api/client";
import { useThumb } from "@/lib/thumb";
import { useTheme } from "@/theme/theme";

/**
 * 分享者的圓形人物封面照（杜杜龍 2026-12-07）：課程頁「人物」名片、「分享者與會員綁定」設定頁共用。
 * 本站圖片自動用縮圖（useThumb）；沒有照片顯示淡綠底＋人形圖示。
 */
export function PersonAvatar({ url, size, name }: { url: string | null; size: number; name: string }) {
  const thumb = useThumb();
  const { c } = useTheme();
  const box = { width: size, height: size, borderRadius: size / 2, backgroundColor: c.accentSoft };
  if (url) return <Image source={{ uri: resolveUrl(thumb(url, size)) }} style={box} resizeMode="cover" accessibilityLabel={`${name}的人物封面照`} />;
  return (
    <View style={[box, { alignItems: "center", justifyContent: "center" }]} accessibilityLabel={`${name}還沒有人物封面照`}>
      <Ionicons name="person" size={Math.round(size * 0.46)} color={c.accentText} />
    </View>
  );
}
