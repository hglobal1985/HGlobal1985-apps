/** 我的報名：快要開始的在最上面，其他照報名時間排。 */
import { useState } from "react";
import { View } from "react-native";
import { CourseLine } from "@kit/content";
import { api, errorText, refresh } from "@kit/data";
import { useTheme } from "@kit/theme";
import { Button, Card, CardGrid, EmptyState, flashText, ListRow, Pill, Section, Text, today, undoBar, type UndoInfo } from "@kit/ui";
import { whenText } from "@shared/time.ts";
import { type MyOrder, ORDER_LABEL } from "@shared/walk/order.ts";
import { TONE, TOUCHED } from "./say.ts";

const WHAT = { ok: "開通", back: "退回", out: "移除", pending: "" } as const;
const live = (o: MyOrder): boolean => o.state === "ok" || o.state === "pending";
export function Mine({ items }: { items: MyOrder[] }) {
  const day = today();
  const isSoon = (o: MyOrder) => live(o) && !!o.card?.starts && (o.card.ends ?? o.card.starts) >= day;
  const soon = items.filter(isSoon).sort((a, b) => a.card!.starts!.localeCompare(b.card!.starts!));
  const rest = items.filter((o) => !isSoon(o));
  if (!items.length) return <EmptyState icon="ticket-outline" title="還沒有報名過課程" body="有日期的課、要審核的課，報名以後都會在這裡。" action={<Button variant="secondary" label="去找課" icon="search" href="/find" />} />;
  return (
    <>
      {soon.length ? (
        <Section title="快要開始" icon="calendar" count={soon.length}>
          <Orders items={soon} />
        </Section>
      ) : null}
      {rest.length ? (
        <Section title={soon.length ? "其他報名" : "報名過的課"} icon="ticket" count={rest.length}>
          <Orders items={rest} />
        </Section>
      ) : null}
    </>
  );
}
const Orders = ({ items }: { items: MyOrder[] }) => (
  <CardGrid min={330} max={3}>
    {items.map((o) => (
      <Row key={o.id} o={o} />
    ))}
  </CardGrid>
);
/** 點一下＝到課程頁；什麼時候送出、誰審、退回的原因、取消，都直接在這一列（沒有明細頁，杜杜龍 2026-12-14 永久）。 */
function Row({ o }: { o: MyOrder }) {
  const { sp } = useTheme();
  const [busy, setBusy] = useState(false);
  const done = o.doneAt && o.state !== "pending" ? `${whenText(o.doneAt)}${WHAT[o.state]}` : "";
  return (
    <Card gap={4}>
      {o.card ? <CourseLine card={o.card} /> : <ListRow title={o.title} subtitle="這門課已經下架" icon="ticket-outline" />}
      <View style={{ flexDirection: "row", alignItems: "center", gap: sp(8), minHeight: 40 }}>
        <Pill label={ORDER_LABEL[o.state]} tone={TONE[o.state]} />
        <View style={{ flex: 1, minWidth: 0 }}>
          {o.state === "pending" ? <Text variant="callout">由{o.desk.join("、") || "總部"}審核</Text> : null}
          {o.why ? (
            <Text variant="callout" tone="danger">
              原因：{o.why}
            </Text>
          ) : null}
          <Text variant="caption" tone="muted">
            {done || `${whenText(o.at)}送出`}
          </Text>
        </View>
        {o.cancel ? <Button variant="ghost" size="small" label="取消報名" loading={busy} onPress={() => void cancelOrder(o.id, setBusy)} /> : null}
      </View>
    </Card>
  );
}
/** 取消不用再問一次：按了就取消，五秒內可以復原。 */
export async function cancelOrder(id: string, busy: (v: boolean) => void): Promise<boolean> {
  busy(true);
  try {
    const { undo } = await api<{ undo: UndoInfo }>("POST", `/orders/${id}/cancel`);
    await refresh(...TOUCHED);
    undoBar(undo, () => refresh(...TOUCHED));
    return true;
  } catch (e) {
    flashText(errorText(e), "bad");
    return false;
  } finally {
    busy(false);
  }
}
