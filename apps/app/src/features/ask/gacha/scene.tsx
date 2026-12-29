/** 扭蛋的畫面（手機 App 版）：先不畫會滾的蛋，按了馬上打開。網頁版是 scene.web.tsx。 */
import { useImperativeHandle } from "react";
import { View } from "react-native";
import { gacha } from "@kit/theme/tokens.ts";
import type { SceneProps } from "./scene-types.ts";

export function Scene({ ref, pick, onBeat }: SceneProps) {
  useImperativeHandle(ref, () => ({
    draw: () => {
      pick();
      onBeat("mix");
      onBeat("open");
      onBeat("done");
    },
    reset: () => undefined,
    nudge: () => undefined,
    lean: () => undefined,
  }));
  return <View style={{ position: "absolute", top: 0, right: 0, bottom: 0, left: 0, backgroundColor: gacha.wall[1] }} />;
}
