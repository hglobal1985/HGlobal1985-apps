import { useState } from "react";
import { Pressable, ScrollView, Text } from "react-native";
import { ElderSearch } from "@/features/elder/elder-search";
import { useTheme } from "@/theme/theme";
import { space } from "@/theme/tokens";

/** 可以預先選的搜尋類型（順序杜杜龍指定，2026-12-18）。ready＝已經接上搜尋；其餘先放著，細節杜杜龍之後再補。 */
export const SEARCH_KINDS = [
  { key: "course", label: "寰宇課程", ready: true },
  { key: "amway", label: "安麗官方", ready: false },
  { key: "edm", label: "EDM", ready: false },
  { key: "channel", label: "網友頻道", ready: false },
  { key: "file", label: "檔案", ready: false },
] as const;
export type SearchKind = (typeof SEARCH_KINDS)[number]["key"];

/** 這次開著 App 期間記住上次選的類型。 */
let lastKind: SearchKind = "course";

/**
 * 底部選單「搜尋」（杜杜龍 2026-12-18）：畫面和至尊模式首頁一樣（大搜尋框＋超大語音按鈕），搜尋框下面一列膠囊先選搜尋類型。
 * 目前只有「寰宇課程」接上全站搜尋引擎；其他類型先可以選，會說明還在準備中（功能細節杜杜龍之後陸續補）。
 */
export function SearchTab() {
  const { c } = useTheme();
  const [kind, setKind] = useState<SearchKind>(lastKind);
  const cur = SEARCH_KINDS.find((k) => k.key === kind)!;
  const chips = (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: space.sm }} keyboardShouldPersistTaps="handled">
      {SEARCH_KINDS.map((k) => {
        const on = k.key === kind;
        return (
          <Pressable key={k.key} accessibilityRole="tab" accessibilityState={{ selected: on }} accessibilityLabel={`搜尋${k.label}`} onPress={() => ((lastKind = k.key), setKind(k.key))} style={{ paddingHorizontal: 18, minHeight: 44, borderRadius: 22, justifyContent: "center", borderWidth: 2, borderColor: c.accent, backgroundColor: on ? c.accent : c.surface }}>
            <Text style={{ fontSize: 17, fontWeight: "700", color: on ? c.textOnAccent : c.accentText }}>{k.label}</Text>
          </Pressable>
        );
      })}
    </ScrollView>
  );
  return <ElderSearch mode="search" top={chips} off={cur.ready ? null : `「${cur.label}」的搜尋還在準備中，目前請先選「寰宇課程」`} />;
}
