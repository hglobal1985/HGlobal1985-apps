/** 接著看：封面像一份還沒拆的禮物——上緣積雪、角落一個大蝴蝶結，播放鈕外面一圈冬青花圈慢慢轉。 */
import { View } from "react-native";
import { ContinueView } from "../../../kit/src/skin/classic/continue.tsx";
import { Pic } from "../../../kit/src/skin/pic";
import type { ContinueProps } from "../../../kit/src/skin/types.ts";
import { snowStrip } from "./marks.ts";
import { BOW } from "../pics.ts";
import { Wreath } from "./wreath.tsx";

export default function Continue(p: ContinueProps) {
  return (
    <ContinueView
      {...p}
      ring={
        <View style={{ position: "absolute", width: 0, height: 0 }}>
          <Wreath size={122} around={0} />
        </View>
      }
      over={
        <View aria-hidden style={{ position: "absolute", top: 0, left: 0, right: 0, height: 60, pointerEvents: "none" }}>
          <View style={[{ height: 9 }, snowStrip(false)]} />
          <Pic svg={BOW} w={66} h={48} x="wiggle" style={{ position: "absolute", top: 4, right: 6, "--r": "18deg" }} />
        </View>
      }
    />
  );
}
