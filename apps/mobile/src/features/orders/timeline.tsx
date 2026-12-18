import { StyleSheet, View } from "react-native";
import type { Order } from "@/api/client";
import { dateTime, eventLabel } from "@/features/format";
import { useTheme } from "@/theme/theme";
import { space } from "@/theme/tokens";
import { AppText, Card, Section } from "@/ui";

/** 操作紀錄（誰、何時、做了什麼）。報名留言功能已永久移除（杜杜龍 2026-12-14）：舊的留言照樣列出。私人備註的輸入欄也已移除（杜杜龍 2026-12-18）：舊的備註仍會列在紀錄裡，不能再新增。 */
export function OrderTimeline({ order }: { order: Order }) {
  const { c } = useTheme();
  // 操作紀錄與留言依日期時間排序（舊的在上、新的在下）；2026-12-13 全站取消繳費，不再有繳費回報。
  const items = [...(order.events ?? [])].sort((a, b) => a.createdAt.localeCompare(b.createdAt)).map((e) => ({ kind: "event" as const, e }));
  return (
    <Section title="處理紀錄">
      <Card>
        {items.map((it) =>
          (
            <View key={it.e.id} style={[styles.event, { borderLeftColor: it.e.action === "note" ? c.warning : c.accent }]}>
              <AppText variant="caption" tone="muted">
                {dateTime(it.e.createdAt)}｜{it.e.actorTitle ? `${it.e.actorTitle} ` : ""}
                {it.e.actorName}
                {it.e.mine ? "（我）" : ""}
              </AppText>
              {it.e.action === "message" ? (
                <AppText variant="headline">{it.e.message}</AppText>
              ) : (
                <>
                  <AppText variant="headline">
                    {eventLabel[it.e.action] ?? it.e.action}
                    {it.e.reason ? `：${it.e.reason}` : ""}
                  </AppText>
                  {it.e.message ? <AppText>{it.e.message}</AppText> : null}
                </>
              )}
              {it.e.note ? (
                <AppText variant="callout" tone="warning">
                  私人備註（學員看不到）：{it.e.note}
                </AppText>
              ) : null}
            </View>
          ),
        )}
      </Card>
    </Section>
  );
}

const styles = StyleSheet.create({
  event: { borderLeftWidth: 3, paddingLeft: space.md, gap: 2, marginBottom: space.sm },
});
