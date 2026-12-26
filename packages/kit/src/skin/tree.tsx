/** 首頁的小樹：看課、澆水就會長大。stage 0～5。 */
import { View } from "react-native";
import { TREE_BOX, TREE_SOIL, TREE_TRUNK, treeGrow, treeParts } from "../../../shared/src/walk/tree-shape.ts";
import { useSkin } from "./skin.tsx";
import { G, Path, Ellipse, Svg } from "../ui/svg";

export function Tree({ stage, size = 100 }: { stage: number; size?: number }) {
  const Own = useSkin().tree;
  if (Own) return <Own stage={stage} size={size} />;
  return (
    <View aria-hidden style={{ width: size, height: size * 1.22 }}>
      <Svg width="100%" height="100%" viewBox={TREE_BOX}>
        {TREE_SOIL.map((x) => (
          <Ellipse key={x.rx} {...x} />
        ))}
        <G transform={treeGrow(stage)}>{treeParts(stage).map((x) => (x.fill ? <Path key={x.d} d={x.d} fill={x.fill} /> : <Path key={x.d} d={x.d} stroke={TREE_TRUNK} strokeWidth={4} strokeLinecap="round" fill="none" />))}</G>
      </Svg>
    </View>
  );
}
