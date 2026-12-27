/** 今天的免費額度用了多少、Claude 的 100 美元還剩多少。 */
import { useState } from "react";
import { View } from "react-native";
import { go } from "@kit/layers";
import { useTheme } from "@kit/theme";
import { Button, Card, Chips, lazyPart, ListRow, ProgressBar, Section, SwitchRow, Text } from "@kit/ui";
import { extraUsd, moneyText } from "@shared/ai-models.ts";
import type { AiView } from "@shared/ai.ts";
import type { Part } from "./part.ts";

const CapSheet = lazyPart(() => import("./cap-sheet"));
const num = (n: number): string => n.toLocaleString("en-US");
export function DayUse({ v }: { v: AiView }) {
  const { c, sp } = useTheme();
  const [open, setOpen] = useState(false);
  const { cap, used, free, full, readable } = v.daily;
  const share = cap ? used / cap : 1;
  return (
    <Section title="今天的免費額度" look="plain">
      <Card gap={10}>
        {readable ? (
          <>
            <View style={{ flexDirection: "row", alignItems: "baseline", gap: sp(8) }}>
              <Text variant="display">{Math.min(999, Math.round(share * 100))}%</Text>
              <Text variant="callout" tone="muted" style={{ flex: 1 }}>
                {`用了 ${num(used)} 點，到 ${num(cap)} 點就停`}
              </Text>
            </View>
            <ProgressBar value={share} height={12} label={`今天用掉 ${Math.round(share * 100)}%`} color={full ? c.danger : share >= 0.8 ? c.warning : c.success} />
            <Text variant="callout" tone={full ? "danger" : "muted"}>
              {full ? "今天用完了，明天早上八點自動繼續，排隊中的工作不會不見。" : "每天早上八點重新算。會員問 AI、轉逐字稿、看海報都從這裡扣。"}
            </Text>
          </>
        ) : (
          <Text tone="danger" bold>
            讀不到今天用了多少，所以 AI 先全部停下來，等一下會自己再試。
          </Text>
        )}
        <View style={{ height: 1, backgroundColor: c.border }} />
        <Text variant="callout">
          {`Cloudflare 每天免費 ${num(free)} 點，`}
          {cap <= free ? <Text variant="callout" bold tone="success">{"上限在免費以內，不會多花錢"}</Text> : v.month.off ? <Text variant="callout" bold tone="success">{"用完就停，不會多花錢"}</Text> : <Text variant="callout" bold>{`超過的要付錢：一天最多 ${moneyText(extraUsd(cap))}，一個月最多 ${moneyText(v.month.capUsd)}`}</Text>}
          {v.month.usd > 0 ? `。這個月已經多花 ${moneyText(v.month.usd)}` : ""}
        </Text>
        <Button fullWidth variant="secondary" icon="options-outline" label="改每天的上限" onPress={() => setOpen(true)} />
      </Card>
      <ListRow icon="ph-gauge" title="每個人一天可以用幾次" subtitle="照獎銜設定，也可以單獨給某一位" onPress={() => go("/admin/ai-uses")} />
      {open ? <CapSheet v={v} onClose={() => setOpen(false)} /> : null}
    </Section>
  );
}
const EFFORT = [{ key: "low", label: "低（快又省）" }, { key: "medium", label: "中" }, { key: "high", label: "高" }, { key: "xhigh", label: "超高" }] as const;
export function ClaudeUse({ v, change, busy }: Part) {
  const { c, sp } = useTheme();
  const { total, month, free } = v.claude;
  const left = Math.max(0, free - total);
  return (
    <Section title="Claude 的額度" look="plain">
      <Card gap={10}>
        <View style={{ flexDirection: "row", alignItems: "baseline", gap: sp(8) }}>
          <Text variant="title">還剩 US${left.toFixed(2)}</Text>
          <Text variant="callout" tone="muted" style={{ flex: 1 }}>
            {`一共 ${free} 美元，用了 ${total.toFixed(2)}`}
          </Text>
        </View>
        <ProgressBar value={total / free} height={12} label={`Claude 額度用掉 ${Math.round((total / free) * 100)}%`} color={left < free * 0.2 ? c.danger : c.success} />
        <Text variant="callout" tone="muted">
          {`這個月用了 ${moneyText(month)}。用完會自動停，不會另外扣錢；要繼續用，得另外去儲值。`}
        </Text>
        <Chips label="Claude 要想多仔細" options={EFFORT} value={v.effort} onChange={(effort) => (effort === v.effort || busy ? undefined : change({ effort }))} />
        <Text variant="caption" tone="muted">
          越高想得越仔細，也越慢、越花額度。抄字、整理欄位用「低」就夠。
        </Text>
        <SwitchRow label="額度恢復時，自動換回 Claude" sub="只有被自動換走的才會；每天試一次" value={v.autoReturn} disabled={busy} onChange={(autoReturn) => change({ autoReturn })} />
      </Card>
    </Section>
  );
}
