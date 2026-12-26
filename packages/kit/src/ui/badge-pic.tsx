/** 獎章的那一張圖，放在框裡指定的位置（手機 App 版）。網頁版是 badge-pic.web.tsx。 */
import { Image } from "react-native";

export type BadgePicProps = { url: string; at: { x: number; y: number; w: number; h: number } };
export const BadgePic = ({ url, at }: BadgePicProps) => <Image source={{ uri: url }} style={{ position: "absolute", left: at.x, top: at.y, width: at.w, height: at.h }} />;
