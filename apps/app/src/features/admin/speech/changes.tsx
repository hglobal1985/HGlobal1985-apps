/** 和剛聽寫出來的比，哪幾句改過：Claude 校的、人改的。 */
import { View } from "react-native";
import { useTheme } from "@kit/theme";
import { EmptyState, List, Pill, Text } from "@kit/ui";
import { type SpeechDetail, speechDiff } from "@shared/speech.ts";
import { clock } from "@shared/time.ts";

export default function Changes({ d }: { d: SpeechDetail }) {
  const { c, sp } = useTheme();
  return (
    <List
      items={d.changes}
      keyOf={(_, i) => i}
      rowHeight={96}
      gap={4}
      empty={<EmptyState compact icon="checkmark-done" title="一個字都沒有改" body="AI 聽寫出來的樣子就是現在的樣子。" />}
      render={(x) => {
        const [head, was, now, tail] = speechDiff(x.before, x.after);
        return (
          <View style={{ gap: sp(3), paddingVertical: sp(9), borderBottomWidth: 1, borderColor: c.border }}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: sp(8) }}>
              <Text variant="callout" bold tone="accent">
                {clock(x.sec)}
              </Text>
              <Pill label={x.by === "ai" ? "Claude 校的" : "人改的"} tone={x.by === "ai" ? "muted" : "accent"} />
            </View>
            <Text>
              {head}
              {was ? <Text style={{ backgroundColor: c.dangerSoft, textDecorationLine: "line-through" }}>{was}</Text> : null}
              {now ? (
                <Text bold style={{ backgroundColor: c.successSoft }}>
                  {now}
                </Text>
              ) : null}
              {tail}
            </Text>
          </View>
        );
      }}
    />
  );
}
