/** 一圈火花：圍在播放鈕外面慢慢轉；中間是空的。 */
import { wrap } from "../../wrap.ts";
import { useTheme } from "../../../kit/src/theme/theme.tsx";
import { Pic } from "../../../kit/src/skin/pic";

const C = ["#FFD66B", "#FF8AB0", "#8FE8FF", "#C9B6FF"];
const HALO = wrap(
  120,
  120,
  `<g transform="translate(60 60)" stroke-linecap="round">${Array.from({ length: 32 }, (_, i) => `<g transform="rotate(${(i * 360) / 32})"><path d="M0-43V${i % 2 ? -50 : -54}" stroke="${C[i % 4]}" stroke-width="2"/><circle cy="${i % 2 ? -54 : -58}" r="1.700" fill="${C[i % 4]}"/></g>`).join("")}</g>`,
);
/** 放在按鈕的正中間；size＝整圈多大。平板的按鈕會放大，火花跟著一樣放大才圍得住。 */
export function Halo({ size, around }: { size: number; /** 裡面那顆按鈕多大：算出要往外凸多少。 */ around: number }) {
  const { sz } = useTheme();
  const [w, at] = [sz(size), (sz(around) - sz(size)) / 2];
  return <Pic svg={HALO} w={w} h={w} x="nslow" style={{ position: "absolute", left: at, top: at }} />;
}
