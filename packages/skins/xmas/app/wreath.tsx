/** 冬青花圈：圍在播放鈕外面慢慢轉；中間是空的。 */
import { wrap } from "../../wrap.ts";
import { useTheme } from "../../../kit/src/theme/theme.tsx";
import { Pic } from "../../../kit/src/skin/pic";

const turn = (deg: number, r: number): string => `rotate(${deg}) translate(0 ${-r})`;
const LEAF = '<path d="M0-9C5-6 6 1 0 9-6 1-5-6 0-9z"';
const WREATH = wrap(
  120,
  120,
  `<g transform="translate(60 60)"><circle r="48" fill="none" stroke="#1F6B45" stroke-width="13"/>${Array.from({ length: 26 }, (_, i) => `<g transform="${turn((i * 360) / 26, i % 2 ? 52 : 44)} rotate(${i % 2 ? 62 : 118})">${LEAF} fill="${["#2F8A5B", "#27794F", "#3FA66B"][i % 3]}"/></g>`).join("")}${Array.from({ length: 7 }, (_, i) => `<g transform="${turn((i * 360) / 7 + 12, 48)}"><circle cx="-3" r="3.400" fill="#C8303B"/><circle cx="3" cy="1" r="3.400" fill="#E5484F"/><circle cy="-4" r="3" fill="#F5C842"/></g>`).join("")}</g>`,
);
/** 放在按鈕的正中間；size＝整圈多大。平板的按鈕會放大，花圈跟著一樣放大才圍得住。 */
export function Wreath({ size, around }: { size: number; /** 裡面那顆按鈕多大：算出要往外凸多少。 */ around: number }) {
  const { sz } = useTheme();
  const [w, at] = [sz(size), (sz(around) - sz(size)) / 2];
  return <Pic svg={WREATH} w={w} h={w} x="slow" style={{ position: "absolute", left: at, top: at }} />;
}
