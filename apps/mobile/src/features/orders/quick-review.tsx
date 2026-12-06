import { router, type Href } from "expo-router";
import { useState } from "react";
import { View } from "react-native";
import { api, CONFIRM_METHODS, REPORT_TO_CONFIRM, REVIEW_REASONS, type ConfirmMethod, type Order, type ReviewReason } from "@/api/client";
import { confirmSheet } from "@/features/confirm";
import { EditSheet } from "@/features/course-edit/edit-sheet";
import { ntd, payMethodLabel } from "@/features/format";
import { space } from "@/theme/tokens";
import { AppText, Button, Chips, Field } from "@/ui";
import { flashText } from "@/ui/flash-notice";

const reasons = (Object.keys(REVIEW_REASONS) as ReviewReason[]).map((key) => ({ key, label: REVIEW_REASONS[key] }));
const methods = CONFIRM_METHODS.map((m) => ({ key: m.key as ConfirmMethod, label: m.label }));

/** 送出審核動作，成功後一句話回饋並重新整理。 */
async function review(id: string, body: Record<string, unknown>, done: string, onDone: () => void): Promise<string | null> {
  try {
    await api<Order>("POST", `/admin/orders/${id}/review`, body);
    flashText(done);
    onDone();
    return null;
  } catch (e) {
    return (e as Error).message;
  }
}

/**
 * 學員沒回報繳費就開通（杜杜龍 2026-12-06 第 5 題 C）：一定要填實收金額與收款方式（方式不預設，要自己點）。
 * 也用在「詳細審核」頁以外的快速處理。收款人由伺服器記為該中心的收費窗口（要改請到詳細審核）。
 */
function CollectSheet({ order, onClose, onDone }: { order: Order; onClose: () => void; onDone: () => void }) {
  const [amount, setAmount] = useState(String(order.totalTwd));
  const [method, setMethod] = useState<ConfirmMethod | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const ok = /^\d{1,8}$/.test(amount.trim()) && !!method;
  const save = async () => {
    if (!ok) return setErr("請填寫實收金額並選擇收款方式");
    setBusy(true);
    const e = await review(order.id, { action: "paid", paidTwd: Number(amount), payMethod: method }, "已開通，已通知學員", onDone);
    setBusy(false);
    if (e) setErr(e);
    else onClose();
  };
  return (
    <EditSheet title="已收款・開通" onClose={onClose} onSave={save} saveLabel="確認開通" busy={busy} error={err} dirty={!!method || amount !== String(order.totalTwd)}>
      <AppText variant="callout" tone="muted">
        學員沒有回報繳費，請填寫實際收到的金額與收款方式（對帳用）。應繳 {ntd(order.totalTwd)}。
      </AppText>
      <Field label="實收金額（新台幣）" value={amount} onChange={(v) => setAmount(v.replace(/\D/g, "").slice(0, 8))} numeric />
      <Chips title="收款方式" label="收款方式" options={methods} value={method} onChange={setMethod} />
    </EditSheet>
  );
}

/** 需補件（延後再審）／退回：選原因（會通知學員），「其他」要寫說明。 */
function ReasonSheet({ order, mode, onClose, onDone }: { order: Order; mode: "defer" | "reject"; onClose: () => void; onDone: () => void }) {
  const [reason, setReason] = useState<ReviewReason | null>(null);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const save = async () => {
    if (!reason) return setErr("請選擇原因");
    if (reason === "other" && !message.trim()) return setErr("請填寫原因說明");
    setBusy(true);
    const e = await review(order.id, { action: mode, reasonCode: reason, message: message.trim() }, mode === "defer" ? "已請學員補件，已通知學員" : "已退回報名，已通知學員", onDone);
    setBusy(false);
    if (e) setErr(e);
    else onClose();
  };
  return (
    <EditSheet title={mode === "defer" ? "需補件（延後再審）" : "退回報名"} onClose={onClose} onSave={save} saveLabel={mode === "defer" ? "送出補件要求" : "確認退回"} busy={busy} error={err} dirty={!!reason || !!message}>
      <Chips title="原因（會通知學員）" label="原因" options={reasons} value={reason} onChange={setReason} />
      <Field label={reason === "other" ? "原因說明（必填，學員看得到）" : "給學員的話（選填）"} value={message} onChange={setMessage} multiline />
    </EditSheet>
  );
}

/**
 * 待辦卡片上的一鍵審核（杜杜龍 2026-12-06 通知重新規劃第 2 階段）：
 * - 學員已回報繳費：「確認收款・開通」一鍵完成（金額、方式沿用學員回報的；收款人＝該中心收費窗口）。
 * - 學員沒回報：「已收款・開通」→ 填實收金額與收款方式（第 5 題 C）。
 * - 免費申請（邀請制）：「通過申請」。
 * - 另有「需補件」「退回」「詳細」（改金額、收款人、VIP、留言與備註請到詳細審核）。
 */
export function QuickReview({ order, onDone }: { order: Order; onDone: () => void }) {
  const [sheet, setSheet] = useState<"collect" | "defer" | "reject" | null>(null);
  const [busy, setBusy] = useState(false);
  const last = order.payments?.at(-1);
  const confirmReported = async () => {
    const amount = last?.amountTwd ?? order.totalTwd;
    const how = last ? payMethodLabel[REPORT_TO_CONFIRM[last.method]] : "";
    if (!(await confirmSheet({ title: "確認收款並開通", message: `實收 ${ntd(amount)}（${how}）\n收款人會記為這位學員中心的收費窗口。\n要改金額或收款人，請按「詳細」。`, confirmLabel: "確認開通", cancelLabel: "先不要" }))) return;
    setBusy(true);
    const e = await review(order.id, { action: "paid" }, "已開通，已通知學員", onDone);
    setBusy(false);
    if (e) flashText(e);
  };
  const approveFree = async () => {
    if (!(await confirmSheet({ title: "通過這筆申請", message: "通過後課程立即開通，並通知學員。", confirmLabel: "通過", cancelLabel: "先不要" }))) return;
    setBusy(true);
    const e = await review(order.id, { action: "paid" }, "已通過，已通知學員", onDone);
    setBusy(false);
    if (e) flashText(e);
  };
  const primary = !order.totalTwd ? { label: "通過申請", onPress: approveFree } : last ? { label: "確認收款・開通", onPress: confirmReported } : { label: "已收款・開通", onPress: () => setSheet("collect") };
  return (
    <View style={{ gap: space.sm }}>
      <Button label={primary.label} icon="checkmark-circle" loading={busy} disabled={busy} onPress={primary.onPress} fullWidth />
      <View style={{ flexDirection: "row", gap: space.sm }}>
        <View style={{ flex: 1 }}>
          <Button variant="secondary" label="需補件" disabled={busy} onPress={() => setSheet("defer")} fullWidth />
        </View>
        <View style={{ flex: 1 }}>
          <Button variant="cancel" label="退回" disabled={busy} onPress={() => setSheet("reject")} fullWidth />
        </View>
        <View style={{ flex: 1 }}>
          <Button variant="ghost" label="詳細" disabled={busy} onPress={() => router.push(`/admin/orders/${order.id}` as Href)} fullWidth />
        </View>
      </View>
      {sheet === "collect" ? <CollectSheet order={order} onClose={() => setSheet(null)} onDone={onDone} /> : null}
      {sheet === "defer" || sheet === "reject" ? <ReasonSheet order={order} mode={sheet} onClose={() => setSheet(null)} onDone={onDone} /> : null}
    </View>
  );
}
