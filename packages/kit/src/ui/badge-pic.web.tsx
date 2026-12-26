/** 獎章的那一張圖（網頁版）：直接用瀏覽器的圖，不必為了它把原廠的圖片元件帶進第一包。 */
import type { BadgePicProps } from "./badge-pic.tsx";

export const BadgePic = ({ url, at }: BadgePicProps) => <img src={url} alt="" draggable={false} decoding="async" style={{ position: "absolute", left: at.x, top: at.y, width: at.w, height: at.h, maxWidth: "none" }} />;
