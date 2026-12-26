/** 佈景用的小圖（網頁版）：給一段向量圖就畫出來。x＝要套哪一種動作（那一款佈景的樣式裡 [data-x="…"]）。 */
import type { PicProps } from "./pic.tsx";

export const Pic = ({ svg, w, h, x, style }: PicProps) => <div aria-hidden data-x={x} style={{ width: w, height: h, flex: "none", pointerEvents: "none", ...style }} dangerouslySetInnerHTML={{ __html: svg }} />;
