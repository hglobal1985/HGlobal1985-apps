import { router, type Href } from "expo-router";
import { useState } from "react";
import { View } from "react-native";
import { api, REVIEW_REASONS, type Order, type ReviewReason } from "@/api/client";
import { confirmSheet } from "@/features/confirm";
import { EditSheet } from "@/features/course-edit/edit-sheet";
import { space } from "@/theme/tokens";
import { Button, Chips, Field } from "@/ui";
import { flashText } from "@/ui/flash-notice";

const reasons = (Object.keys(REVIEW_REASONS) as ReviewReason[]).map((key) => ({ key, label: REVIEW_REASONS[key] }));

/** 送出審核動作，成功後一句話回饋並重新整理。 */
export async function review(id: string, body: Record<string, unknown>, done: string, onDone: () => void): Promise<string | null> {
  try {
    await api<Order>("POST", `/admin/orders/${id}/review`, body);
    flashText(done);
    onDone();
    return null;
  } catch (e) {
    return (e as Error).message;
  }
}

/** 需補件（延後再審）／退回：選原因（會通知學員），「其他」要寫說明。 */
export function ReasonSheet({ order, mode, onClose, onDone }: { order: Order; mode: "defer" | "reject"; onClose: () => void; onDone: () => void }) {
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
 * 待辦卡片上的一鍵審核（杜杜龍 2026-12-06；2026-12-13 全站取消繳費）：「通過審核」一鍵開通；另有「需補件」「退回」「詳細」。
 */
/** 「通過審核」一鍵開通（待辦卡片與聊天泡泡共用）。 */
export async function approveOrder(order: Order, onDone: () => void, setBusy: (b: boolean) => void): Promise<void> {
  if (!(await confirmSheet({ title: "通過這筆報名", message: "通過後課程立即開通，並通知學員。", confirmLabel: "通過", cancelLabel: "先不要" }))) return;
  setBusy(true);
  const e = await review(order.id, { action: "paid" }, "已通過，已通知學員", onDone);
  setBusy(false);
  if (e) flashText(e);
}

export function QuickReview({ order, onDone }: { order: Order; onDone: () => void }) {
  const [sheet, setSheet] = useState<"defer" | "reject" | null>(null);
  const [busy, setBusy] = useState(false);
  const approve = () => approveOrder(order, onDone, setBusy);
  const primary = { label: "通過審核", onPress: approve };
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
      {sheet === "defer" || sheet === "reject" ? <ReasonSheet order={order} mode={sheet} onClose={() => setSheet(null)} onDone={onDone} /> : null}
    </View>
  );
}
