import { useState } from "react";
import { Pressable, Text, View } from "react-native";
import { useTheme } from "@/theme/theme";
import { AskChip, useAskChip } from "./ask-chip";

/** 標籤名稱超過 max 個字，第 max+1 個字起改成「…」（杜杜龍 2026-12-21：四個中文字）。 */
export const shortTag = (name: string, max = 4) => {
  const chars = [...name];
  return chars.length > max ? `${chars.slice(0, max).join("")}…` : name;
};

/**
 * 一排很小的標籤名稱（杜杜龍 2026-12-21：教材列檔名下方顯示附件檔案貼的標籤）。
 * 點標籤＝旁邊冒出綠色「去看看」小膠囊（和點人名冒出「認識他」同一個 AskChip），再點膠囊才前往；約 3 秒沒點自動收起。
 * 用法：`<TagLine tags={[{ id, name }]} onGo={(id) => 前往(id)} />`。
 */
export function TagLine({ tags, onGo, max = 4, label = "去看看" }: { tags: { id: string; name: string }[]; onGo: (id: string) => void; max?: number; label?: string }) {
  const { c } = useTheme();
  const ask = useAskChip();
  const [sel, setSel] = useState<string | null>(null);
  if (!tags.length) return null;
  return (
    <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", columnGap: 6, rowGap: 2, marginTop: 2 }}>
      {tags.map((t) => (
        <View key={t.id} style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`標籤 ${t.name}`}
            hitSlop={{ top: 8, bottom: 8, left: 4, right: 4 }}
            onPress={() => {
              if (sel === t.id && ask.open) ask.close();
              else {
                setSel(t.id);
                if (!ask.open) ask.toggle();
              }
            }}
          >
            <Text numberOfLines={1} style={{ fontSize: 10, lineHeight: 14, color: c.textMuted, fontWeight: "600" }}>#{shortTag(t.name, max)}</Text>
          </Pressable>
          {ask.open && sel === t.id ? <AskChip icon="pricetag-outline" label={label} a11y={`${label}：${t.name}`} onPress={() => { ask.close(); onGo(t.id); }} /> : null}
        </View>
      ))}
    </View>
  );
}
