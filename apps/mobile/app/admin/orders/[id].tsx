import { useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { View } from "react-native";
import { api, CONFIRM_METHODS, REPORT_TO_CONFIRM, REVIEW_REASONS, type ConfirmMethod, type Order, type ReviewAction, type ReviewReason } from "@/api/client";
import { OrderCard } from "@/features/orders/order-card";
import { OrderTimeline } from "@/features/orders/timeline";
import { ntd } from "@/features/format";
import { useApi, useSession } from "@/state/session";
import { space } from "@/theme/tokens";
import { AppText, Button, Card, Chips, ErrorView, Field, LoadingView, NoticeBox, Screen, Section } from "@/ui";

const reasons = (Object.keys(REVIEW_REASONS) as ReviewReason[]).map((key) => ({ key, label: REVIEW_REASONS[key] }));
const done: Record<ReviewAction, string> = {
  paid: "已確認繳費並開通課程，已通知學員。",
  vip: "已以 VIP 免繳費開通，已通知學員。",
  reject: "已退回報名，已通知學員。",
  defer: "已延後審核，已通知學員。",
  revoke: "已撤銷開通，已通知學員。",
};

function Review() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { invalidate, member } = useSession();
  const { data, error, loading, reload } = useApi<Order>(`/orders/${id}`);
  const [mode, setMode] = useState<"reject" | "defer" | "revoke" | null>(null);
  const [reason, setReason] = useState<ReviewReason | null>(null);
  const [message, setMessage] = useState("");
  const [note, setNote] = useState("");
  const [paid, setPaid] = useState<string | null>(null);
  const [method, setMethod] = useState<ConfirmMethod | null>(null);
  const [collector, setCollector] = useState<string | null>(null);
  const [busy, setBusy] = useState<ReviewAction | null>(null);
  const [result, setResult] = useState<{ tone: "danger" | "success"; text: string } | null>(null);

  if (!data) return <Screen header={false}>{loading ? <LoadingView /> : <ErrorView message={error ?? "找不到這筆報名"} onRetry={reload} />}</Screen>;
  // 學員有回報繳費：金額、方式預設帶學員回報的；沒回報（杜杜龍 2026-12-06 第 5 題 C）：金額預設應繳，方式不預設、一定要自己選。
  const last = data.payments?.at(-1);
  const amount = paid ?? String(last?.amountTwd ?? data.totalTwd);
  const how = method ?? (last ? REPORT_TO_CONFIRM[last.method] : null);
  // 收款人（第 4 題 B：對帳依收款人小計）：這位學員中心的收費窗口＋自己；預設＝自己是收費窗口就自己，否則第一位收費窗口。
  const me = member?.name ?? "";
  const people = [...new Set([...(data.collectors ?? []), me].filter(Boolean))];
  const who = collector ?? ((data.collectors ?? []).includes(me) || !data.collectors?.length ? me : data.collectors[0]!);
  const needCollect = data.totalTwd > 0 && !/^\d{1,8}$/.test(amount.trim());
  // 免費（邀請制申請、免費但要審核的課程）沒有收款：標題與按鈕改成「通過申請」，也不顯示 VIP 免繳費（杜杜龍 2026-12-06）。
  const free = data.totalTwd <= 0;

  const act = async (action: ReviewAction) => {
    setBusy(action);
    setResult(null);
    try {
      await api<Order>("POST", `/admin/orders/${data.id}/review`, {
        action,
        reasonCode: reason,
        message,
        note,
        ...(action === "paid" ? { paidTwd: Number(amount), payMethod: how, collector: who } : {}),
      });
      setResult({ tone: "success", text: action === "paid" && free ? "已通過申請並開通課程，已通知學員。" : done[action] });
      setMode(null);
      setReason(null);
      setMessage("");
      setNote("");
      invalidate();
    } catch (e) {
      setResult({ tone: "danger", text: (e as Error).message });
    } finally {
      setBusy(null);
    }
  };
  const pending = data.status === "pending" && data.canReview;

  return (
    <Screen header={false}>
      {result ? <NoticeBox tone={result.tone} text={result.text} /> : null}
      <OrderCard order={data} showMember />
      {data.status === "pending" && !data.canReview ? <NoticeBox text="不能審核自己的報名。" /> : null}
      {pending ? (
        <Section title="審核">
          <Card>
            <AppText variant="headline">{free ? "通過申請" : "確認收款"}</AppText>
            {last ? null : data.totalTwd ? (
              <AppText variant="callout" tone="warning">
                學員沒有回報繳費：請填寫實際收到的金額並選擇收款方式（對帳用）。應繳 {ntd(data.totalTwd)}。
              </AppText>
            ) : null}
            {data.totalTwd > 0 ? (
              <>
                <Field label="實收金額（新台幣）" value={amount} onChange={(v) => setPaid(v.replace(/\D/g, "").slice(0, 8))} numeric />
                <Chips title="收款方式" label="收款方式" options={CONFIRM_METHODS.map((m) => ({ key: m.key as ConfirmMethod, label: m.label }))} value={how} onChange={setMethod} />
              </>
            ) : null}
            {data.totalTwd > 0 ? <Chips title="收款人（對帳依收款人小計）" label="收款人" options={people.map((p) => ({ key: p, label: p === me ? `${p}（我）` : p }))} value={who} onChange={setCollector} /> : null}
            <View style={{ gap: space.sm }}>
              <Button label={free ? "通過申請，開通課程" : "已收款，開通課程"} icon="checkmark-circle" loading={busy === "paid"} disabled={!!busy || (!free && (!how || needCollect))} onPress={() => act("paid")} fullWidth />
              {free ? null : <Button variant="secondary" label="VIP 免繳費，開通課程" icon="ribbon-outline" loading={busy === "vip"} disabled={!!busy} onPress={() => act("vip")} fullWidth />}
            </View>
          </Card>
          <Card>
            <AppText variant="headline">退回或延後</AppText>
            <Chips title="處理方式" label="處理方式" options={[{ key: "defer", label: "延後再審" }, { key: "reject", label: "退回" }]} value={mode === "revoke" ? null : mode} onChange={setMode} />
            {mode ? (
              <>
                <AppText variant="callout" tone="muted">
                  原因（會通知學員）
                </AppText>
                <Chips title="原因" label="原因" options={reasons} value={reason} onChange={setReason} />
              </>
            ) : null}
          </Card>
        </Section>
      ) : null}
      {data.canRevoke ? (
        <Card>
          <AppText variant="headline">撤銷開通</AppText>
          <AppText variant="callout" tone="muted">
            按錯或事後退費時使用；學員將無法再觀看，並會收到通知。
          </AppText>
          {mode === "revoke" ? <Chips title="原因" label="原因" options={reasons} value={reason} onChange={setReason} /> : <Button variant="secondary" label="我要撤銷這筆開通" onPress={() => (setMode("revoke"), setReason(null))} />}
        </Card>
      ) : null}
      {pending || mode === "revoke" ? (
        <Card>
          <Field label={reason === "other" ? "原因說明（必填，學員看得到）" : "給學員的留言（選填）"} value={message} onChange={setMessage} multiline />
          <Field label="私人備註（選填，只有審核人員看得到）" value={note} onChange={setNote} multiline />
          {mode ? (
            <Button
              variant="danger"
              label={mode === "defer" ? "確認延後再審" : mode === "reject" ? "確認退回報名" : "確認撤銷開通"}
              icon="alert-circle-outline"
              loading={busy === mode}
              disabled={!!busy || !reason || (reason === "other" && !message.trim())}
              onPress={() => act(mode)}
              fullWidth
            />
          ) : null}
        </Card>
      ) : null}
      <OrderTimeline order={data} reviewer />
    </Screen>
  );
}

export default function ReviewScreen() {
  return (
    // 審核開放在 App 裡做（杜杜龍 2026-12-06 第 7 題）。
    <Review />
  );
}
