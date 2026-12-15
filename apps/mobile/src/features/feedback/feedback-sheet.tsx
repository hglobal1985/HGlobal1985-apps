import { useState } from "react";
import { Pressable, StyleSheet, TextInput, View } from "react-native";
import { api, FEEDBACK_AUDIO_SEC, FEEDBACK_KINDS, type FeedbackInfo, type FeedbackKind } from "@/api/client";
import { EditSheet } from "@/features/course-edit/edit-sheet";
import { useTheme } from "@/theme/theme";
import { radius, space } from "@/theme/tokens";
import { AppText, Icon, SegmentTabs } from "@/ui";
import type { IconName } from "@/ui/icon";
import { flashText } from "@/ui/flash-notice";
import { NO_AUTOFILL } from "@/lib/no-autofill";
import { useRecorder } from "./use-recorder";

const mmss = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;

/**
 * 問題回報面板（杜杜龍 2026-12-15）：類型（問題／建議）＋說明（選填，可打字、可錄音）＋取消／送出。
 * 畫面截圖與頁面資料在按下「回報」鈕時就在背景準備好（shot、info），這裡不顯示給會員看，送出時一起傳。
 */
export function FeedbackSheet({ shot, page, info, onClose }: { shot: Promise<Blob | null>; page: string; info: Promise<FeedbackInfo>; onClose: () => void }) {
  const { c } = useTheme();
  const [kind, setKind] = useState<FeedbackKind>("problem");
  const [body, setBody] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const r = useRecorder();
  const hint = FEEDBACK_KINDS.find((k) => k.key === kind)!.hint;

  const send = async () => {
    if (r.recording) return setError("請先按「停止」結束錄音，再送出。");
    setBusy(true);
    setError(null);
    try {
      const { id } = await api<{ id: string }>("POST", "/feedback", { kind, body: body.trim(), page, info: await info });
      // 截圖與錄音接著傳；傳失敗不影響已送出的回報。
      const img = await shot;
      await Promise.all([img ? api("PUT", `/feedback/${id}/shot`, img).catch(() => undefined) : null, r.rec ? api("PUT", `/feedback/${id}/audio?type=${r.rec.type}`, r.rec.blob).catch(() => undefined) : null]);
      flashText("已收到，謝謝你的回報！");
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : "送出失敗，請再試一次");
      setBusy(false);
    }
  };

  return (
    <EditSheet title="回報問題" onClose={onClose} onSave={() => void send()} dirty={!!body.trim() || !!r.rec || r.recording} busy={busy} error={error ?? r.error} saveLabel="送出">
      <SegmentTabs options={FEEDBACK_KINDS.map((k) => ({ key: k.key, label: k.label, icon: k.icon as IconName }))} value={kind} onChange={setKind} />
      <AppText variant="caption" tone="muted">{hint}</AppText>
      <TextInput {...NO_AUTOFILL} value={body} onChangeText={setBody} multiline maxLength={2000} placeholder="說明（選填）：發生了什麼事、你原本想做什麼" placeholderTextColor={c.textMuted} style={[styles.input, { borderColor: c.border, color: c.text, backgroundColor: c.surface }]} accessibilityLabel="說明" />
      {r.supported ? (
        r.recording ? (
          <Pressable accessibilityRole="button" accessibilityLabel="停止錄音" onPress={r.stop} style={[styles.rec, { borderColor: c.danger, backgroundColor: c.surface }]}>
            <Icon name="stop-circle" size={26} color={c.danger} />
            <AppText style={{ flex: 1, fontWeight: "700", color: c.danger }}>錄音中 {mmss(r.sec)}（最長 {FEEDBACK_AUDIO_SEC} 秒）</AppText>
            <AppText style={{ fontWeight: "700", color: c.danger }}>停止</AppText>
          </Pressable>
        ) : r.rec ? (
          <View style={[styles.rec, { borderColor: c.accent, backgroundColor: c.accentSoft }]}>
            <Icon name="checkmark-circle" size={26} color={c.accent} />
            <AppText style={{ flex: 1, fontWeight: "700" }}>已錄音 {mmss(r.rec.sec)}，會一起送出</AppText>
            <Pressable accessibilityRole="button" accessibilityLabel="刪除錄音" onPress={r.clear} hitSlop={10}>
              <AppText style={{ fontWeight: "700", color: c.danger }}>刪除</AppText>
            </Pressable>
          </View>
        ) : (
          <Pressable accessibilityRole="button" accessibilityLabel="用說的" onPress={() => void r.start()} disabled={busy} style={[styles.rec, { borderColor: c.border, backgroundColor: c.surface }]}>
            <Icon name="mic-outline" size={26} color={c.accent} />
            <AppText style={{ flex: 1, fontWeight: "700" }}>不想打字？按這裡用說的</AppText>
          </Pressable>
        )
      ) : null}
      <AppText variant="caption" tone="muted">送出時會自動附上目前的畫面與頁面資料，方便我們找出問題。{r.supported ? "錄音會原樣保存並自動轉成文字。" : ""}</AppText>
    </EditSheet>
  );
}

const styles = StyleSheet.create({
  input: { borderWidth: 1, borderRadius: radius.md, padding: space.md, minHeight: 96, fontSize: 17, textAlignVertical: "top" },
  rec: { flexDirection: "row", alignItems: "center", gap: space.sm, borderWidth: 1.5, borderRadius: radius.md, paddingHorizontal: space.md, minHeight: 52 },
});
