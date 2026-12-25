/** 一筆報名（/me/orders/:id）：本人看自己的進度、取消；審核的人看學員、通過或退回。 */
import { useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { View } from "react-native";
import { CourseLine } from "@kit/content";
import { useApi } from "@kit/data";
import { go } from "@kit/layers";
import { useTheme } from "@kit/theme";
import { Button, Card, ErrorView, Icon, type IconName, PersonRow, Pill, Screen, Section, SkeletonRows, Text } from "@kit/ui";
import { whenText } from "@shared/time.ts";
import { ORDER_LABEL, type OrderEvent, type OrderPage as Page, viaLabel } from "@shared/walk/order.ts";
import { BackSheet } from "./back-sheet.tsx";
import { cancelOrder } from "./mine.tsx";
import { pass } from "./review.tsx";
import { personOf, TONE } from "./say.ts";

const DOES: Record<OrderEvent["what"], { icon: IconName; text: string }> = {
  send: { icon: "paper-plane-outline", text: "送出報名" },
  pending: { icon: "hourglass-outline", text: "重新等審核" },
  ok: { icon: "checkmark-circle", text: "通過，已經開通" },
  back: { icon: "arrow-undo-outline", text: "退回" },
  out: { icon: "remove-circle-outline", text: "移除上課資格" },
};
export default function OrderPage() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { c, sp } = useTheme();
  const { data: d, fail, loading, reload } = useApi<Page>(`/orders/${id}`, { fresh: 5 });
  const [busy, setBusy] = useState(false);
  const [sheet, setSheet] = useState<"back" | "out" | null>(null);
  if (!d)
    return (
      <Screen title="報名紀錄" up="/me/orders" onRefresh={reload}>
        {loading ? <SkeletonRows count={4} picture /> : <ErrorView fail={fail!} onRetry={reload} />}
      </Screen>
    );
  const o = d.order;
  const judge = d.review && o.state === "pending";
  return (
    <Screen
      title="報名紀錄"
      up="/me/orders"
      onRefresh={reload}
      footer={
        judge ? (
          <View style={{ flexDirection: "row", gap: sp(10) }}>
            <View style={{ flex: 1 }}>
              <Button variant="cancel" fullWidth label="退回" onPress={() => setSheet("back")} />
            </View>
            <View style={{ flex: 1 }}>
              <Button
                fullWidth
                label="通過"
                loading={busy}
                onPress={() => {
                  setBusy(true);
                  void pass([o.id]).finally(() => setBusy(false));
                }}
              />
            </View>
          </View>
        ) : undefined
      }
    >
      {d.who ? (
        <Card>
          <PersonRow person={personOf(d.who)} sub={d.up} right={<Icon name="chevron-forward" size={18} color={c.textMuted} />} />
        </Card>
      ) : null}
      <Card gap={8}>
        {o.card ? (
          <CourseLine card={o.card} />
        ) : (
          <Text variant="headline" lines={3}>
            {o.title}
          </Text>
        )}
        <View style={{ flexDirection: "row", alignItems: "center", gap: sp(8), flexWrap: "wrap" }}>
          <Pill label={ORDER_LABEL[o.state]} tone={TONE[o.state]} />
          <Text variant="callout" tone="muted" style={{ flexShrink: 1 }}>
            {o.state === "pending" ? `由${o.desk.join("、") || "總部"}審核，通過就會通知${d.who ? "他" : "你"}` : viaLabel(o.via, !!o.card?.needsReview)}
          </Text>
        </View>
        {o.why ? (
          <View style={{ backgroundColor: c.dangerSoft, borderRadius: 12, padding: sp(12) }}>
            <Text tone="danger">{o.why}</Text>
          </View>
        ) : null}
        {!d.who && o.state === "ok" && o.card ? <Button fullWidth label={o.card.lessons ? "去看課" : "看課程內容"} icon="play" href={o.card.path} /> : null}
        {!d.who && (o.state === "back" || o.state === "out") && o.card ? <Button fullWidth variant="secondary" label="重新報名" href={`/course/${o.card.id}/join`} /> : null}
      </Card>
      <Section title="經過" icon="time">
        <Card gap={0}>
          {d.events.map((e, i) => (
            <Step key={`${e.at}${e.what}`} e={e} last={i === d.events.length - 1} />
          ))}
        </Card>
      </Section>
      <Text variant="caption" tone="muted" center>
        報名編號 {o.id}
      </Text>
      {o.cancel ? (
        <Button
          variant="cancel"
          fullWidth
          label="取消報名"
          sub="5 秒內可以復原"
          loading={busy}
          onPress={() =>
            void cancelOrder(o.id, setBusy).then((ok) => {
              if (ok) go("/me/orders", "back");
            })
          }
        />
      ) : null}
      {d.review && o.state === "ok" ? <Button variant="ghost" label="移除上課資格" onPress={() => setSheet("out")} /> : null}
      {sheet ? <BackSheet out={sheet === "out"} ids={[o.id]} names={`${d.who?.name ?? "自己"}・${o.title}`} onClose={() => setSheet(null)} onDone={() => void reload()} /> : null}
    </Screen>
  );
}
/** 一件事一列，左邊用直線串起來。 */
function Step({ e, last }: { e: OrderEvent; last: boolean }) {
  const { c, sp, sz } = useTheme();
  const { icon, text } = DOES[e.what];
  const by = [e.title, e.by].filter(Boolean).join(" ");
  return (
    <View style={{ flexDirection: "row", gap: sp(12) }}>
      <View style={{ alignItems: "center", width: sz(26) }}>
        <Icon name={icon} size={24} color={e.what === "back" || e.what === "out" ? c.danger : c.accentText} />
        {last ? null : <View style={{ flex: 1, width: 2, backgroundColor: c.border, marginVertical: 4 }} />}
      </View>
      <View style={{ flex: 1, paddingBottom: last ? 0 : sp(16) }}>
        <Text bold>{text}</Text>
        <Text variant="caption" tone="muted">
          {[by, whenText(e.at)].filter(Boolean).join("・")}
        </Text>
        {e.text ? <Text variant="callout">{e.text}</Text> : null}
      </View>
    </View>
  );
}
