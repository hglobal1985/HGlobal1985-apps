import Ionicons from "@expo/vector-icons/Ionicons";
import { useMemo } from "react";
import { Image, View } from "react-native";
import { resolveUrl } from "@/api/client";
import { useAvatarThumb } from "@/lib/thumb";
import { useTheme } from "@/theme/theme";
import { RotatingPhoto } from "./rotating-photo";

/**
 * 分享者的圓形人物封面照（杜杜龍 2026-12-07）：課程頁「人物」名片、「分享者與會員綁定」設定頁、「認識他」頁首共用。
 * 本站圖片自動用大頭照專用的小縮圖（useAvatarThumb，160×160）；沒有照片顯示淡綠底＋人形圖示。
 * urls＝這個人全部的人物封面照（杜杜龍 2026-12-08）：有兩張以上就自動輪播（RotatingPhoto，固定一秒一張、順序隨機，杜杜龍 2026-12-13），從 url 那一張開始。
 */
export function PersonAvatar({ url, urls, size, name, onShow }: { url: string | null; urls?: string[] | null; size: number; name: string; /** 輪播目前顯示第幾張（照 [url, ...urls] 去重後的順序）。 */ onShow?: (index: number) => void }) {
  const thumb = useAvatarThumb();
  const { c } = useTheme();
  const box = { width: size, height: size, borderRadius: size / 2, backgroundColor: c.accentSoft };
  const mode = thumb("/media/pub?k=x", size); // 縮圖設定載入前後網址不同，設定變了要重算
  const all = useMemo(() => {
    const list = [...new Set([...(url ? [url] : []), ...(urls ?? [])])];
    return list.map((u) => resolveUrl(thumb(u, size)));
  }, [url, (urls ?? []).join("\n"), size, mode]); // eslint-disable-line react-hooks/exhaustive-deps
  if (all.length > 1) return <RotatingPhoto uris={all} size={size} label={`${name}的人物封面照`} onShow={onShow} />;
  if (all.length) return <Image source={{ uri: all[0] }} style={box} resizeMode="cover" accessibilityLabel={`${name}的人物封面照`} />;
  return (
    <View style={[box, { alignItems: "center", justifyContent: "center" }]} accessibilityLabel={`${name}還沒有人物封面照`}>
      <Ionicons name="person" size={Math.round(size * 0.46)} color={c.accentText} />
    </View>
  );
}
