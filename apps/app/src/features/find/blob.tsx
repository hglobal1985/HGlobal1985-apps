/** 左邊流動的標籤：兩層疊著（這一區、下一區的顏色），捲過去時淡過去。位置全部由 glide 動，這裡只擺好零件，順序不可以改。 */
import { memo } from "react";
import { View, type ViewStyle } from "react-native";
import type { Glide } from "./glide-types.ts";

const at0 = { position: "absolute", top: 0, right: 0 } as const;
const paint = { backgroundColor: "currentColor" };
const curve = (y: string): object => ({ backgroundImage: `radial-gradient(circle at 0 ${y}, transparent 15.5px, currentColor 16px)` });
const PARTS: (ViewStyle | object)[] = [
  { ...at0, width: 16, height: 16, ...curve("0") },
  { ...at0, left: 6, height: 20, borderTopLeftRadius: 20, ...paint },
  { ...at0, left: 6, height: 1, transformOrigin: "0 0", ...paint },
  { ...at0, left: 6, height: 20, borderBottomLeftRadius: 20, ...paint },
  { ...at0, width: 16, height: 16, ...curve("100%") },
  { position: "absolute", top: 0, left: 0, width: 5, height: 1, transformOrigin: "0 0", ...paint },
];
const fill = { position: "absolute", top: 0, right: 0, bottom: 0, left: 0 } as const;

export const Blob = memo(function Blob({ glide }: { glide: Glide }) {
  return (
    <View ref={(el: unknown) => glide.blob(el)} aria-hidden style={{ ...fill, opacity: 0, pointerEvents: "none" }}>
      {[0, 1].map((k) => (
        <View key={k} style={fill}>
          {PARTS.map((s, i) => (
            <View key={i} style={s as ViewStyle} />
          ))}
        </View>
      ))}
    </View>
  );
});
