/** 會重複鋪滿一條的小圖（金粉、彩旗），和「這一塊怎麼動」的寫法。 */
import type { ViewStyle } from "react-native";
import { FLAGS, GLITTER } from "../paint.ts";

const strip = (x: { w: number; h: number; src: string }, at = "0 0"): ViewStyle => ({ backgroundImage: `url("${x.src}")`, backgroundRepeat: "repeat-x", backgroundSize: `${x.w}px ${x.h}px`, backgroundPosition: at }) as object as ViewStyle;
export const glitterStrip = (at?: string): ViewStyle => strip(GLITTER, at);
export const flagStrip = (): ViewStyle => strip(FLAGS);
export const FLAGS_H = FLAGS.h;
export const FILL = { position: "absolute", top: 0, right: 0, bottom: 0, left: 0 } as const;
/** `<View {...act("nboom")}>`：動作寫在 ../moves.ts。 */
export const act = (x: string): object => ({ dataSet: { x } });
