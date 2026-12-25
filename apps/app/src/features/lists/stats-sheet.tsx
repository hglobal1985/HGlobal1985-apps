/** 一份清單的成效：被點開幾次、從哪裡來、哪個內容最受歡迎。 */
import { useState } from "react";
import { View } from "react-native";
import { useApi } from "@kit/data";
import { useTheme } from "@kit/theme";
import { BottomSheet, ErrorView, SkeletonRows, Text } from "@kit/ui";
import { count } from "@shared/text.ts";
import type { ListStats } from "@shared/walk/list.ts";
import { DayBars } from "@/features/admin/parts/day-bars.tsx";
import { Meters } from "@/features/admin/parts/meters.tsx";

export function StatsSheet({ id, title, onClose }: { id: string; title: string; onClose: () => void }) {
  const { sp } = useTheme();
  const { data: d, fail, reload } = useApi<ListStats>(`/lists/${id}/stats`, { fresh: 10 });
  const [pick, setPick] = useState<string | null>(null);
  const day = d?.days.find((x) => x.day === pick);
  const all = d?.sources.reduce((n, s) => n + s.n, 0) ?? 0;
  return (
    <BottomSheet title="成效" subtitle={title} tall onClose={onClose}>
      {!d ? (
        fail ? (
          <ErrorView fail={fail} onRetry={reload} compact />
        ) : (
          <SkeletonRows count={4} picture={false} />
        )
      ) : (
        <View style={{ gap: sp(20) }}>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: sp(10) }}>
            {(
              [
                ["點閱", d.clicks],
                ["不同的人", d.people],
                ["你分享了", d.shares],
                ["被複製", d.copies],
              ] as const
            ).map(([k, n]) => (
              <Num key={k} label={k} n={n} />
            ))}
          </View>
          <Block title="近 14 天" note={day ? `${Number(day.day.slice(5, 7))}/${Number(day.day.slice(8))}　${day.n} 次` : "點一根看那一天"}>
            <DayBars label="近 14 天每天被點開幾次" days={d.days.map((x) => ({ day: x.day, v: x.n, say: `${x.day} ${x.n} 次` }))} pick={pick ?? ""} onPick={setPick} />
          </Block>
          {all ? (
            <Block title="從哪裡來">
              <Meters max={all} list={d.sources.map((s) => ({ key: s.label, label: s.label, v: s.n, say: `${Math.round((s.n / all) * 100)}%` }))} />
            </Block>
          ) : null}
          {d.top.length ? (
            <Block title="最受歡迎">
              <Meters list={d.top.map((t) => ({ key: t.id, label: t.title, v: t.n, say: `${count(t.n)} 次` }))} />
            </Block>
          ) : null}
          {d.cold.length ? (
            <Block title="還沒有人點過">
              <Text tone="muted">{d.cold.join("、")}</Text>
            </Block>
          ) : null}
          <Text variant="caption" tone="muted">
            你自己看的不算在裡面。
          </Text>
        </View>
      )}
    </BottomSheet>
  );
}
function Num({ label, n }: { label: string; n: number }) {
  const { c, sp } = useTheme();
  return (
    <View style={{ flexGrow: 1, flexBasis: 74, backgroundColor: c.surfaceMuted, borderRadius: 14, padding: sp(12), alignItems: "center" }}>
      <Text variant="title">{count(n)}</Text>
      <Text variant="caption" tone="muted">
        {label}
      </Text>
    </View>
  );
}
function Block({ title, note, children }: { title: string; note?: string; children: React.ReactNode }) {
  const { sp } = useTheme();
  return (
    <View style={{ gap: sp(10) }}>
      <View style={{ flexDirection: "row", alignItems: "baseline", gap: sp(8) }}>
        <Text variant="headline">{title}</Text>
        {note ? (
          <Text variant="caption" tone="muted">
            {note}
          </Text>
        ) : null}
      </View>
      {children}
    </View>
  );
}
