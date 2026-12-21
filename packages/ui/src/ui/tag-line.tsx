import { useState } from "react";
import { Pressable, Text, View } from "react-native";
import { useTheme } from "@/theme/theme";
import { AskChipOver, useAskChip } from "./ask-chip";
import { useEffect } from "react";

/** 標籤改過了（存檔後呼叫），畫面上的小標籤立刻重新讀取（杜杜龍 2026-12-21「存檔後要立即顯示」）。 */
const tagSubs = new Set<() => void>();
export const tagsChanged = () => tagSubs.forEach((f) => f());
export function useTagsChanged(f: () => void) {
  useEffect(() => {
    tagSubs.add(f);
    return () => void tagSubs.delete(f);
  }, [f]);
}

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
        <View key={t.id} style={{ position: "relative", zIndex: sel === t.id ? 3 : 1 }}>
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
          {ask.open && sel === t.id ? <AskChipOver icon="pricetag-outline" label={label} a11y={`${label}：${t.name}`} onPress={() => { ask.close(); onGo(t.id); }} /> : null}
        </View>
      ))}
    </View>
  );
}
