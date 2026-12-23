import { useState } from "react";
import { View } from "react-native";
import { OpenGuide } from "@/features/open-guide";
import { canUseSuperPage } from "@/features/perm/access";
import { useSession } from "@/state/session";
import { space } from "@/theme/tokens";
import { AppText, EmptyState, Screen, SegmentTabs } from "@/ui";

const GARDEN_TABS = [
  { key: "a", label: "玫瑰花園" },
  { key: "b", label: "森林小學堂" },
  { key: "c", label: "向日葵田園" },
];
const LOOK_TABS: { key: "light" | "dark"; label: string }[] = [
  { key: "light", label: "淺色" },
  { key: "dark", label: "深色" },
];

/**
 * 設定 › LINE 引導頁（杜杜龍 2026-12-23「保留三種設計在後台設定頁」，只能看）：切換三種花園、淺色與深色；按「走進校園」只播動畫、不會真的打開。
 * 真正的引導頁在 app/_layout.tsx 最外層（lib/open-guide.ts 判斷），使用者每次打開隨機出現一種。
 */
export default function OpenGuideScreen() {
  const { member } = useSession();
  const [garden, setGarden] = useState("a");
  const [look, setLook] = useState<"light" | "dark">("light");
  if (!canUseSuperPage(member, "admin/open-guide")) return <Screen header={false}><EmptyState icon="lock-closed-outline" title="只有超級管理員可以查看" /></Screen>;
  return (
    <View style={{ flex: 1 }}>
      <View style={{ padding: space.sm, gap: space.sm, zIndex: 2 }}>
        <AppText variant="callout" tone="muted">使用者每次打開，隨機出現其中一種；深淺色跟著他的手機。</AppText>
        <SegmentTabs value={garden} onChange={setGarden} options={GARDEN_TABS} />
        <SegmentTabs value={look} onChange={setLook} options={LOOK_TABS} />
      </View>
      {/* 引導頁是整個畫面固定的：這一層有 transform，讓它只填滿下面這一塊。 */}
      <View style={{ flex: 1, overflow: "hidden", transform: [{ translateY: 0 }] }}>
        <OpenGuide key={`${garden}${look}`} garden={garden} look={look} demo />
      </View>
    </View>
  );
}
