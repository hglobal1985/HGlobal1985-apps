/** 首頁的小樹在這一款是自己的植物：看課、澆水一樣會長大（第 0～5 階愈來愈大）。 */
import { View } from "react-native";
import { grow, type Scenic } from "../spec.ts";
import { photo } from "./parts.tsx";

export const plantOf = (x: Scenic) =>
  function Plant({ stage, size }: { stage: number; size: number }) {
    return (
      <View aria-hidden style={{ width: size, height: size * 1.22 }}>
        <View style={[{ flex: 1, transform: `scale(${grow(stage)})`, transformOrigin: "50% 100%" } as object, photo(x, "plant", "50% 100%", "contain")]} />
      </View>
    );
  };
