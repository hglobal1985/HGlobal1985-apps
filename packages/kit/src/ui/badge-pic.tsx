/** 獎章那一張圖（擺在哪由 badge-box 算好）。網頁版見 badge-pic.web.tsx。 */
import { Image } from "react-native";
import type { BadgeBox } from "./badge-box.ts";

export const BadgePic = ({ src, at }: { src: string; at: BadgeBox["img"] }) => <Image source={{ uri: src }} style={{ position: "absolute", left: at.x, top: at.y, width: at.w, height: at.h }} />;
