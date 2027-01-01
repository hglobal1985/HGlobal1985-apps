/** 「先把聲音拿好」做到哪裡：進度、正在拿哪一支、還要多久、為什麼停。「YouTube 聲音」和「逐字稿」兩頁都用。 */
import type { ReactNode } from "react";
import { View } from "react-native";
import { useTheme } from "@kit/theme";
import { Button, Card, Icon, ProgressBar, Text } from "@kit/ui";
import type { YtPull } from "@shared/speech.ts";
import { missText, nowText, paceText } from "./say.ts";

export function PullCard({ p, children }: { p: YtPull; children?: ReactNode }) {
  const { c, sp } = useTheme();
  const miss = missText(p);
  const pace = paceText(p);
  return (
    <Card gap={10}>
      <View style={{ gap: 2 }}>
        <Text variant="callout" tone="accent" bold>
          拿 YouTube 的聲音
        </Text>
        <Text variant="headline">{`已經有聲音 ${p.have} 支，一共 ${p.all} 支`}</Text>
      </View>
      <ProgressBar value={p.all ? p.have / p.all : 0} label="有聲音的幾成" />
      <View style={{ flexDirection: "row", gap: sp(8), backgroundColor: c.surfaceMuted, borderRadius: 12, padding: sp(10) }}>
        <Icon name={p.now ? "ph-waveform-bold" : p.have + p.bad >= p.all ? "checkmark-circle" : "ph-clock-countdown"} size={20} color={c.accentText} />
        <Text variant="callout" style={{ flex: 1 }}>
          {nowText(p)}
        </Text>
      </View>
      {[pace, miss].filter(Boolean).map((t) => (
        <Text key={t} variant="callout" tone="muted">
          {`${t}。`}
        </Text>
      ))}
      {p.paused ? <Button fullWidth variant="secondary" label="挑幾支短的來拿" href="/admin/speech" /> : null}
      {children}
    </Card>
  );
}
