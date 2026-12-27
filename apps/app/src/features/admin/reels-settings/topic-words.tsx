/** 短影音上面照內容分的那八類（營養、美容、高科技、事業…產品示範）各看哪些詞：點 × 拿掉，打字加入；下面馬上寫會挑到幾支。 */
import { useState } from "react";
import { View } from "react-native";
import { useApi } from "@kit/data";
import { useTheme } from "@kit/theme";
import { Button, Field, FormBlock, IconButton, Text } from "@kit/ui";
import { type ReelRules, cleanTopicWords } from "@shared/settings/watch.ts";
import { REEL_TAB_NAMES, REEL_TOPIC_TABS, type ReelTopicTab } from "@shared/stage.ts";

export function TopicWords({ value, set }: { value: ReelRules["topics"]; set: (topics: ReelRules["topics"]) => void }) {
  return (
    <FormBlock title="每一個分類放哪些影片" hint="影片的品牌、分類、關鍵字、名稱，或課程的名稱裡，有下面任何一個詞就會放進來；一支影片可以同時在好幾類。誰看得到，照「三種身分看得到什麼」。">
      {REEL_TOPIC_TABS.map((k) => (
        <One key={k} tab={k} words={value[k]} onChange={(words) => set({ ...value, [k]: words })} />
      ))}
    </FormBlock>
  );
}
function One({ tab, words, onChange }: { tab: ReelTopicTab; words: string[]; onChange: (words: string[]) => void }) {
  const { c, sp, sz } = useTheme();
  const [q, setQ] = useState("");
  const { data } = useApi<{ n: number; eg: string[] }>(`/admin/reel-topics?words=${encodeURIComponent(words.join(","))}`, { fresh: 60 });
  const add = () => {
    onChange(cleanTopicWords([...words, ...q.split(/[\s,，、]+/)]));
    setQ("");
  };
  return (
    <View style={{ gap: sp(8), paddingVertical: sp(6) }}>
      <Text variant="headline">{REEL_TAB_NAMES[tab]}</Text>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: sp(6) }}>
        {words.map((w) => (
          <View key={w} style={{ flexDirection: "row", alignItems: "center", backgroundColor: c.accentSoft, borderRadius: 12, paddingLeft: sp(12), minHeight: sz(42) }}>
            <Text bold tone="accent">
              {w}
            </Text>
            <IconButton icon="close" label={`拿掉 ${w}`} color={c.accentText} onPress={() => onChange(words.filter((x) => x !== w))} />
          </View>
        ))}
      </View>
      <Field value={q} onChange={setQ} placeholder="再加一個詞，例如：維他命" onEnter={q.trim() ? add : undefined} right={q.trim() ? <Button size="small" label="加入" onPress={add} /> : undefined} />
      <Text variant="caption" tone="muted">
        {!words.length ? "一個詞都沒有，這一類就不會有影片" : data ? `現在會挑到 ${data.n} 支${data.eg.length ? `，例如：${data.eg.join("、")}` : ""}` : "計算中…"}
      </Text>
    </View>
  );
}
