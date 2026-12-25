/**
 * 圖片：畫面上每一張圖都用它。自動拿合適的大小、捲到附近才下載、壞掉換成 App 圖示。
 *   <Img src={cover} w={160} ratio={16 / 9} radius={12} />
 *   <View style={{ width: 90, height: 60 }}><Img src={cover} w={90} fill /></View>
 */
import { useState } from "react";
import { Image, PixelRatio, View } from "react-native";
import { apiUrl } from "../data/client.ts";
import { useTheme } from "../theme/theme.tsx";
import { ImgFallback } from "./img-fallback.tsx";
import type { ImgProps } from "./img-types.ts";
import { sized, widthFor, ytThumb } from "./media-url.ts";

export function Img({ src, w = 320, ratio, fill, fit = "cover", radius, fallback = "app", clear, alt, avatar, children, style }: ImgProps) {
  const { c } = useTheme();
  const [bad, setBad] = useState<string | null>(null);
  const lost = !src || bad === src;
  return (
    <View style={[fill ? { position: "absolute", top: 0, right: 0, bottom: 0, left: 0 } : { width: "100%", aspectRatio: ratio }, { overflow: "hidden", borderRadius: radius, backgroundColor: clear ? undefined : c.surfaceMuted }, style]}>
      {lost ? (
        fallback === "app" ? (
          <ImgFallback />
        ) : fallback === "none" ? null : (
          fallback
        )
      ) : (
        <Image source={{ uri: apiUrl(ytThumb(sized(src, widthFor(w, PixelRatio.get(), avatar)), w)) }} resizeMode={fit} onError={() => setBad(src)} accessible={!!alt} accessibilityLabel={alt} style={{ position: "absolute", width: "100%", height: "100%" }} />
      )}
      {children}
    </View>
  );
}
// rect（只看一塊）手機 App 版先照一般的填滿，包 App 時再補。
export { fromPic, type ImgProps } from "./img-types.ts";
