/** SVG 零件（網頁版）：就是瀏覽器自己的標籤，不用把 react-native-svg 整套放進第一包。用法和 react-native-svg 一樣。 */
import { createElement, type ReactElement, type ReactNode, type SVGProps } from "react";

type P<T extends SVGElement> = Omit<SVGProps<T>, "ref"> & { children?: ReactNode };
const tag =
  <T extends SVGElement>(name: string) =>
  (props: P<T>): ReactElement =>
    createElement(name, props);

export const Svg = tag<SVGSVGElement>("svg");
export const G = tag<SVGGElement>("g");
export const Path = tag<SVGPathElement>("path");
export const Circle = tag<SVGCircleElement>("circle");
export const Ellipse = tag<SVGEllipseElement>("ellipse");
export const Rect = tag<SVGRectElement>("rect");
export const Line = tag<SVGLineElement>("line");
export const Polygon = tag<SVGPolygonElement>("polygon");
export const Defs = tag<SVGDefsElement>("defs");
export const LinearGradient = tag<SVGLinearGradientElement>("linearGradient");
export const RadialGradient = tag<SVGRadialGradientElement>("radialGradient");
export const Stop = tag<SVGStopElement>("stop");
export const ClipPath = tag<SVGClipPathElement>("clipPath");
/** 圖上的字。沒有寫字型的話，瀏覽器會用襯線字，和旁邊的字不像同一家。 */
export const SvgText = (props: P<SVGTextElement>): ReactElement => createElement("text", { fontFamily: "system-ui, -apple-system, sans-serif", ...props });
