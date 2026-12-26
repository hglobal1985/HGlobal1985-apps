/** 首頁的小樹在耶誕節是一棵耶誕樹：看課、澆水照樣會長大，燈一閃一閃。 */
import { View } from "react-native";
import { XMAS_SNOW, xmasGrow, xmasTree } from "../../../../shared/src/skins/xmas.ts";
import { TREE_BOX } from "../../../../shared/src/walk/tree-shape.ts";
import { Ellipse, G, Path, Svg } from "../../ui/svg";

export function XmasTree({ stage, size }: { stage: number; size: number }) {
  return (
    <View aria-hidden style={{ width: size, height: size * 1.22 }}>
      <Svg width="100%" height="100%" viewBox={TREE_BOX}>
        {XMAS_SNOW.map((x) => (
          <Ellipse key={x.rx} {...x} />
        ))}
        <G transform={xmasGrow(stage)}>
          {xmasTree(stage).map((x) => (
            <Path key={x.d} d={x.d} fill={x.fill ?? "none"} stroke={x.line} {...(x.glow ? ({ className: `tw${x.glow}` } as object) : {})} />
          ))}
        </G>
      </Svg>
    </View>
  );
}
