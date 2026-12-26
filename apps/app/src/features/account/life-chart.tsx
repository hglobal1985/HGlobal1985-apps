/**
 * 生命靈數九宮格：從生日算出來的。每個數字有自己的一格，圈圈從中間往外長，數字的位置不會跟著動。
 * 個人頁、自己的基本資料都用它。
 */
import { View } from "react-native";
import { useTheme } from "@kit/theme";
import { Fold, Text } from "@kit/ui";
import { Circle, Line, Polygon, Rect, Svg, SvgText } from "@kit/ui/svg";
import type { LifeChart, Rings } from "@shared/id-api.ts";

/** 1～9 排三直排；0 自己在第四排、9 的右邊。 */
const COLS = 4;
const CW = 72;
const CH = 80;
/** 最大的圈不超出自己那一格。 */
const MAX_R = 34;
const FIRST_R = 15;
const STEP = 4.5;
const THIN = 1.5;
const at = (n: number) => (n === 0 ? { x: CW * 3.5, y: CH * 2.5 } : { x: CW * (Math.floor((n - 1) / 3) + 0.5), y: CH * (((n - 1) % 3) + 0.5) });
/** 天賦數：出現幾次就畫幾個三角形，一個比一個大，間隔和圈圈一樣。 */
const TRI = { apex: 14.25, base: 9.75, half: 15, cy: 1.44, inner: 8.31 };
function triangle(x: number, y: number, k: number): string {
  const f = 1 + (k * STEP) / TRI.inner;
  const p = (dx: number, dy: number) => `${(x + dx * f).toFixed(1)},${(y + TRI.cy + (dy - TRI.cy) * f).toFixed(1)}`;
  return `${p(0, -TRI.apex)} ${p(-TRI.half, TRI.base)} ${p(TRI.half, TRI.base)}`;
}

function useInks() {
  const { c, tint } = useTheme();
  return { black: c.text, birthday: c.gold, zodiac: tint("purple"), talent: tint("green"), life: tint("red"), line: tint("blue"), paper: c.surface, none: c.border };
}
function Cell({ n, r }: { n: number; r: Rings }) {
  const ink = useInks();
  const { x, y } = at(n);
  const rings = [...Array.from({ length: r.black }, () => ink.black), ...(r.birthday ? [ink.birthday] : []), ...(r.zodiac ? [ink.zodiac] : [])];
  const step = rings.length > 1 ? Math.min(STEP, (MAX_R - FIRST_R) / (rings.length - 1)) : 0;
  return (
    <>
      {/* 線只畫到最裡面那一圈，不壓到數字 */}
      <Circle cx={x} cy={y} r={FIRST_R} fill={ink.paper} />
      {rings.map((color, i) => (
        <Circle key={i} cx={x} cy={y} r={FIRST_R + i * step} fill="none" stroke={color} strokeWidth={THIN} />
      ))}
      {Array.from({ length: r.talent }, (_, k) => (
        <Polygon key={k} points={triangle(x, y, k)} fill="none" stroke={ink.talent} strokeWidth={THIN} strokeLinejoin="round" />
      ))}
      {r.life ? <Rect x={x - 14} y={y - 14} width={28} height={28} rx={2} fill="none" stroke={ink.life} strokeWidth={THIN} /> : null}
      <SvgText x={x} y={y + 9} textAnchor="middle" fontSize={26} fontWeight="800" fill={rings.length || r.talent || r.life ? ink.black : ink.none}>
        {n}
      </SvgText>
    </>
  );
}
function Lines({ list, dash }: { list: readonly (readonly number[])[]; dash?: string }) {
  const { line } = useInks();
  return list.map((l) => {
    const [a, b] = [at(l[0]!), at(l[l.length - 1]!)];
    return <Line key={l.join("")} x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke={line} strokeWidth={THIN} strokeLinecap="round" strokeDasharray={dash} />;
  });
}
const ORDER = [1, 2, 3, 4, 5, 6, 7, 8, 9, 0];

export function LifeChartView({ chart, legend }: { chart: LifeChart; /** 下面可以展開「怎麼看」。 */ legend?: boolean }) {
  const { c, sp } = useTheme();
  const ink = useInks();
  const facts = [
    { key: "z", label: `星座：${chart.zodiac_name}`, value: chart.zodiac_number, color: ink.zodiac },
    { key: "b", label: "生日數：", value: chart.birthday_number, color: c.warning },
    { key: "t", label: "天賦數：", value: chart.talent_numbers.join("、") || "—", color: ink.talent },
    { key: "l", label: "加總命數：", value: chart.life_number, color: ink.life },
  ];
  return (
    <View style={{ width: "100%", maxWidth: 440, alignSelf: "center", gap: sp(8) }}>
      <View style={{ flexDirection: "row", flexWrap: "wrap", rowGap: sp(4) }}>
        {facts.map((f) => (
          <Text key={f.key} variant="callout" style={{ width: "50%", color: f.color }}>
            {f.label} {f.value}
          </Text>
        ))}
      </View>
      <View role="img" aria-label="彩色九宮格" style={{ width: "100%", aspectRatio: (CW * COLS) / (CH * 3) }}>
        <Svg viewBox={`0 0 ${CW * COLS} ${CH * 3}`} width="100%" height="100%">
          <Lines list={chart.sub_lines} dash="7 6" />
          <Lines list={chart.lines} />
          {ORDER.map((n) => (
            <Cell key={n} n={n} r={chart.rings[n]!} />
          ))}
        </Svg>
      </View>
      {legend ? (
        <Fold title="這張圖怎麼看" icon="help-circle-outline">
          <Legend />
        </Fold>
      ) : null}
    </View>
  );
}
function Legend() {
  const { sp } = useTheme();
  const ink = useInks();
  const ring = (color: string) => <Circle cx={12} cy={12} r={8} fill="none" stroke={color} strokeWidth={2} />;
  const line = (x1: number, y1: number, x2: number, y2: number, dash?: string) => <Line x1={x1} y1={y1} x2={x2} y2={y2} stroke={ink.line} strokeWidth={2} strokeLinecap="round" strokeDasharray={dash} />;
  const list = [
    { say: "先天數、生日裡的數字", pic: ring(ink.black) },
    { say: "生日數", pic: ring(ink.birthday) },
    { say: "星座數", pic: ring(ink.zodiac) },
    { say: "天賦數", pic: <Polygon points="12,4 21,19 3,19" fill="none" stroke={ink.talent} strokeWidth={2} strokeLinejoin="round" /> },
    { say: "加總命數", pic: <Rect x={5} y={5} width={14} height={14} rx={1.5} fill="none" stroke={ink.life} strokeWidth={2} /> },
    { say: "主線：天賦、能力", pic: line(2, 16, 22, 8) },
    { say: "副線：人際互動、處事態度", pic: line(2, 16, 22, 8, "3.2 3.2") },
    { say: "橫線：你如何與世界互動？", pic: line(2, 12, 22, 12) },
    { say: "直線：你如何運用自己的能力？", pic: line(12, 2, 12, 22) },
    { say: "斜線：你如何追求人生目標？", pic: line(3, 21, 21, 3) },
  ];
  return (
    <View style={{ gap: sp(6) }}>
      {list.map((x) => (
        <View key={x.say} style={{ flexDirection: "row", alignItems: "center", gap: sp(10) }}>
          <Svg viewBox="0 0 24 24" width={20} height={20}>
            {x.pic}
          </Svg>
          <Text variant="callout" style={{ flex: 1 }}>
            {x.say}
          </Text>
        </View>
      ))}
    </View>
  );
}
