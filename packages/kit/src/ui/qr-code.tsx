/**
 * 行動條碼：`<QrCode text="https://…" size={220} />`，全站的條碼都用它。畫條碼的程式比較大，第一次用到才下載，先留一塊一樣大的白底。
 * 看得到條碼的時候，螢幕不會自己變暗、關掉（杜杜龍 2026-12-10）；亮度調到最亮在 glow.tsx（杜杜龍 2026-12-28）。
 */
import { Image, View } from "react-native";
import { useBright } from "./glow";
import { useKeepAwake } from "./keep-awake";
import { lazyPart } from "./lazy.tsx";
import type { QrProps } from "./qr-draw.tsx";

const Draw = lazyPart(() => import("./qr-draw.tsx"));
/** 先把畫條碼的程式下載好：到了會場沒有網路，通行證照樣畫得出來。 */
export const warmQr = Draw.load;
export function QrCode(p: QrProps) {
  useKeepAwake();
  const size = p.size ?? 220;
  return (
    <View style={{ width: size, height: size, borderRadius: 14, backgroundColor: "white" }}>
      <Draw {...p} />
    </View>
  );
}
/** 會員自己上傳的行動條碼：原圖直接放，只跟著格子縮放，不重畫、不裁圓角、不調顏色。 */
export function QrPhoto({ src, size = 220, label = "行動條碼" }: { src: string; size?: number; label?: string }) {
  useKeepAwake();
  useBright();
  return (
    <View style={{ width: size, height: size, backgroundColor: "white" }}>
      <Image source={{ uri: src }} accessibilityLabel={label} resizeMode="contain" style={{ width: size, height: size }} />
    </View>
  );
}
