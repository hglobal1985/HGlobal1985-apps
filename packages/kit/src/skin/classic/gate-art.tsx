/** 大門的畫：磚牆、拱門、兩扇綠門、葉子徽章、兩盞燈。全部是向量圖，放多大都清楚。 */
import { View } from "react-native";
import { Circle, Defs, G, LinearGradient, Path, RadialGradient, Rect, Stop, Svg } from "../../ui/svg";
import { useTheme } from "../../theme/theme.tsx";

/** 畫裡的顏色（磚、木門、黃銅）：是圖，不是介面，所以不放進顏色表。 */
const DAY = { wallA: "#E9D9BE", wallB: "#D9C19B", joint: "#C7AC83", stone: "#F6EFE0", sky: "#DCEBDD" };
const NIGHT = { wallA: "#4A4034", wallB: "#393127", joint: "#2B251D", stone: "#5D5344", sky: "#1B2A22" };

export function GateArt({ height }: { height: number }) {
  const { dark } = useTheme();
  const k = dark ? NIGHT : DAY;
  const bricks: string[] = [];
  for (let r = 0; r < 24; r++) for (let x = r % 2 ? -26 : 0; x < 780; x += 52) bricks.push(`M${x + 2} ${r * 22 + 2}h48v18h-48z`);
  return (
    <View style={{ height, overflow: "hidden", backgroundColor: k.joint }}>
      <Svg width="100%" height="100%" viewBox="190 60 400 440" preserveAspectRatio="xMidYMax slice">
        <Defs>
          <LinearGradient id="gw" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor={k.wallA} />
            <Stop offset="1" stopColor={k.wallB} />
          </LinearGradient>
          <LinearGradient id="gd" x1="0" y1="0" x2="1" y2="0">
            <Stop offset="0" stopColor="#0A4D30" />
            <Stop offset="0.5" stopColor="#12764A" />
            <Stop offset="1" stopColor="#0A4D30" />
          </LinearGradient>
          <RadialGradient id="gl" cx="0.5" cy="0.5" r="0.5">
            <Stop offset="0" stopColor="#FFE9A3" stopOpacity={dark ? 0.75 : 0.5} />
            <Stop offset="1" stopColor="#FFE9A3" stopOpacity="0" />
          </RadialGradient>
        </Defs>
        <Path d={bricks.join("")} fill="url(#gw)" />
        <Path d="M252 520V262a138 138 0 0 1 276 0v258z" fill={k.stone} />
        <Path d="M270 520V264a120 120 0 0 1 240 0v256z" fill={k.sky} />
        <G>
          <Path d="M270 520V264a120 120 0 0 1 118-120v376z" fill="url(#gd)" />
          <Path d="M510 520V264a120 120 0 0 0-118-120v376z" fill="url(#gd)" />
          {[292, 414].map((x) => (
            <G key={x} fill="none" stroke="#F5C842" strokeOpacity={0.55} strokeWidth={2.5}>
              <Rect x={x} y={290} width={74} height={92} rx={8} />
              <Rect x={x} y={398} width={74} height={104} rx={8} />
            </G>
          ))}
          <Path d="M390 144v376" stroke="#083D26" strokeWidth={4} />
          <Circle cx={376} cy={392} r={6} fill="#F5C842" />
          <Circle cx={404} cy={392} r={6} fill="#F5C842" />
        </G>
        <G transform="translate(390 226)">
          <Circle r={44} fill="#F5C842" />
          <Circle r={37} fill="#0C603C" />
          <Path d="M0 24V-2" stroke="#F5C842" strokeWidth={4} strokeLinecap="round" fill="none" />
          <Path d="M0 6C-13 6-20-1-20-14-7-14 0-7 0 6z" fill="#8FD0A8" />
          <Path d="M0-2C0-15 7-22 20-22 20-9 13-2 0-2z" fill="#FFFFFF" />
        </G>
        {[222, 558].map((x) => (
          <G key={x}>
            <Circle cx={x} cy={276} r={72} fill="url(#gl)" />
            <Path d={`M${x} 236v14`} stroke="#3B3226" strokeWidth={4} />
            <Path d={`M${x - 15} 252h30l-6 40h-18z`} fill="#FFE9A3" stroke="#3B3226" strokeWidth={4} strokeLinejoin="round" />
          </G>
        ))}
      </Svg>
    </View>
  );
}
