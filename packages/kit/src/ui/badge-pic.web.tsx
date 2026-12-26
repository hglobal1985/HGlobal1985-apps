/** 獎章那一張圖（網頁版）。用瀏覽器自己的圖片，第一次下載才不用帶一整套圖片元件。 */
import type { BadgeBox } from "./badge-box.ts";

export const BadgePic = ({ src, at }: { src: string; at: BadgeBox["img"] }) => (
  <img src={src} alt="" draggable={false} decoding="async" style={{ position: "absolute", left: at.x, top: at.y, width: at.w, height: at.h, maxWidth: "none" }} />
);
