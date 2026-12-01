import { Image, Platform, View, type StyleProp, type ViewStyle } from "react-native";
import { ART, type ArtName } from "./art";
import { artSize, spriteUri } from "./pixel";
import { skinOf, type ThemeId, useFarmTheme } from "./themes";
import { hasVec, Vec } from "./vec";

/**
 * 顯示一張素材。px＝每個像素格的大小（版面尺寸以像素素材為準，換風格時版面不會跳動）。
 * 「花園手帳」風格有向量素材就用向量，沒有的用像素素材頂替；theme 可強制指定風格（風格預覽用）。
 */
export function Sprite({ name, px = 3, flip, style, label, theme }: { name: ArtName; px?: number; flip?: boolean; style?: StyleProp<ViewStyle>; label?: string; theme?: ThemeId }) {
  const cur = useFarmTheme();
  const a = ART[name];
  const { w, h } = artSize(a);
  const scale = Math.max(1, Math.round(px));
  if (skinOf(theme ?? cur).paper && hasVec(name, theme ?? cur)) {
    return (
      <View style={[{ transform: flip ? [{ scaleX: -1 }] : undefined }, style]} accessible={!!label} accessibilityLabel={label} accessibilityRole={label ? "image" : undefined}>
        <Vec name={name} width={w * px} height={h * px} theme={theme ?? cur} />
      </View>
    );
  }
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

/** 用一張小磚（草、田）鋪滿一個區塊。（像素風專用；花園手帳風用 GardenSoil）*/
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
