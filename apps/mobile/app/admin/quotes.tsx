import { useState } from "react";
import { StyleSheet, View } from "react-native";
import { canUseSuperPage } from "@/features/perm/access";
import { api } from "@/api/client";
import { useApi, useSession } from "@/state/session";
import { AppText, Button, Card, EmptyState, ErrorView, Field, LoadingView, NoticeBox, Screen, Section } from "@/ui";

type Quote = { id: string; text: string };

/** 最高管理員（超級管理員）：編輯學習金句。分享連結時 LINE 預覽卡的說明文字會隨機抽一則（og.ts）；首頁已不再顯示（杜杜龍 2026-12-15）。 */
export default function QuotesScreen() {
  const { member } = useSession();
  const ok = canUseSuperPage(member, "admin/quotes");
  const { data, error, reload } = useApi<Quote[]>(ok ? "/admin/quotes" : null);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [editing, setEditing] = useState<{ id: string; text: string } | null>(null);
  if (!ok) return <Screen header={false}><EmptyState icon="lock-closed-outline" title="只有超級管理員可以編輯" /></Screen>;
  if (!data) return <Screen header={false}>{error ? <ErrorView message={error} onRetry={reload} /> : <LoadingView />}</Screen>;
  const run = async (fn: () => Promise<unknown>) => {
    setBusy(true);
    setMsg(null);
    try {
      await fn();
      reload();
    } catch (e) {
      setMsg((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Screen header={false}>
      <NoticeBox text="分享連結到 LINE 時，預覽卡的說明文字會隨機抽一則金句（設定 › 分享預設值可以開關）。首頁已不再顯示金句。每則最多 120 字。" />
      <Section fold title="新增金句">
        <Card>
          <Field label="金句內容" value={text} onChange={setText} multiline />
          <Button label="新增" icon="add-circle-outline" disabled={busy || !text.trim()} onPress={() => run(async () => { await api("POST", "/admin/quotes", { text }); setText(""); })} fullWidth />
        </Card>
      </Section>
      {msg ? <NoticeBox tone="danger" text={msg} /> : null}
      <Section fold title={`所有金句（${data.length}）`}>
        {data.map((q) => (
          <Card key={q.id}>
            {editing?.id === q.id ? (
              <>
                <Field label="金句內容" value={editing.text} onChange={(v) => setEditing({ id: q.id, text: v })} multiline />
                <View style={styles.row}>
                  <Button variant="cancel" label="取消" onPress={() => setEditing(null)} />
                  <Button label="儲存" disabled={busy || !editing.text.trim()} onPress={() => run(async () => { await api("PATCH", `/admin/quotes/${q.id}`, { text: editing.text }); setEditing(null); })} />
                </View>
              </>
            ) : (
              <>
                <AppText>{q.text}</AppText>
                <View style={styles.row}>
                  <Button variant="secondary" label="編輯" disabled={busy} onPress={() => setEditing({ id: q.id, text: q.text })} />
                  <Button variant="danger" label="刪除" disabled={busy} onPress={() => run(() => api("DELETE", `/admin/quotes/${q.id}`))} />
                </View>
              </>
            )}
          </Card>
        ))}
      </Section>
    </Screen>
  );
}

const styles = StyleSheet.create({ row: { flexDirection: "row", flexWrap: "wrap", gap: 8 } });
