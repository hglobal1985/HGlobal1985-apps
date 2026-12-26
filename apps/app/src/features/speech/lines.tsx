/** 逐字稿的字：一段一段，點一句就從那一句開始播；正在講的那一句淡綠底、粗體。只有換句才重畫，而且只重畫那一段。 */
import { memo, useEffect, useMemo, useState } from "react";
import { View } from "react-native";
import { useTheme } from "@kit/theme";
import { Icon, List, Press, Text } from "@kit/ui";
import { type SpeechLine, speechFind, speechMark, speechNow, speechParagraphs, speechText } from "@shared/speech.ts";
import { clock } from "@/features/play/player/store";
import { jumpTo } from "./jump";
import { stamp } from "./part.ts";
import { textSize } from "./size.ts";

type Say = (sec: number) => void;
export type LinesProps = {
  lines: readonly SpeechLine[];
  start: number;
  /** 現在播的就是這一份。 */
  live: boolean;
  /** 畫面跟著講到的地方捲動。 */
  follow: boolean;
  onSay: Say;
  /** 正在改字：點一段打開來改。 */
  onFix: ((p: SpeechLine[]) => void) | null;
};
const BOX = "speech-lines";
export function SpeechLines({ lines, start, live, follow, onSay, onFix }: LinesProps) {
  const paras = useMemo(() => speechParagraphs(lines), [lines]);
  return (
    <View id={BOX}>
      {live && follow ? <Follow paras={paras} /> : null}
      <List
        items={paras}
        keyOf={(p) => p[0]![0]}
        rowHeight={150}
        gap={onFix ? 10 : 18}
        render={(p, i) => (onFix ? <Fixing p={p} start={start} onPress={() => onFix(p)} /> : <Para p={p} n={i} start={start} live={live} onSay={onSay} />)}
      />
    </View>
  );
}
/** 換段才捲一次：一句一句捲會一直晃。 */
function Follow({ paras }: { paras: readonly SpeechLine[][] }) {
  const now = clock.use((t) => paras.findLastIndex((p) => p[0]![0] <= t.time));
  useEffect(() => {
    if (now >= 0) jumpTo(BOX, now);
  }, [now]);
  return null;
}
const Para = memo(function Para({ p, n, start, live, onSay }: { p: SpeechLine[]; n: number; start: number; live: boolean; onSay: Say }) {
  const { c } = useTheme();
  const last = p[p.length - 1]!;
  const now = clock.use((t) => (live && t.time >= p[0]![0] && t.time <= last[1] + 2 ? speechNow(p, t.time) : -1));
  const [hit, setHit] = useState(-1);
  const px = textSize.use();
  const read = { fontSize: px, lineHeight: Math.round(px * 1.4) + 7 };
  useEffect(() => {
    if (hit < 0) return;
    const t = setTimeout(() => setHit(-1), 450);
    return () => clearTimeout(t);
  }, [hit]);
  // 要在按下去的這一刻就送出去，手機才准有聲音；深綠色同時閃一下，讓人知道按到哪一句。
  const say = (i: number) => {
    setHit(i);
    onSay(p[i]![0]);
  };
  return (
    <View id={`${BOX}-${n}`}>
      <Text style={read}>
        <Text bold tone="accent" style={{ ...read, fontSize: 14 }} onPress={() => say(0)}>
          {`${stamp(p[0]![0], start)}　`}
        </Text>
        {p.map((x, i) => (
          <Text
            key={i}
            bold={i === now || i === hit}
            onPress={() => say(i)}
            style={{ ...read, borderRadius: 4, ...(i === hit ? { backgroundColor: c.accent, color: c.textOnAccent } : i === now ? { backgroundColor: c.accentSoft } : null) }}
          >
            {x[2]}
          </Text>
        ))}
      </Text>
    </View>
  );
});
function Fixing({ p, start, onPress }: { p: SpeechLine[]; start: number; onPress: () => void }) {
  const { c, sp } = useTheme();
  return (
    <Press squeeze="row" onPress={onPress} label={`改 ${stamp(p[0]![0], start)} 這一段`} style={{ borderWidth: 1, borderColor: c.border, borderRadius: 14, backgroundColor: c.surface, padding: sp(12), gap: sp(4) }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: sp(6) }}>
        <Text variant="callout" bold tone="accent" style={{ flex: 1 }}>
          {stamp(p[0]![0], start)}
        </Text>
        <Icon name="ph-pencil-simple-bold" size={18} color={c.accentText} />
      </View>
      <Text style={{ fontSize: 17, lineHeight: 29 }}>{speechText(p)}</Text>
    </Press>
  );
}

/** 找一句話的結果：點了從那一句開始播。 */
export function SpeechHits({ lines, start, q, onSay }: { lines: readonly SpeechLine[]; start: number; q: string; onSay: Say }) {
  const { c, sp } = useTheme();
  const hits = useMemo(() => speechFind(lines, q), [lines, q]);
  return (
    <View style={{ gap: sp(4) }}>
      <Text variant="callout" tone="muted">
        {hits.length ? `講過 ${hits.length} 次，點一句從那裡開始播` : `這一份裡沒有講到「${q}」`}
      </Text>
      <List
        items={hits}
        keyOf={(i) => i}
        rowHeight={64}
        render={(i) => {
          const x = lines[i]!;
          const m = speechMark(x[2], q);
          return (
            <Press squeeze="row" onPress={() => onSay(x[0])} label={`${stamp(x[0], start)}，${x[2]}`} style={{ flexDirection: "row", gap: sp(10), paddingVertical: sp(12), borderBottomWidth: 1, borderColor: c.border }}>
              <Text variant="callout" bold tone="accent" style={{ minWidth: 50 }}>
                {stamp(x[0], start)}
              </Text>
              <Text style={{ flex: 1 }}>
                {m ? m[0] : x[2]}
                {m ? <Text bold style={{ backgroundColor: c.accentSoft }}>{m[1]}</Text> : null}
                {m ? m[2] : `${lines[i + 1]?.[2] ?? ""}`}
              </Text>
            </Press>
          );
        }}
      />
    </View>
  );
}
