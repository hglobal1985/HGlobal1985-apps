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

/** 退回：選原因（會通知學員），「其他」要寫說明。需補件（延後再審）已永久移除（杜杜龍 2026-12-19）。 */
export function ReasonSheet({ orderId, onClose, onDone }: { orderId: string; onClose: () => void; onDone: () => void }) {
  const [reason, setReason] = useState<ReviewReason | null>(null);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const save = async () => {
    if (!reason) return setErr("請選擇原因");
    if (reason === "other" && !message.trim()) return setErr("請填寫原因說明");
    setBusy(true);
    const e = await review(orderId, { action: "reject", reasonCode: reason, message: message.trim() }, "已退回報名，已通知學員", onDone);
    setBusy(false);
    if (e) setErr(e);
    else onClose();
  };
  return (
    <EditSheet title="退回報名" onClose={onClose} onSave={save} saveLabel="確認退回" busy={busy} error={err} dirty={!!reason || !!message}>
      <Chips title="原因（會通知學員）" label="原因" options={reasons} value={reason} onChange={setReason} />
      <Field label={reason === "other" ? "原因說明（必填，學員看得到）" : "給學員的話（選填）"} value={message} onChange={setMessage} multiline />
    </EditSheet>
  );
}

/** 「通過」一鍵開通（待辦卡片、聊天泡泡、報名審核清單、報名名單共用）。 */
export async function approveOrder(orderId: string, onDone: () => void, setBusy: (b: boolean) => void, /** 審核自己的報名：不提「通知學員」。 */ own = false): Promise<void> {
  if (!(await confirmSheet({ title: "通過這筆報名", message: own ? "通過後課程立即開通。" : "通過後課程立即開通，並通知學員。", confirmLabel: "通過", cancelLabel: "先不要" }))) return;
  setBusy(true);
  const e = await review(orderId, { action: "paid" }, own ? "已通過，課程已開通" : "已通過，已通知學員", onDone);
  setBusy(false);
  if (e) flashText(e);
}

/**
 * 審核按鈕（杜杜龍 2026-12-19 定案）：全站審核一律只有「退回」（左）與「通過」（右）兩個按鈕；
 * 需補件、詳細、審核詳細頁都已永久移除，不要加回來。
 */
export function QuickReview({ orderId, onDone }: { orderId: string; onDone: () => void }) {
  const [sheet, setSheet] = useState(false);
  const [busy, setBusy] = useState(false);
  return (
    <View style={{ flexDirection: "row", gap: space.sm }}>
      <View style={{ flex: 1 }}>
        <Button variant="cancel" label="退回" disabled={busy} onPress={() => setSheet(true)} fullWidth />
      </View>
      <View style={{ flex: 1 }}>
        <Button label="通過" icon="checkmark-circle" loading={busy} disabled={busy} onPress={() => void approveOrder(orderId, onDone, setBusy)} fullWidth />
      </View>
      {sheet ? <ReasonSheet orderId={orderId} onClose={() => setSheet(false)} onDone={onDone} /> : null}
    </View>
  );
}
