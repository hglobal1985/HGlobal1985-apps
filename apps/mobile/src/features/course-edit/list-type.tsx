import { View } from "react-native";
import type { CourseSummary, ListType } from "@/api/client";
import { AppText, SegmentTabs } from "@/ui";
import { space } from "@/theme/tokens";

/**
 * 【課程清單類型模組】（杜杜龍 2026-12-07，全站唯一一份；系列卡設定、教材卡基本資料、教材編輯面板、自動分類規則頁共用）
 * - 三種：短片類（底下影片一律算短片，不看片長）、混合類（預設，每個教材各自判斷）、主題類（底下教材一律算主題）。
 * - 系列卡設定優先：系列不是混合類時，整個系列的教材卡都照系列，教材卡自己的設定變灰色。
 * - 被強制的勾勾（教材面板的「短片」「主題」）變灰色不能取消，旁邊用紅色小字說明怎麼取消。
 */
export const LIST_TYPE_OPTIONS: { key: ListType; label: string }[] = [
  { key: "shorts", label: "短片類" },
  { key: "mixed", label: "混合類" },
  { key: "theme", label: "主題類" },
];
export const LIST_TYPE_LABEL: Record<ListType, string> = { shorts: "短片類", mixed: "混合類", theme: "主題類" };

type HasType = Pick<CourseSummary, "listType" | "seriesListType"> & { series?: string };
const typeOf = (v: unknown): ListType => (v === "shorts" || v === "theme" ? v : "mixed");

/** 這張教材卡實際的類型（系列不是混合類就照系列）。 */
export const effListType = (c: HasType): ListType => (typeOf(c.seriesListType) !== "mixed" ? typeOf(c.seriesListType) : typeOf(c.listType));
/** 類型是誰決定的：series＝系列卡、course＝教材卡自己、null＝混合類。 */
export const listTypeSource = (c: HasType): "series" | "course" | null => (typeOf(c.seriesListType) !== "mixed" ? "series" : typeOf(c.listType) !== "mixed" ? "course" : null);

/** 教材面板裡被強制的勾勾旁邊的紅色說明（what＝「短片」或「主題」）。 */
export function forcedHint(c: HasType, what: "短片" | "主題"): string {
  const t = LIST_TYPE_LABEL[effListType(c)];
  return listTypeSource(c) === "series"
    ? `這個系列（${c.series ?? ""}）設為${t}，底下教材一律是${what}。要取消請到系列卡的設定，把「課程清單類型」改回混合類。`
    : `這張教材卡設為${t}，底下教材一律是${what}。要取消請到教材卡設定 > 基本資料，把「課程清單類型」改回混合類。`;
}

export function RedHint({ text }: { text: string }) {
  return (
    <AppText variant="caption" tone="danger">
      {text}
    </AppText>
  );
}

/** 「課程清單類型」三選一（系列卡與教材卡設定共用）；locked＝被系列鎖住（顯示系列的值、變灰、紅字說明）。 */
export function ListTypePicker({ value, onChange, locked, lockedHint }: { value: ListType; onChange: (v: ListType) => void; locked?: boolean; lockedHint?: string }) {
  return (
    <View style={{ gap: space.xs }}>
      <AppText variant="callout" style={{ fontWeight: "700" }}>
        課程清單類型
      </AppText>
      <View pointerEvents={locked ? "none" : "auto"} style={locked ? { opacity: 0.5 } : undefined} accessibilityState={{ disabled: !!locked }}>
        <SegmentTabs options={LIST_TYPE_OPTIONS} value={value} onChange={onChange} />
      </View>
      <AppText variant="caption" tone="muted">
        短片類：底下影片一律算「短片」（不看片長）；主題類：底下教材一律算「主題」；混合類：每個教材各自判斷（預設）。
      </AppText>
      {locked && lockedHint ? <RedHint text={lockedHint} /> : null}
    </View>
  );
}
