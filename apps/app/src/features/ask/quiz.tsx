/** 小測驗：一次一題，按了馬上知道對不對、為什麼，還可以從那一句開始聽。分數不會存、別人也看不到。 */
import { useState } from "react";
import { View } from "react-native";
import { feel } from "@kit/feel";
import { useTheme } from "@kit/theme";
import { Button, Card, EmptyState, Icon, Press, ProgressBar, Text } from "@kit/ui";
import type { LessonCards } from "@shared/asks.ts";
import { clock as clockText } from "@shared/time.ts";
import { type CardsOf, Made, playAt } from "./cards.tsx";

const SAY = ["再看一次重點，很快就會了", "不錯，再看一次重點會更清楚", "很好，差一題就全對了", "全部答對，太棒了！"];
export function Quiz({ at, d, menu, onPoints }: { at: CardsOf; d: LessonCards; menu: React.ReactNode; onPoints: () => void }) {
  const { c, sp, sz } = useTheme();
  const [i, setI] = useState(0);
  const [picks, setPicks] = useState<number[]>([]);
  const all = d.quiz;
  if (!all.length) return <EmptyState compact icon="ph-exam" title="這一筆沒有小測驗" body="看重點就可以了。" action={<Button variant="secondary" label="看重點" onPress={onPoints} />} />;
  const right = picks.filter((p, n) => p === all[n]?.right).length;
  const x = all[i];
  if (!x)
    return (
      <Card>
        <EmptyState
          compact
          icon={right === all.length ? "ph-trophy-fill" : "ph-exam"}
          title={`${all.length} 題答對 ${right} 題`}
          body={right === all.length ? SAY[3]! : SAY[Math.min(2, right)]!}
          action={
            <View style={{ flexDirection: "row", gap: sp(10), justifyContent: "center" }}>
              <Button
                variant="secondary"
                label="再做一次"
                onPress={() => {
                  setI(0);
                  setPicks([]);
                }}
              />
              <Button label="看重點" onPress={onPoints} />
            </View>
          }
        />
      </Card>
    );
  const pick = picks[i];
  const done = pick !== undefined;
  const choose = (n: number) => {
    if (done) return;
    feel(n === x.right ? "done" : "error");
    setPicks([...picks.slice(0, i), n]);
  };
  return (
    <Card gap={12}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: sp(10) }}>
        <Text variant="callout" bold tone="muted">
          第 {i + 1} 題，共 {all.length} 題
        </Text>
        <View style={{ flex: 1 }}>
          <ProgressBar value={(i + (done ? 1 : 0)) / all.length} label="做到第幾題" />
        </View>
        {menu}
      </View>
      <Text variant="headline">{x.q}</Text>
      <View role="radiogroup" style={{ gap: sp(8) }}>
        {x.options.map((o, n) => {
          const good = done && n === x.right;
          const bad = done && n === pick && n !== x.right;
          return (
            <Press
              key={o}
              role="radio"
              aria-checked={pick === n}
              label={`${o}${good ? "，正確答案" : bad ? "，不對" : ""}`}
              squeeze="row"
              disabled={done}
              onPress={() => choose(n)}
              style={{ minHeight: sz(52), flexDirection: "row", alignItems: "center", gap: sp(10), paddingHorizontal: sp(14), paddingVertical: sp(10), borderRadius: 14, borderWidth: 2, borderColor: good ? c.success : bad ? c.danger : c.border, backgroundColor: good ? c.successSoft : bad ? c.dangerSoft : c.surface, opacity: done && !good && !bad ? 0.55 : 1 }}
            >
              <Text bold={good || bad} style={{ flex: 1 }}>
                {o}
              </Text>
              {good || bad ? <Icon name={good ? "ph-check-circle-fill" : "ph-x-circle-fill"} size={24} color={good ? c.success : c.danger} /> : null}
            </Press>
          );
        })}
      </View>
      {done ? (
        <View aria-live="polite" style={{ gap: sp(10) }}>
          <Text>
            <Text bold tone={pick === x.right ? "success" : "danger"}>
              {pick === x.right ? "答對了！" : "差一點。"}
            </Text>
            {x.why}
          </Text>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: sp(10) }}>
            {x.sec === null ? null : <Button variant="secondary" icon="play" label={`聽這一段 ${clockText(Math.max(0, x.sec - d.start))}`} onPress={() => playAt(at, x.sec!, "跳到這一段")} />}
            <Button label={i + 1 < all.length ? "下一題" : "看結果"} onPress={() => setI(i + 1)} />
          </View>
        </View>
      ) : null}
      <Made d={d} />
    </Card>
  );
}
