/** 一個月：幾個中心上傳了；還沒的排前面，按一下就能幫他上傳。 */
import { useState } from "react";
import { View } from "react-native";
import { useTheme } from "@kit/theme";
import { Button, Card, CardGrid, EmptyState, fromPic, Img, Lightbox, ListRow, ProgressBar, Section, Text } from "@kit/ui";
import { agoText } from "@shared/time.ts";
import { monthText, type ScheduleBoard } from "@shared/walk/center.ts";
import type { Row } from "./index.tsx";
import { shift } from "./shift.ts";
import { Turn } from "./turn.tsx";

export function Month({ data, ym, now, onMonth, onEdit }: { data: ScheduleBoard; ym: string; now: string; onMonth: (ym: string) => void; onEdit: (at: Row, ym: string) => void }) {
  const { sp } = useTheme();
  const [look, setLook] = useState<number | null>(null);
  const live = data.centers.filter((x) => !x.gone);
  const yes = live.filter((x) => x.months[ym]);
  const no = live.filter((x) => !x.months[ym]);
  /** 這一年裡最近一次上傳的是哪個月。 */
  const last = (x: Row) => Object.keys(x.months).filter((m) => m < ym).sort().at(-1);
  return (
    <>
      <Turn title={monthText(ym)} sub={ym === now ? "本月" : ym === shift(now, 1) ? "下個月" : undefined} back={{ say: "前一個月", go: () => onMonth(shift(ym, -1)) }} next={{ say: "後一個月", go: () => onMonth(shift(ym, 1)), off: ym >= shift(now, 2) }} />
      <Card gap={8}>
        <Text>
          <Text variant="title">{`${yes.length}／${live.length}`}</Text>
          {` 個中心已經上傳${live.length ? `（${Math.round((yes.length / live.length) * 100)}%）` : ""}`}
        </Text>
        <ProgressBar value={live.length ? yes.length / live.length : 0} label={`${yes.length}／${live.length} 個中心已經上傳`} />
      </Card>
      <Section title="還沒上傳" count={no.length}>
        {no.length ? (
          <View>
            {no.map((x) => (
              <ListRow
                key={x.id}
                line
                icon="ph-calendar-blank"
                title={x.name}
                subtitle={last(x) ? `最近一次是 ${monthText(last(x)!)}` : "這一年都沒有上傳過"}
                right={
                  <Text variant="callout" bold tone="accent">
                    幫他上傳
                  </Text>
                }
                onPress={() => onEdit(x, ym)}
              />
            ))}
          </View>
        ) : (
          <EmptyState compact icon="checkmark-circle-outline" title={`${Number(ym.slice(5))} 月的課表都上傳好了`} />
        )}
      </Section>
      {yes.length ? (
        <Section title="已經上傳" count={yes.length}>
          <CardGrid cols={3} gap={10} max={6}>
            {yes.map((x, i) => {
              const m = x.months[ym]!;
              return (
                <Card key={x.id} bare gap={0} label={`看${x.name}的課表`} onPress={() => setLook(i)}>
                  <Img {...fromPic(m.pic)} w={200} ratio={0.9} />
                  <View style={{ padding: sp(8), gap: 2 }}>
                    <Text variant="callout" bold lines={2}>
                      {x.name}
                    </Text>
                    <Text variant="caption" tone="muted" lines={2}>
                      {[agoText(m.at), m.by].filter(Boolean).join("・")}
                    </Text>
                  </View>
                </Card>
              );
            })}
          </CardGrid>
        </Section>
      ) : null}
      {look !== null ? (
        <Lightbox
          items={yes.map((x) => ({ url: x.months[ym]!.pic.src, caption: `${x.name}・${monthText(ym)}` }))}
          start={look}
          onClose={() => setLook(null)}
          foot={(_, i) => <Button size="small" variant="secondary" label="換一張" onPress={() => (setLook(null), onEdit(yes[i]!, ym))} />}
        />
      ) : null}
    </>
  );
}
