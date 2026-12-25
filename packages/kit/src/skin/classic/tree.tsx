/** 首頁的小樹：看課、澆水就會長大。stage 0～5。 */
import { View } from "react-native";
import { G, Path, Ellipse, Svg } from "../../ui/svg";

export function Tree({ stage, size = 100 }: { stage: number; size?: number }) {
  const k = 0.78 + Math.min(5, Math.max(0, stage)) * 0.06;
  return (
    <View aria-hidden style={{ width: size, height: size * 1.22 }}>
      <Svg width="100%" height="100%" viewBox="46 26 100 122">
        <Ellipse cx={96} cy={132} rx={34} ry={9} fill="#8A5A2B" />
        <Ellipse cx={96} cy={129} rx={27} ry={6} fill="#A9713B" />
        <G transform={`translate(96 128) scale(${k}) translate(-96 -128)`}>
          <Path d="M96 128V84" stroke="#0C603C" strokeWidth={4} strokeLinecap="round" fill="none" />
          <Path d="M96 104C84 102 76 94 76 84c12 0 20 8 20 20z" fill="#2F8A5B" />
          <Path d="M96 94c10-2 18-10 18-20-12 0-18 8-18 20z" fill="#5DB383" />
          {stage > 1 ? <Path d="M96 84C86 83 79 76 79 66c11 0 17 7 17 18z" fill="#5DB383" /> : null}
          {stage > 2 ? <Path d="M96 80c7-3 12-10 11-19-9 1-13 9-11 19z" fill="#2F8A5B" /> : null}
          {stage > 3 ? <Path d="M96 66c-8-2-12-8-11-16 8 1 12 7 11 16z" fill="#2F8A5B" /> : null}
          {stage > 4 ? <Path d="M96 62c6-3 9-9 8-16-8 1-10 8-8 16z" fill="#F5C842" /> : null}
        </G>
      </Svg>
    </View>
  );
}
