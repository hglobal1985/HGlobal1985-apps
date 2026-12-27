/** 會重複鋪滿一條的小圖（積雪、燈串），和「這一塊怎麼動」的寫法。 */
import type { ViewStyle } from "react-native";
import { CANDY_EDGE, LIGHTS, SNOW, SNOW_DARK } from "../../../../shared/src/skins/xmas.ts";

const strip = (x: { w: number; h: number; src: string }, at = "0 0"): ViewStyle => ({ backgroundImage: `url("${x.src}")`, backgroundRepeat: "repeat-x", backgroundSize: `${x.w}px ${x.h}px`, backgroundPosition: at }) as object as ViewStyle;
export const snowStrip = (dark: boolean): ViewStyle => strip(dark ? SNOW_DARK : SNOW);
export const lightStrip = (at?: string): ViewStyle => strip(LIGHTS, at);
/** 左側欄：上面積雪，右邊一條拐杖糖。 */
export const candyEdge = (dark: boolean, top: number): ViewStyle => {
  const s = dark ? SNOW_DARK : SNOW;
  return { backgroundImage: `url("${s.src}"),${CANDY_EDGE}`, backgroundRepeat: "repeat-x,no-repeat", backgroundSize: `${s.w}px ${s.h}px,5px 100%`, backgroundPosition: `0 ${top}px,100% 0` } as object as ViewStyle;
};
export const LIGHTS_H = LIGHTS.h;
export const FILL = { position: "absolute", top: 0, right: 0, bottom: 0, left: 0 } as const;
/** `<View {...act("train")}>`：動作寫在 dress.web.ts。 */
export const act = (x: string): object => ({ dataSet: { x } });
