/** 一圈梅花和銅錢：圍在播放鈕外面慢慢轉；中間是空的。 */
import { View } from "react-native";
import { COIN_BIT, PLUM, PLUM_RED } from "../bits.ts";
import { useTheme } from "../../../kit/src/theme/theme.tsx";
import { act, paper } from "./marks.ts";

const inner = (svg: string): string => svg.replace(/^<svg[^>]*>|<\/svg>$/g, "");
const HALO = paper(
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120"><g transform="translate(60 60)">${Array.from({ length: 16 }, (_, i) => `<g transform="rotate(${i * 22.5})translate(${i % 2 ? "-5 -56" : "-7.200 -59"})scale(${i % 2 ? 0.5 : 0.6})">${inner(i % 2 ? COIN_BIT : i % 4 ? PLUM_RED : PLUM)}</g>`).join("")}</g></svg>`,
);
/** 放在按鈕的正中間；size＝整圈多大。平板的按鈕會放大，花圈跟著一樣放大才圍得住。 */
export function Halo({ size, around }: { size: number; /** 裡面那顆按鈕多大：算出要往外凸多少。 */ around: number }) {
  const { sz } = useTheme();
  const [w, at] = [sz(size), (sz(around) - sz(size)) / 2];
  return <View aria-hidden {...act("cslow")} style={[{ position: "absolute", left: at, top: at, width: w, height: w, pointerEvents: "none" }, HALO]} />;
}
