/** 通行證：抬頭是下著雪的夜空，雪橇飛過去；下面一條枴杖糖的斜紋。條碼、內容都一樣。 */
import { View } from "react-native";
import { PassView } from "../../../kit/src/skin/classic/pass.tsx";
import type { PassProps } from "../../../kit/src/skin/types.ts";
import { Sky } from "./sky.tsx";

const CANDY = { backgroundImage: "repeating-linear-gradient(-45deg, #D43B45 0 10px, #FFFFFF 10px 20px)" } as object;
export default function Pass(p: PassProps) {
  return <PassView {...p} head={<Sky santa />} line={<View style={[{ height: 6 }, CANDY]} />} />;
}
