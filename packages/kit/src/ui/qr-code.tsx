/** 行動條碼：`<QrCode text="https://…" size={220} />`。畫條碼的程式比較大，第一次用到才下載，先留一塊一樣大的白底。 */
import { View } from "react-native";
import { lazyPart } from "./lazy.tsx";
import type { QrProps } from "./qr-draw.tsx";

const Draw = lazyPart(() => import("./qr-draw.tsx"));
export const QrCode = (p: QrProps) => (
  <View style={{ width: p.size ?? 220, height: p.size ?? 220, borderRadius: 14, backgroundColor: "white" }}>
    <Draw {...p} />
  </View>
);
