/** 風景款共用的小零件：一張圖當背景、一條會重複的花邊、會飄的小東西、照寬度選圖。 */
import { View, type ViewStyle } from "react-native";
import { Pic } from "../../../kit/src/skin/pic";
import { useTheme } from "../../../kit/src/theme/theme.tsx";
import { weak } from "../../../kit/src/theme/weak";
import { art, luck, type Scenic, type Tile } from "../spec.ts";

export const FILL = { position: "absolute", top: 0, right: 0, bottom: 0, left: 0 } as const;
/** `<View {...act("vbob")}>`：動作寫在 ../moves.ts。 */
export const act = (x: string): object => ({ dataSet: { x } });
const css = (x: object): ViewStyle => x as ViewStyle;
/** 一條花邊。 */
export const lace = (t: Tile, at = "0 0"): ViewStyle => css({ backgroundImage: `url("${t.src}")`, backgroundRepeat: "repeat-x", backgroundSize: `${t.w}px ${t.h}px`, backgroundPosition: at });
/** 一張圖鋪滿：預設對齊下面中間。 */
export const photo = (x: Scenic, name: string, at = "50% 100%", size = "cover"): ViewStyle => css({ backgroundImage: `url(${art(x, name)})`, backgroundRepeat: "no-repeat", backgroundSize: size, backgroundPosition: at });
/** 漸層的底。 */
export const wash = (v: string): ViewStyle => css({ backgroundImage: v });

/** 淡淡飄著的小東西。數量少、位置每次一樣；舊手機再少一半。 */
export function Drift({ x, n, opacity = 1 }: { x: Scenic; n: number; opacity?: number }) {
  const { way, size, secs = way === "glow" ? 8 : 15, use } = x.air;
  const kinds = use ?? x.bits.map((_, i) => i);
  return (
    <View aria-hidden style={[FILL, { overflow: "hidden", pointerEvents: "none", opacity }]}>
      {Array.from({ length: weak() ? Math.ceil(n / 2) : n }, (_, i) => {
        const last = secs * (0.8 + luck(i, 78.233) * 0.6);
        const s = Math.round(size[0] + luck(i) * (size[1] - size[0]));
        return (
          <View key={i} {...act(`v${way}${i % 2}`)} style={[{ position: "absolute", top: way === "glow" ? `${Math.round(luck(i, 51.7) * 92)}%` : 0, left: `${((i * 0.618) % 1) * 100}%` }, { animationDuration: `${last}s`, animationDelay: `${-luck(i, 39.425) * last}s` } as object]}>
            <Pic svg={x.bits[kinds[i % kinds.length]!]!} w={s} h={s} />
          </View>
        );
      })}
    </View>
  );
}
/** 小樹卡、Am-Card 條碼抬頭的背景。 */
export function Plot({ x }: { x: Scenic }) {
  const { dark } = useTheme();
  const night = dark && !x.nightPlot;
  return <View aria-hidden style={[FILL, { pointerEvents: "none" }, night ? wash(x.deep) : photo(x, "plot")]} />;
}
