/** 通行證：抬頭是年夜的屋頂（字多，不掛燈籠），下面一條金色的亮邊。條碼、內容都一樣。 */
import { View } from "react-native";
import { PassView } from "../../../kit/src/skin/classic/pass.tsx";
import type { PassProps } from "../../../kit/src/skin/types.ts";
import { Sky } from "./sky.tsx";

const EDGE = { backgroundImage: "linear-gradient(90deg, #C8871C, #FFE9A8 30%, #F5C04A 60%, #C8871C)" } as object;
export default function Pass(p: PassProps) {
  return <PassView {...p} head={<Sky roof={34} lamps={false} />} line={<View style={[{ height: 6 }, EDGE]} />} />;
}
