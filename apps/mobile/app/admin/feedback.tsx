import { router } from "expo-router";
import { useEffect, useState } from "react";
import { Image, Platform, StyleSheet, TextInput, View, useWindowDimensions } from "react-native";
import { api, apiBlob, FEEDBACK_KEEP_DAYS, FEEDBACK_KINDS, FEEDBACK_STATUS, type FeedbackItem, type FeedbackList, type FeedbackStatus } from "@/api/client";
import { EditSheet } from "@/features/course-edit/edit-sheet";
import { dateTime } from "@/features/format";
import { canUseSuperPage } from "@/features/perm/access";
import { useApi, useSession } from "@/state/session";
import { useTheme } from "@/theme/theme";
import { radius, space } from "@/theme/tokens";
import { AppText, Button, Card, Check, EmptyState, ErrorView, LoadingLadybug, LoadingView, Pill, Screen, SegmentTabs } from "@/ui";
import { BottomSheet } from "@/ui/bottom-sheet";
import { flashText } from "@/ui/flash-notice";
import { NO_AUTOFILL } from "@/lib/no-autofill";

type Tab = FeedbackStatus | "all";
const TONE: Record<FeedbackStatus, "warning" | "accent" | "neutral" | "danger"> = { new: "warning", doing: "accent", done: "neutral", skip: "neutral" };
const label = (s: FeedbackStatus) => FEEDBACK_STATUS.find((x) => x.key === s)!.label;

/**
 * 設定 › 問題回報（杜杜龍 2026-12-15，只有超級管理員；規則見 docs/rules/feedback.md）：
 * 會員從左下角「回報」鈕送來的問題與建議。每筆可以看截圖、聽錄音、前往該頁、改狀態；改成「已解決」會用站內通知＋Email 感謝回報人。
 */
export default function AdminFeedbackScreen() {
  const { member } = useSession();
  const ok = canUseSuperPage(member, "admin/feedback");
  const [tab, setTab] = useState<Tab>("new");
  const { data, error, reload } = useApi<FeedbackList>(ok ? `/admin/feedback${tab === "all" ? "" : `?status=${tab}`}` : null);
  const [busy, setBusy] = useState(false);
  const [shot, setShot] = useState<FeedbackItem | null>(null);
  const [solving, setSolving] = useState<FeedbackItem | null>(null);
  if (!ok) return <Screen header={false}><EmptyState icon="lock-closed-outline" title="只有超級管理員可以使用" /></Screen>;
  if (!data) return <Screen header={false}>{error ? <ErrorView message={error} onRetry={reload} /> : <LoadingView />}</Screen>;

  const setStatus = async (it: FeedbackItem, status: FeedbackStatus, reply = "") => {
    setBusy(true);
    try {
      await api("PATCH", `/admin/feedback/${it.id}`, { status, reply });
      flashText(status === "done" ? "已標記解決，並通知回報人" : `已改成「${label(status)}」`);
      reload();
    } catch (e) {
      flashText(e instanceof Error ? e.message : "更新失敗");
    }
    setBusy(false);
  };
  const play = async (it: FeedbackItem) => {
    if (Platform.OS !== "web") return flashText("請用網頁版聽錄音");
    try {
      const url = URL.createObjectURL(await apiBlob(`/admin/feedback/${it.id}/audio`));
      const a = new Audio(url);
      a.onended = () => URL.revokeObjectURL(url);
      await a.play();
    } catch {
      flashText("錄音播放失敗（可能已超過保存期限）");
    }
  };
  const tabs: { key: Tab; label: string }[] = [...FEEDBACK_STATUS.map((s) => ({ key: s.key as Tab, label: `${s.label}${data.counts[s.key] ? ` ${data.counts[s.key]}` : ""}` })), { key: "all", label: "全部" }];

  return (
    <Screen header={false}>
      <SegmentTabs options={tabs} value={tab} onChange={setTab} />
      <Check label="有新回報時通知我" value={data.notify} onChange={(v) => void api("PUT", "/admin/feedback/watch", { on: v }).then(reload)} />
      <AppText variant="caption" tone="muted">截圖與錄音在「已解決／不處理」{FEEDBACK_KEEP_DAYS} 天後自動清除，文字紀錄保留。要整站關掉回報鈕：設定 › 預覽版與功能開關 ›「問題回報按鈕」。</AppText>
      {!data.items.length ? <EmptyState icon="checkmark-done-outline" title="這裡沒有回報" /> : null}
      {data.items.map((it) => (
        <Card key={it.id}>
          <View style={styles.head}>
            <Pill label={FEEDBACK_KINDS.find((k) => k.key === it.kind)?.label ?? it.kind} tone={it.kind === "problem" ? "danger" : "accent"} />
            <Pill label={label(it.status)} tone={TONE[it.status]} />
            <AppText variant="headline" style={{ flex: 1 }} numberOfLines={1}>{it.memberName || "會員"}</AppText>
          </View>
          <AppText variant="caption" tone="muted">{dateTime(it.createdAt)}・{it.page}</AppText>
          {it.body ? <AppText>{it.body}</AppText> : null}
          {it.audioText ? <AppText tone="muted">🎤 錄音轉文字：{it.audioText}</AppText> : null}
          {!it.body && !it.audioText ? <AppText tone="muted">（沒有文字說明{it.hasAudio ? "，請聽錄音" : ""}）</AppText> : null}
          <AppText variant="caption" tone="muted">{[it.info.viewport && `畫面 ${it.info.viewport}`, it.info.mode === "elder" ? "至尊模式" : it.info.mode ? "超派模式" : "", it.info.preview ? "預覽版" : "", it.info.standalone ? "已加到主畫面" : "", it.info.version && `版本 ${it.info.version}`, it.info.ua].filter(Boolean).join("・")}</AppText>
          {it.reply ? <AppText variant="caption" tone="muted">處理說明：{it.reply}</AppText> : null}
          <View style={styles.row}>
            <Button variant="secondary" label="看截圖" icon="image-outline" disabled={!it.hasShot} onPress={() => setShot(it)} />
            <Button variant="secondary" label="聽錄音" icon="volume-high-outline" disabled={!it.hasAudio} onPress={() => void play(it)} />
            <Button variant="secondary" label="前往該頁" icon="open-outline" onPress={() => router.push(it.page as never)} />
          </View>
          <View style={styles.row}>
            {it.status !== "doing" && it.status !== "done" ? <Button variant="secondary" label="處理中" disabled={busy} onPress={() => void setStatus(it, "doing")} /> : null}
            {it.status !== "done" ? <Button label="已解決" disabled={busy} onPress={() => setSolving(it)} /> : null}
            {it.status !== "skip" && it.status !== "done" ? <Button variant="ghost" label="不處理" disabled={busy} onPress={() => void setStatus(it, "skip")} /> : null}
            {it.status === "done" || it.status === "skip" ? <Button variant="ghost" label="重新打開" disabled={busy} onPress={() => void setStatus(it, "new")} /> : null}
          </View>
        </Card>
      ))}
      {shot ? <ShotSheet item={shot} onClose={() => setShot(null)} /> : null}
      {solving ? <SolveSheet item={solving} onClose={() => setSolving(null)} onSend={(reply) => (setSolving(null), void setStatus(solving, "done", reply))} /> : null}
    </Screen>
  );
}

