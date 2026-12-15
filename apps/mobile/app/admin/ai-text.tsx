import { router } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { Pressable, StyleSheet, TextInput, View } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { canUseSuperPage } from "@/features/perm/access";
import { api } from "@/api/client";
import { confirmSheet } from "@/features/confirm";
import { useTheme } from "@/theme/theme";
import { minTouch, radius, space, type } from "@/theme/tokens";
import { AppText, Button, Card, EmptyState, ErrorView, LoadingView, NoticeBox, Screen, SettingsFooter, Fold } from "@/ui";
import { useApi, useSession } from "@/state/session";
import { AiProgressPanel, jobsValues, type JobRow, type Progress } from "@/features/admin/ai-progress";
import { useUnsavedPrompt } from "@/lib/settings-page";
import { flashText } from "@/ui/flash-notice";
import { AiSpecialRulesPanel } from "@/features/admin/ai-special-rules";
import { NO_AUTOFILL } from "@/lib/no-autofill";

type Field = { name: string; hint: string };
type View_ = { fields: Field[]; defaults: Field[]; other: string; stats: { total: number; done: number; pending: number }; model: { id: string; name: string; cost: string } | null };

/**
 * AI 文字辨識（超級管理員，杜杜龍 2026-11-24）：自訂 EDM 辨識文字要整理成哪些欄位（日期、時間、主題…）。
 * 存檔後，已辨識的舊 EDM 會在背景自動用新格式重新整理（只跑文字模型，不用再看圖）。歸不進任何欄位的內容固定放在「其他內容」。
 */
