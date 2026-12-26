/** 會重複鋪滿一條的小圖（積雪、燈串），和「這一塊怎麼動」的寫法。 */
import type { ViewStyle } from "react-native";
import { LIGHTS, SNOW, SNOW_DARK } from "../../../../shared/src/skins/xmas.ts";

const strip = (x: { w: number; h: number; src: string }, at = "0 0"): ViewStyle => ({ backgroundImage: `url("${x.src}")`, backgroundRepeat: "repeat-x", backgroundSize: `${x.w}px ${x.h}px`, backgroundPosition: at }) as object as ViewStyle;
export const snowStrip = (dark: boolean): ViewStyle => strip(dark ? SNOW_DARK : SNOW);
export const lightStrip = (at?: string): ViewStyle => strip(LIGHTS, at);
export const LIGHTS_H = LIGHTS.h;
export const FILL = { position: "absolute", top: 0, right: 0, bottom: 0, left: 0 } as const;
/** `<View {...act("train")}>`：動作寫在 dress.web.ts。 */
export const act = (x: string): object => ({ dataSet: { x } });