/** 看截圖：圖片要帶登入憑證才讀得到，所以先抓成檔案再顯示。 */
function ShotSheet({ item, onClose }: { item: FeedbackItem; onClose: () => void }) {
  const { height, width } = useWindowDimensions();
  const [uri, setUri] = useState<string | null>(null);
  const [ratio, setRatio] = useState(0.5);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let url = "";
    apiBlob(`/admin/feedback/${item.id}/shot`)
      .then((b) => {
        url = URL.createObjectURL(b);
        Image.getSize(url, (w, h) => h > 0 && setRatio(w / h), () => undefined);
        setUri(url);
      })
      .catch(() => setFailed(true));
    return () => void (url && URL.revokeObjectURL(url));
  }, [item.id]);
  const h = Math.min(height * 0.7, (Math.min(width, 560) - space.lg * 2) / ratio);
  return (
    <BottomSheet onClose={onClose}>
      <AppText variant="headline">回報當下的畫面</AppText>
      <AppText variant="caption" tone="muted">{item.memberName}・{item.page}</AppText>
      {failed ? <AppText tone="muted">讀不到截圖（可能已超過保存期限）</AppText> : uri ? <Image source={{ uri }} style={{ height: h, aspectRatio: ratio, alignSelf: "center", borderRadius: radius.sm }} resizeMode="contain" accessibilityIgnoresInvertColors /> : <LoadingLadybug />}
      <Button variant="cancel" label="關閉" onPress={onClose} fullWidth />
    </BottomSheet>
  );
}

/** 標記已解決：可以補一句處理說明，會連同感謝文一起通知回報人。 */
function SolveSheet({ item, onClose, onSend }: { item: FeedbackItem; onClose: () => void; onSend: (reply: string) => void }) {
  const { c } = useTheme();
  const [reply, setReply] = useState("");
  return (
    <EditSheet title="標記已解決" onClose={onClose} onSave={() => onSend(reply.trim())} dirty={!!reply.trim()} saveLabel="解決並通知">
      <AppText tone="muted">會用站內通知＋Email 感謝「{item.memberName || "回報人"}」，並附上他當時回報的頁面連結（{item.page}）讓他再確認。</AppText>
      <TextInput {...NO_AUTOFILL} value={reply} onChangeText={setReply} multiline maxLength={500} placeholder="處理說明（選填），例如：已修正，請重新整理後再試" placeholderTextColor={c.textMuted} style={[styles.input, { borderColor: c.border, color: c.text, backgroundColor: c.surface }]} accessibilityLabel="處理說明" />
    </EditSheet>
  );
}

const styles = StyleSheet.create({
  head: { flexDirection: "row", gap: space.sm, alignItems: "center" },
  row: { flexDirection: "row", gap: space.sm, flexWrap: "wrap" },
  input: { borderWidth: 1, borderRadius: radius.md, padding: space.md, minHeight: 88, fontSize: 17, textAlignVertical: "top" },
});