export default function AiTextScreen() {
  const { c } = useTheme();
  const { member } = useSession();
  const isSuper = canUseSuperPage(member, "admin/ai-text"); // 內建只有超級管理員；超級管理員可另外開放（功能權限模組）
  const { data, error, reload } = useApi<View_>(isSuper ? "/admin/edm-fields" : null);
  const [rows, setRows] = useState<Field[] | null>(null);
  const [busy, setBusy] = useState(false);
  // 辨識進度與「辨識優先順序與開關」（杜杜龍 2026-11-26：整頁只有一個儲存鈕，開關與順序也改成草稿，一起存）
  const progress = useApi<Progress>(isSuper ? "/admin/ai/progress" : null);
  const [jobs, setJobs] = useState<JobRow[] | null>(null);
  const savedJobs = progress.data?.jobs ?? null;
  const jobsDirty = !!jobs && !!savedJobs && JSON.stringify(jobsValues(jobs)) !== JSON.stringify(jobsValues(savedJobs));
  useEffect(() => {
    if (savedJobs && !jobs) setJobs(savedJobs.map((j) => ({ ...j })));
  }, [savedJobs]); // eslint-disable-line react-hooks/exhaustive-deps
  const saveRef = useRef<() => Promise<boolean>>(async () => true);
  const discardRef = useRef<() => void>(() => undefined);
  const fieldsDirty = !!rows && !!data && JSON.stringify(rows) !== JSON.stringify(data.fields);
  const dirty = fieldsDirty || jobsDirty;
  useUnsavedPrompt({ dirty, save: () => saveRef.current(), discard: () => discardRef.current() });
  const [msg, setMsg] = useState<{ tone: "success" | "danger"; text: string } | null>(null);
  useEffect(() => {
    if (data && !rows) setRows(data.fields.map((f) => ({ ...f })));
  }, [data]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!isSuper)
    return (
      <Screen header={false}>
        <EmptyState icon="lock-closed-outline" title="只有超級管理員可以使用 AI 辨識與整理" />
      </Screen>
    );
  if (error && !data) return <ErrorView message={error} onRetry={reload} />;
  if (!data || !rows) return <LoadingView />;

  const set = (i: number, patch: Partial<Field>) => setRows(rows.map((r, k) => (k === i ? { ...r, ...patch } : r)));
  const move = (i: number, d: number) => {
    const j = i + d;
    if (j < 0 || j >= rows.length) return;
    const n = [...rows];
    [n[i], n[j]] = [n[j]!, n[i]!];
    setRows(n);
  };
  const names = rows.map((r) => r.name.trim());
  const bad = names.some((n) => !n) || new Set(names).size !== names.length || names.includes(data.other);
  const save = async (): Promise<boolean> => {
    setBusy(true);
    setMsg(null);
    try {
      if (fieldsDirty) await api("PUT", "/admin/edm-fields", { fields: rows.map((r) => ({ name: r.name.trim(), hint: r.hint.trim() })) });
      if (jobsDirty && jobs) await api("PUT", "/admin/search-settings", { values: jobsValues(jobs) });
      setRows(null);
      setJobs(null);
      reload();
      progress.reload();
      setMsg({ tone: "success", text: fieldsDirty ? "已儲存。已辨識的舊 EDM 會在背景慢慢用新格式重新整理。" : "已儲存。" });
      return true;
    } catch (e) {
      setMsg({ tone: "danger", text: (e as Error).message });
      return false;
    } finally {
      setBusy(false);
    }
  };
  const discard = () => {
    setRows(data.fields.map((f) => ({ ...f })));
    setJobs(savedJobs ? savedJobs.map((j) => ({ ...j })) : null);
  };
  saveRef.current = save;
  discardRef.current = discard;
  const runNow = async () => {
    setBusy(true);
    setMsg(null);
    try {
      const r = await api<{ done: number }>("POST", "/admin/edm-fields/run");
      reload();
      setMsg({ tone: "success", text: r.done ? `已整理 ${r.done} 張` : "沒有需要整理的，或今天的 AI 額度已用完" });
    } catch (e) {
      setMsg({ tone: "danger", text: (e as Error).message });
    } finally {
      setBusy(false);
    }
  };
  const reset = async () => {
    const ok = await confirmSheet({ title: "還原成預設格式", message: "目前的欄位會被換成預設的 10 個欄位（日期、時間、主題…），要按「儲存」才會生效。", confirmLabel: "還原", cancelLabel: "先不要", danger: true, typeOk: true });
    if (ok) setRows(data.defaults.map((f) => ({ ...f })));
  };
  const input = [styles.input, { borderColor: c.border, backgroundColor: c.surface, color: c.text }];
  return (
    <Screen header={false} footer={<SettingsFooter dirty={dirty} saving={busy} onSave={() => void (bad ? flashText("欄位名稱不可空白、不可重複") : save())} onDiscard={discard} />}>
      <View style={{ gap: space.md }}>
        <AppText variant="title">AI 文字辨識</AppText>
        <AiProgressPanel data={progress.data} reload={progress.reload} jobs={jobs} setJobs={setJobs} dirty={jobsDirty} />
        <AiSpecialRulesPanel />
        <AppText variant="callout" tone="muted">
          EDM 上傳後，AI 會先讀出海報上的文字，再照下面的欄位整理好，顯示在「全螢幕看圖 › 圖片資訊」。歸不進任何欄位的內容，固定放在最後的「{data.other}」。
        </AppText>
        {msg ? <NoticeBox tone={msg.tone} text={msg.text} /> : null}
        <Fold title="EDM 文字整理進度與模型">
          <AppText variant="callout" tone="muted">{`已辨識 ${data.stats.total} 張，其中 ${data.stats.done} 張已用目前格式整理${data.stats.pending ? `，${data.stats.pending} 張排隊中（背景每次開啟中心頁會補整理幾張）` : "，全部完成"}。`}</AppText>
          {data.stats.pending ? <Button label="現在整理 5 張" icon="sparkles-outline" onPress={runNow} loading={busy} disabled={busy} fullWidth /> : null}
          <AppText variant="caption" tone="muted">{data.model ? `使用模型：${data.model.name}（${data.model.cost}）。要換模型到「設定 › AI 模型 › EDM 文字整理」。` : ""}</AppText>
          <Button label="到 AI 模型頁換模型" variant="secondary" onPress={() => router.push("/admin/ai-models")} fullWidth />
        </Fold>
        <Fold title="欄位格式（由上到下的顯示順序）">
        <AppText variant="caption" tone="muted">這份格式「只適用中心 EDM」：只有 EDM 的辨識文字會被整理成下面的欄位（日期、時間、主題…）。相簿（區塊）照片、課程封面等其他照片的辨識文字不套用格式，直接顯示辨識出來的原文。</AppText>
        {rows.map((r, i) => (
          <Card key={i}>
            <View style={styles.rowTop}>
              <TextInput {...NO_AUTOFILL} value={r.name} onChangeText={(v) => set(i, { name: v })} placeholder="欄位名稱" maxLength={20} style={[...input, { flex: 1, minWidth: 0, fontWeight: "800" }]} placeholderTextColor={c.textMuted} />
              <Pressable accessibilityRole="button" accessibilityLabel="往上移" onPress={() => move(i, -1)} disabled={i === 0} style={[styles.ic, i === 0 && { opacity: 0.35 }]}>
                <Ionicons name="chevron-up" size={22} color={c.text} />
              </Pressable>
              <Pressable accessibilityRole="button" accessibilityLabel="往下移" onPress={() => move(i, 1)} disabled={i === rows.length - 1} style={[styles.ic, i === rows.length - 1 && { opacity: 0.35 }]}>
                <Ionicons name="chevron-down" size={22} color={c.text} />
              </Pressable>
              <Pressable accessibilityRole="button" accessibilityLabel="刪除欄位" onPress={() => (rows.length > 1 ? setRows(rows.filter((_, k) => k !== i)) : undefined)} style={styles.ic}>
                <Ionicons name="trash-outline" size={22} color={c.danger} />
              </Pressable>
            </View>
            <TextInput {...NO_AUTOFILL} value={r.hint} onChangeText={(v) => set(i, { hint: v })} placeholder="給 AI 的說明（例如：活動舉辦日期，含星期）" maxLength={120} style={input} placeholderTextColor={c.textMuted} multiline />
          </Card>
        ))}
        <Card>
          <AppText variant="callout" style={{ fontWeight: "800" }}>{data.other}（固定，不能改名或刪除）</AppText>
          <AppText variant="caption" tone="muted">無法歸入上面任何欄位的內容都會放在這裡。</AppText>
        </Card>
        {rows.length < 20 ? <Button label="新增欄位" icon="add" variant="secondary" onPress={() => setRows([...rows, { name: "", hint: "" }])} fullWidth /> : null}
        {bad ? <NoticeBox tone="danger" text={`欄位名稱不可空白、不可重複，也不能叫「${data.other}」`} /> : null}
        <Button label="還原預設格式" variant="secondary" onPress={reset} fullWidth />
        </Fold>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  input: { minHeight: minTouch, borderWidth: 1, borderRadius: radius.md, paddingHorizontal: space.md, paddingVertical: 8, ...type.body },
  rowTop: { flexDirection: "row", alignItems: "center", gap: 4 },
  ic: { width: minTouch, height: minTouch, alignItems: "center", justifyContent: "center" },
});
