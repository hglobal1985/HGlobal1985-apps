import { View } from "react-native";
import type { CourseSummary, ListType } from "@/api/client";
import { AppText, SegmentTabs } from "@/ui";
import { space } from "@/theme/tokens";

/**
 * 【課程清單類型模組】（杜杜龍 2026-12-07，全站唯一一份；教材卡基本資料、教材編輯面板、自動分類規則頁共用）
 * - 三種：短片類（底下影片一律算短片，不看片長）、混合類（預設，每個教材各自判斷）、主題類（底下教材一律算主題）。
 * - 只在教材卡「基本資料」設定（杜杜龍 2026-12-07 移除系列卡的設定）。
 * - 被強制的勾勾（教材面板的「短片」「主題」）變灰色不能取消，旁邊用紅色小字說明怎麼取消。
 */
export const LIST_TYPE_OPTIONS: { key: ListType; label: string }[] = [
  { key: "shorts", label: "短片類" },
  { key: "mixed", label: "混合類" },
  { key: "theme", label: "主題類" },
];
export const LIST_TYPE_LABEL: Record<ListType, string> = { shorts: "短片類", mixed: "混合類", theme: "主題類" };

type HasType = Pick<CourseSummary, "listType">;
const typeOf = (v: unknown): ListType => (v === "shorts" || v === "theme" ? v : "mixed");

/** 這張教材卡的類型。 */
export const effListType = (c: HasType): ListType => typeOf(c.listType);

/** 教材面板裡被強制的勾勾旁邊的紅色說明（what＝「短片」或「主題」）。 */
export function forcedHint(c: HasType, what: "短片" | "主題"): string {
  return `這張教材卡設為${LIST_TYPE_LABEL[effListType(c)]}，底下教材一律是${what}。要取消請到教材卡設定 > 基本資料，把「課程清單類型」改回混合類。`;
}

export function RedHint({ text }: { text: string }) {
  return (
    <AppText variant="caption" tone="danger">
      {text}
    </AppText>
  );
}

/** 「課程清單類型」三選一（教材卡基本資料）。 */
export function ListTypePicker({ value, onChange }: { value: ListType; onChange: (v: ListType) => void }) {
  return (
    <View style={{ gap: space.xs }}>
      <AppText variant="callout" style={{ fontWeight: "700" }}>
        課程清單類型
      </AppText>
      <SegmentTabs options={LIST_TYPE_OPTIONS} value={value} onChange={onChange} />
      <AppText variant="caption" tone="muted">
        短片類：底下影片一律算「短片」（不看片長）；主題類：底下教材一律算「主題」；混合類：每個教材各自判斷（預設）。
      </AppText>
    </View>
  );
}
