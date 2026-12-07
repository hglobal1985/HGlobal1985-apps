import { useEffect, useState } from "react";
import { Image, StyleSheet } from "react-native";
import { BlurredContain } from "@/ui/stage-frame";

/**
 * 橫式縮圖框裡的封面圖（杜杜龍 2026-12-07 統一成模組）：橫式圖照常鋪滿（cover）；
 * **直式圖**（高比寬大）就完整顯示在中間，兩側用「同一張圖放大＋超級模糊」填滿——設定與影片播放器的底圖完全一樣（`BlurredContain`）。
 * 清單列縮圖（`RowThumb`）等橫式框都用它；要改模糊做法只改 `BlurredContain`。
 */
export function CoverFill({ uri, label }: { uri: string; label?: string }) {
  const [portrait, setPortrait] = useState(false);
  useEffect(() => {
    let alive = true;
    setPortrait(false);
    Image.getSize(uri, (w, h) => alive && setPortrait(h > w), () => undefined);
    return () => {
      alive = false;
    };
  }, [uri]);
  return portrait ? <BlurredContain uri={uri} label={label} /> : <Image source={{ uri }} style={StyleSheet.absoluteFill} resizeMode="cover" accessibilityLabel={label} accessibilityIgnoresInvertColors />;
}
