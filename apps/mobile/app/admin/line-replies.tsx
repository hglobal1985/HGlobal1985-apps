import { useEffect, useRef, useState } from "react";
import { Pressable, StyleSheet, TextInput, View } from "react-native";
import { api, LOCKER_NAME, type LineRepliesView, type LineReplyKey } from "@/api/client";
import { canUseSuperPage } from "@/features/perm/access";
import { useUnsavedPrompt } from "@/lib/settings-page";
import { useApi, useSession } from "@/state/session";
import { useTheme } from "@/theme/theme";
import { radius, space, type } from "@/theme/tokens";
import { AppText, EmptyState, ErrorView, Fold, LoadingView, NoticeBox, Screen, SettingsFooter } from "@/ui";
import { NO_AUTOFILL } from "@/lib/no-autofill";

type Draft = Partial<Record<LineReplyKey, string>>;

/**
 * 設定 › LINE 自動回覆（杜杜龍 2026-12-12「把所有 LINE 自動化回覆的內容與規則新增到後台設定頁」）。
 * 每一段固定的回覆文字都可以改（{名稱} 會換成當下的值，清空＝用預設）；依情況自動組出的回覆（存檔結果、錯誤代碼…）只列規則。
 */
export default function LineRepliesScreen() {
  const { c } = useTheme();
  const { member } = useSession();
  const can = canUseSuperPage(member, "admin/line-replies");
  const { data, error, reload } = useApi<LineRepliesView>(can ? "/admin/locker/line-replies" : null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ tone: "success" | "danger"; text: string } | null>(null);
  useEffect(() => {
    if (data && !draft) setDraft(Object.fromEntries(data.defs.map((d) => [d.key, data.custom[d.key] ?? d.def])));
  }, [data]); // eslint-disable-line react-hooks/exhaustive-deps
  const saved = data ? Object.fromEntries(data.defs.map((d) => [d.key, data.custom[d.key] ?? d.def])) : null;
  const dirty = !!draft && !!saved && data!.defs.some((d) => (draft[d.key] ?? "").trim() !== (saved[d.key] ?? "").trim());
  const saveRef = useRef<() => Promise<boolean>>(async () => true);
  const discardRef = useRef<() => void>(() => undefined);
  useUnsavedPrompt({ dirty, save: () => saveRef.current(), discard: () => discardRef.current() });
  if (!can)
    return (
      <Screen header={false}>
        <EmptyState icon="lock-closed-outline" title="只有超級管理員可以改 LINE 自動回覆" />
      </Screen>
    );
  if (error && !data) return <ErrorView message={error} onRetry={reload} />;
  if (!data || !draft) return <LoadingView />;
  const save = async (): Promise<boolean> => {
    setBusy(true);
    setMsg(null);
    try {
      await api("PUT", "/admin/locker/line-replies", { custom: draft });
      setDraft(null);
      reload();
      setMsg({ tone: "success", text: "已儲存，LINE 之後的自動回覆會用新的文字。" });
      return true;
    } catch (e) {
      setMsg({ tone: "danger", text: (e as Error).message });
      return false;
    } finally {
      setBusy(false);
    }
  };
  const discard = () => setDraft(saved);
  saveRef.current = save;
  discardRef.current = discard;
  return (
    <Screen header={false} footer={<SettingsFooter dirty={dirty} saving={busy} onSave={() => void save()} onDiscard={discard} />}>
      <View style={{ gap: space.md }}>
        <AppText variant="title">LINE 自動回覆</AppText>
        <AppText variant="callout" tone="muted">
          {LOCKER_NAME}的 LINE 官方帳號會自動回覆下面這些文字。可以直接改；大括號 {"{ }"} 裡的名稱會換成當下的值（例如 {"{綁定連結}"}），請保留。清空＝改回預設文字。
        </AppText>
        {msg ? <NoticeBox tone={msg.tone} text={msg.text} /> : null}
        {data.defs.map((d) => {
          const v = draft[d.key] ?? "";
          const changed = v.trim() !== d.def;
          return (
            <Fold key={d.key} title={d.title} subtitle={d.when}>
              <View style={{ gap: space.sm }}>
                {d.note ? <NoticeBox text={d.note} /> : null}
                <TextInput {...NO_AUTOFILL}
                  value={v}
                  onChangeText={(t) => setDraft({ ...draft, [d.key]: t })}
                  multiline
                  placeholder={d.def}
                  placeholderTextColor={c.textMuted}
                  style={[styles.input, { borderColor: c.border, backgroundColor: c.surface, color: c.text }]}
                />
                {d.vars.length ? (
                  <AppText variant="caption" tone="muted">
                    可以用：{d.vars.map((n) => `{${n}}`).join("、")}
                  </AppText>
                ) : null}
                <Pressable
                  onPress={() => setDraft({ ...draft, [d.key]: d.def })}
                  disabled={!changed}
                  accessibilityRole="button"
                  style={{ alignSelf: "flex-start", paddingVertical: space.xs, opacity: changed ? 1 : 0.4 }}
                >
                  <AppText variant="callout" tone="accent">
                    改回預設文字
                  </AppText>
                </Pressable>
              </View>
            </Fold>
          );
        })}
        <Fold title="自動組出的回覆（規則，只能看）" subtitle="存檔結果、錯誤代碼等依情況組出的回覆">
          <View style={{ gap: space.sm }}>
            {data.rules.map((r, i) => (
              <View key={r.title} style={{ flexDirection: "row", gap: space.xs }}>
                <AppText variant="callout" tone="muted">
                  {i + 1}.
                </AppText>
                <AppText variant="callout" style={{ flex: 1 }}>
                  <AppText variant="callout" style={{ fontWeight: "700" }}>
                    {r.title}：
                  </AppText>
                  {r.text}
                </AppText>
              </View>
            ))}
          </View>
        </Fold>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  input: { borderWidth: 1, borderRadius: radius.md, padding: space.sm, minHeight: 140, textAlignVertical: "top", fontSize: type.body.fontSize, lineHeight: type.body.lineHeight },
});
