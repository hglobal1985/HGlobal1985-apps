/** 影片幾秒開始播：從滑到這一支，到影片真的動了，等了多久。每種手機分開看。 */
import { useState } from "react";
import { View } from "react-native";
import { go } from "@kit/layers";
import { useTheme } from "@kit/theme";
import { Card, CardGrid, Chips, ListRow, Section, Text } from "@kit/ui";
import { PLAT_LABEL, type ReelPlat, type ReelStatsPage, type StartNums } from "@shared/reel-stats.ts";
import { numText } from "@shared/stats.ts";
import { Meters } from "../parts/meters.tsx";

const mean = (s: StartNums): string => (s.n ? `${numText(s.secs / s.n)} 秒` : "還沒有");
export function Start({ p }: { p: ReelStatsPage }) {
  const { c, sp } = useTheme();
  const [plat, setPlat] = useState<ReelPlat | null>(null);
  const s = p.starts.find((x) => x.plat === plat) ?? p.starts[0];
  if (!s) return null;
  const n = s.next;
  const all = Math.max(1, n.n + n.fails);
  const parts: [string, number, boolean][] = [["1 秒內", n.b1, false], ["1～2 秒", n.b2, false], ["2～4 秒", n.b4, false], ["4～8 秒", n.b8, true], ["超過 8 秒", Math.max(0, n.n - n.b1 - n.b2 - n.b4 - n.b8), true], ["等不到就滑走", n.fails, true]];
  return (
    <Section title="影片幾秒開始播" look="plain">
      <Card style={{ gap: sp(12) }}>
        {p.starts.length > 1 ? <Chips options={p.starts.map((x) => ({ key: x.plat, label: PLAT_LABEL[x.plat] }))} value={s.plat} onChange={setPlat} /> : <Text bold>{PLAT_LABEL[s.plat]}</Text>}
        <CardGrid min={96} max={3} gap={12}>
          {[["滑到下一支", mean(s.next)], ["剛打開第一支", mean(s.first)], ["等不到就滑走", `${numText(n.fails + s.first.fails)} 次`]].map(([label, v]) => (
            <View key={label}>
              <Text variant="caption" tone="muted" lines={1}>
                {label}
              </Text>
              <Text variant="headline" lines={1}>
                {v}
              </Text>
            </View>
          ))}
        </CardGrid>
        <Meters max={100} list={parts.map(([label, v, bad]) => ({ key: label, label, v: (v / all) * 100, say: `${Math.round((v / all) * 100)}%`, color: bad ? c.danger : undefined }))} />
        {s.slowest.length ? (
          <View>
            <Text variant="callout" bold>
              最慢的幾支
            </Text>
            {s.slowest.map((x, i) => (
              <ListRow key={x.video.id} dense line={i < s.slowest.length - 1} title={x.video.title} subtitle={`${x.n ? `平均等 ${numText(x.sec)} 秒` : "沒有一次播得出來"}${x.fails ? `，${numText(x.fails)} 次等不到` : ""}`} onPress={() => go(x.video.path)} />
            ))}
          </View>
        ) : null}
      </Card>
    </Section>
  );
}
