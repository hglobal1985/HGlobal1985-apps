/** 佈景用的小圖（手機 App 版，先不會動）。網頁版是 pic.web.tsx。 */
import { View } from "react-native";
import { SvgXml } from "react-native-svg";

export type PicProps = { svg: string; w: number | string; h: number | string; x?: string; style?: object };
export const Pic = ({ svg, w, h, style }: PicProps) => (
  <View aria-hidden style={[{ width: w, height: h, pointerEvents: "none" }, style] as object}>
    <SvgXml xml={svg} width="100%" height="100%" />
  </View>
);
