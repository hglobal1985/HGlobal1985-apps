import { Image, Platform, View, type StyleProp, type ViewStyle } from "react-native";
import { ART, type ArtName } from "./art";
import { artSize, spriteUri } from "./pixel";

/** 顯示一張像素素材。px＝每個像素放大幾倍（整數，邊緣才銳利）。 */
export function Sprite({ name, px = 3, flip, style, label }: { name: ArtName; px?: number; flip?: boolean; style?: StyleProp<ViewStyle>; label?: string }) {
  const a = ART[name];
  const { w, h } = artSize(a);
  const scale = Math.max(1, Math.round(px));
  return (
    <View style={style} accessible={!!label} accessibilityLabel={label} accessibilityRole={label ? "image" : undefined}>
      <Image
        source={{ uri: spriteUri(a, scale, flip) }}
        style={[{ width: w * px, height: h * px }, Platform.OS === "web" ? ({ imageRendering: "pixelated" } as object) : null]}
        resizeMode="stretch"
        fadeDuration={0}
      />
    </View>
  );
}

/** 用一張小磚（草、田）鋪滿一個區塊。 */
export function Tiled({ name, px = 3, style, children }: { name: ArtName; px?: number; style?: StyleProp<ViewStyle>; children?: React.ReactNode }) {
  const a = ART[name];
  const { w, h } = artSize(a);
  const scale = Math.max(1, Math.round(px));
  return (
    <View style={[{ overflow: "hidden" }, style]}>
      <View
        pointerEvents="none"
        style={[
          { position: "absolute", left: 0, top: 0, right: 0, bottom: 0 },
          Platform.OS === "web"
            ? ({ backgroundImage: `url(${spriteUri(a, scale)})`, backgroundRepeat: "repeat", backgroundSize: `${w * px}px ${h * px}px`, imageRendering: "pixelated" } as object)
            : null,
        ]}
      />
      {Platform.OS === "web" ? null : <NativeTiles name={name} px={px} />}
      {children}
    </View>
  );
}

/** 手機端：用幾列圖鋪滿（不用重複背景；最多鋪 14×16 塊）。 */
function NativeTiles({ name, px }: { name: ArtName; px: number }) {
  const a = ART[name];
  const { w, h } = artSize(a);
  const uri = spriteUri(a, Math.max(1, Math.round(px)));
  const cols = 14;
  const rows = 16;
  return (
    <View pointerEvents="none" style={{ position: "absolute", left: 0, top: 0 }}>
      {Array.from({ length: rows }, (_, r) => (
        <View key={r} style={{ flexDirection: "row" }}>
          {Array.from({ length: cols }, (_, c) => (
            <Image key={c} source={{ uri }} style={{ width: w * px, height: h * px }} resizeMode="stretch" fadeDuration={0} />
          ))}
        </View>
      ))}
    </View>
  );
}
