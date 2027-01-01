/** 通行證：抬頭是放著煙火的夜空，下面一條金色到粉紅的亮邊。條碼、內容都一樣。 */
import { View } from "react-native";
import { PassView } from "../../../kit/src/skin/classic/pass.tsx";
import type { PassProps } from "../../../kit/src/skin/types.ts";
import { Sky } from "./sky.tsx";

const EDGE = { backgroundImage: "linear-gradient(90deg, #FFC94D, #F0719B 34%, #8B78E6 67%, #56C4E0)" } as object;
export default function Pass(p: PassProps) {
  return <PassView {...p} head={<Sky city={34} />} line={<View style={[{ height: 6 }, EDGE]} />} />;
}
