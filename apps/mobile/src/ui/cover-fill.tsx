import { useEffect, useState } from "react";
import { Platform, StyleSheet, View } from "react-native";
import { SafeImage as Image } from "@/ui/safe-image";
import { BlurredContain } from "@/ui/stage-frame";
import { SoftBackdrop, useSoftInfo } from "@/ui/soft-backdrop";

/**
 * 橫式縮圖框裡的封面圖（杜杜龍 2026-12-07 統一成模組）：橫式圖照常鋪滿（cover）；
 * **直式圖與正方形圖**（寬不到高的 1.2 倍，例如杜杜龍裁切成方形的人物封面照，2026-12-08）完整顯示在中間，兩側用超級模糊底圖填滿——和影片播放器的底圖同一個模組（`BlurredContain`／`SoftBackdrop`）。
 * **YouTube 直式／非 16:9 影片的自動截圖**（YouTube 自己在兩側補黑邊、淡模糊或放大畫面）：只留中間那條真正的影片畫面，
 * 兩側換成同一組超級模糊（底圖只取中間真正畫面的顏色，杜杜龍 2026-12-07）。判斷與模糊規格都在 `ui/soft-backdrop.tsx`，要改只改那裡。
 */
export function CoverFill({ uri, label }: { uri: string; label?: string }) {
  const [portrait, setPortrait] = useState(false);
  const [w, setW] = useState(0);
  const info = useSoftInfo(uri, true);
  const strip = info?.strip ?? 0;
  useEffect(() => {
    let alive = true;
    setPortrait(false);
    Image.getSize(
      uri,
      (iw, ih) => alive && setPortrait(iw < ih * 1.2), // 正方形（含接近正方形，例如裁切成方形的人物封面照）也完整顯示＋模糊底（杜杜龍 2026-12-08）
      () => undefined,
    );
    return () => {
      alive = false;
    };
  }, [uri]);
  if (portrait) return <BlurredContain uri={uri} label={label} />;
  if (strip && Platform.OS === "web") {
    const sw = w * strip;
    return (
      <View style={StyleSheet.absoluteFill} onLayout={(e) => setW(e.nativeEvent.layout.width)}>
        <SoftBackdrop uri={uri} info={info} />
        {w ? (
          <View style={{ position: "absolute", top: 0, bottom: 0, left: (w - sw) / 2, width: sw, overflow: "hidden" }}>
            <Image source={{ uri }} resizeMode="cover" style={{ position: "absolute", top: 0, bottom: 0, left: -(w - sw) / 2, width: w }} accessibilityLabel={label} accessibilityIgnoresInvertColors />
          </View>
        ) : null}
      </View>
    );
  }
  return <Image source={{ uri }} style={StyleSheet.absoluteFill} resizeMode="cover" accessibilityLabel={label} accessibilityIgnoresInvertColors />;
}
