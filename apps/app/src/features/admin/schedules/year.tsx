/** 歷年紀錄：每個中心一張卡，十二個月一格一格，有上傳的是綠色。停用的中心以前上傳過的也留著。 */
import { useState } from "react";
import { View } from "react-native";
import { useTheme } from "@kit/theme";
import { Card, CardGrid, EmptyState, Lightbox, Pill, Press, Text } from "@kit/ui";
import { monthText, type ScheduleBoard } from "@shared/walk/center.ts";
import type { Row } from "./index.tsx";
import { shift } from "./shift.ts";
import { Turn } from "./turn.tsx";

export function Year({ data, end, now, onEnd, onEdit }: { data: ScheduleBoard; end: string; now: string; onEnd: (ym: string) => void; onEdit: (at: Row, ym: string) => void }) {
  const [look, setLook] = useState<{ at: Row; ym: string } | null>(null);
  const months = Array.from({ length: 12 }, (_, i) => shift(end, i - 11));
  const list = data.centers.filter((x) => !x.gone || Object.keys(x.months).length);
  const had = look ? months.filter((m) => look.at.months[m]) : [];
  return (
    <>
      <Turn
        title={`${monthText(months[0]!)}～${end.slice(0, 4) === months[0]!.slice(0, 4) ? `${Number(end.slice(5))} 月` : monthText(end)}`}
        sub="綠色＝有課表，按一下看；灰色＝沒有，按一下補上"
        back={{ say: "前一年", go: () => onEnd(shift(end, -12)) }}
        next={{ say: "後一年", go: () => onEnd(shift(end, 12)), off: end >= shift(now, 1) }}
      />
      {list.length ? null : <EmptyState title="還沒有中心" />}
      <CardGrid min={330} gap={12}>
        {list.map((x) => (
          <Card key={x.id} gap={8}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
              <Text bold style={{ flex: 1 }}>
                {x.name}
              </Text>
              {x.gone ? <Pill label="已停用" tone="muted" /> : null}
              <Text variant="callout" tone="muted">
                {months.filter((m) => x.months[m]).length} 個月
              </Text>
            </View>
            <View style={{ flexDirection: "row", flexWrap: "wrap", marginHorizontal: -2 }}>
              {months.map((m) => (
                <Cell key={m} ym={m} on={!!x.months[m]} off={x.gone} now={m === now} say={`${x.name}，${monthText(m)}`} onPress={() => (x.months[m] ? setLook({ at: x, ym: m }) : onEdit(x, m))} />
              ))}
            </View>
          </Card>
        ))}
      </CardGrid>
      {look ? (
        <Lightbox items={had.map((m) => ({ url: look.at.months[m]!.pic.src, caption: `${look.at.name}・${monthText(m)}${look.at.months[m]!.by ? `・${look.at.months[m]!.by}上傳` : ""}` }))} start={had.indexOf(look.ym)} onClose={() => setLook(null)} />
      ) : null}
    </>
  );
}
function Cell({ ym, on, off, now, say, onPress }: { ym: string; on: boolean; off: boolean; now: boolean; say: string; onPress: () => void }) {
  const { c, sz } = useTheme();
  return (
    <View style={{ width: "16.66%", padding: 2 }}>
      <Press
        label={`${say}，${on ? "有課表" : "沒有課表"}`}
        disabled={!on && off}
        onPress={onPress}
        style={{ minHeight: sz(44), borderRadius: 10, alignItems: "center", justifyContent: "center", backgroundColor: on ? c.accent : c.surfaceMuted, borderWidth: now ? 2 : 0, borderColor: c.gold }}
      >
        <Text variant="callout" bold={on} style={{ color: on ? c.textOnAccent : c.textMuted }}>
          {Number(ym.slice(5))}月
        </Text>
      </Press>
    </View>
  );
}
