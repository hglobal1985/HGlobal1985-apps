import { Stack, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { View } from "react-native";
import { OpenGuide } from "@/features/open-guide";
import { space } from "@/theme/tokens";
import { SegmentTabs } from "@/ui";

/**
 * 看引導頁長什麼樣子（杜杜龍 2026-12-23）：不用真的從 LINE 打開，也能看三種花園、淺色與深色；按「走進校園」只播動畫。
 * 正式的引導頁在 app/_layout.tsx 最外層（lib/open-guide.ts 判斷），不是這一頁。
 */
export default function OpenGuideDemo() {
  const q = useLocalSearchParams<{ garden?: string; look?: string }>();
  const [garden, setGarden] = useState(q.garden ?? "a");
  const [look, setLook] = useState<"light" | "dark">(q.look === "dark" ? "dark" : "light");
  return (
    <View style={{ flex: 1 }}>
      <Stack.Screen options={{ title: "LINE 引導頁" }} />
      <View style={{ padding: space.sm, gap: space.sm, zIndex: 2 }}>
        <SegmentTabs value={garden} onChange={setGarden} options={[{ key: "a", label: "玫瑰花園" }, { key: "b", label: "森林小學堂" }, { key: "c", label: "向日葵田園" }]} />
        <SegmentTabs value={look} onChange={setLook} options={[{ key: "light", label: "淺色" }, { key: "dark", label: "深色" }]} />
      </View>
      {/* 引導頁是整個畫面固定的：這一層有 transform，讓它只填滿下面這一塊。 */}
      <View style={{ flex: 1, overflow: "hidden", transform: [{ translateY: 0 }] }}>
        <OpenGuide key={`${garden}${look}`} garden={garden} look={look} demo />
      </View>
    </View>
  );
}
