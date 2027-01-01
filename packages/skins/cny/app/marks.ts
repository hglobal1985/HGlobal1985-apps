/** 會重複鋪滿一條的小圖（回紋、小燈籠）、把一塊圖變成背景，和「這一塊怎麼動」的寫法。 */
import type { ViewStyle } from "react-native";
import { FRET, LAMPS } from "../paint.ts";
import { alone, type Spot } from "../scene.ts";
import { picUrl } from "../trims.ts";

const strip = (x: { w: number; h: number; src: string }, at = "0 0"): ViewStyle => ({ backgroundImage: `url("${x.src}")`, backgroundRepeat: "repeat-x", backgroundSize: `${x.w}px ${x.h}px`, backgroundPosition: at }) as object as ViewStyle;
export const fretStrip = (at?: string): ViewStyle => strip(FRET, at);
export const lampStrip = (): ViewStyle => strip(LAMPS);
export const LAMPS_H = LAMPS.h;
export const FILL = { position: "absolute", top: 0, right: 0, bottom: 0, left: 0 } as const;
/** `<View {...act("csway")}>`：動作寫在 ../moves.ts。 */
export const act = (x: string): object => ({ dataSet: { x } });
/** 一整張圖當背景：每一張自己一個世界，漸層的名字不會互相搶，手機也只要畫一次。 */
export const paper = (svg: string): ViewStyle => ({ backgroundImage: picUrl(svg), backgroundSize: "100% 100%", backgroundRepeat: "no-repeat" }) as object as ViewStyle;
/** 一塊零件（可以疊幾塊）當背景，和它佔多大（放大一倍時）。 */
export const piece = (...list: Spot[]): { at: ViewStyle; box: readonly [number, number, number, number] } => {
  const [p] = list[0]!;
  return { at: paper(alone(...list)), box: [p[0], p[1], p[2], p[3]] };
};
