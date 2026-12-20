import { useMemo, useState } from "react";
import { StyleSheet, View } from "react-native";
import { api, GLOSSARY_KIND_LABEL, GLOSSARY_KINDS, type GlossaryEntry, type GlossaryKind } from "@/api/client";
import { EditSheet } from "@/features/course-edit/edit-sheet";
import { useApi, useSession } from "@/state/session";
import { useTheme } from "@/theme/theme";
import { space } from "@/theme/tokens";
import { AppText, Button, Card, Chips, EmptyState, ErrorView, Field, LoadingView, NoticeBox, Screen } from "@/ui";
import { flashText } from "@/ui/flash-notice";

type Form = { id: string; term: string; kind: GlossaryKind; aliases: string; note: string };
const KIND_OPTIONS = GLOSSARY_KINDS.map((k) => ({ key: k, label: GLOSSARY_KIND_LABEL[k] }));
const blank = (): Form => ({ id: "", term: "", kind: "other", aliases: "", note: "" });
const sig = (f: Form) => JSON.stringify([f.term, f.kind, f.aliases, f.note]);

/**
 * 我的關鍵字庫（杜杜龍 2026-12-20）：每位會員自己的逐字稿關鍵字庫，只有本人看得到、改得到、刪得掉。
 * 改自己上傳檔案的逐字稿時，AI 學到的詞立即自動加進來；只套用在自己上傳的檔案。
 * 要進全網共用詞庫，仍要管理員在「逐字稿改錯字審核」手動採用。規則見 docs/rules/media-transcribe.md「我的關鍵字庫」。
 */
export default function MyGlossaryScreen() {
  const { c } = useTheme();
  const { member } = useSession();
  const { data, error, reload } = useApi<{ entries: GlossaryEntry[] }>(member ? "/my/glossary" : null);
  const [q, setQ] = useState("");
  const [form, setForm] = useState<Form | null>(null);
  const [orig, setOrig] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const list = useMemo(() => {
    const key = q.trim().toLowerCase();
    return (data?.entries ?? []).filter((e) => !key || [e.term, ...e.aliases].some((x) => x.toLowerCase().includes(key)));
  }, [data, q]);
  if (!member) return <Screen header={false}><EmptyState icon="lock-closed-outline" title="登入後才有自己的關鍵字庫" /></Screen>;
  if (!data) return <Screen header={false}>{error ? <ErrorView message={error} onRetry={reload} /> : <LoadingView />}</Screen>;

  const open = (f: Form) => (setErr(null), setOrig(sig(f)), setForm(f));
  const run = async (fn: () => Promise<unknown>, done: string) => {
    setBusy(true);
    setErr(null);
    try {
      await fn();
      reload();
      flashText(done);
      return true;
    } catch (e) {
      setErr((e as Error).message);
      return false;
    } finally {
      setBusy(false);
    }
  };
  const save = async () => {
    if (!form) return;
    const body = { term: form.term, kind: form.kind, aliases: form.aliases, note: form.note };
    if (await run(() => (form.id ? api("PUT", `/my/glossary/${form.id}`, body) : api("POST", "/my/glossary", body)), "已儲存")) setForm(null);
  };

  return (
    <Screen header={false}>
      <NoticeBox text={`這是你自己的關鍵字庫，只有你看得到。你改自己上傳檔案的逐字稿時，AI 學到的「錯字→正確寫法」會自動加進來，之後你上傳的檔案逐字稿和字幕都會自動改成正確寫法。這些詞也會送給管理員審核，通過後才會套用到全網共用的關鍵字庫。目前 ${data.entries.length} 個詞。`} />
      <Button label="新增一個詞" icon="add-circle-outline" onPress={() => open(blank())} fullWidth />
      {err && !form ? <NoticeBox tone="danger" text={err} /> : null}
      <Field label="搜尋" value={q} onChange={setQ} placeholder="正確寫法或錯字" />
      {list.length === 0 ? <EmptyState icon="book-outline" title={data.entries.length ? "沒有符合的詞" : "你的關鍵字庫還是空的"} body={data.entries.length ? undefined : "改自己逐字稿的錯字後，學到的詞會自動出現在這裡"} /> : null}
      {list.map((e) => (
        <Card key={e.id}>
          <View style={styles.head}>
            <AppText style={styles.term}>{e.term}</AppText>
            <AppText style={{ color: c.textMuted }}>{GLOSSARY_KIND_LABEL[e.kind]}</AppText>
          </View>
          <AppText style={{ color: e.aliases.length ? c.text : c.textMuted }}>{e.aliases.length ? `錯字：${e.aliases.join("、")}` : "還沒有登記錯字"}</AppText>
          {e.note ? <AppText style={{ color: c.textMuted }}>{e.note}</AppText> : null}
          <View style={styles.row}>
            <Button variant="secondary" label="編輯" disabled={busy} onPress={() => open({ id: e.id, term: e.term, kind: e.kind, aliases: e.aliases.join("、"), note: e.note })} />
            <Button variant="danger" label="刪除" disabled={busy} onPress={() => void run(() => api("DELETE", `/my/glossary/${e.id}`), "已刪除")} />
          </View>
        </Card>
      ))}

      {form ? (
        <EditSheet title={form.id ? "修改關鍵字" : "新增關鍵字"} onClose={() => setForm(null)} onSave={save} dirty={sig(form) !== orig && !!form.term.trim()} busy={busy} error={err ?? undefined}>
          <Field label="正確寫法" value={form.term} onChange={(v) => setForm({ ...form, term: v })} placeholder="例如：紐崔萊" />
          <Chips title="分類" options={KIND_OPTIONS} value={form.kind} onChange={(v) => setForm({ ...form, kind: v })} />
          <Field label="常見錯字" value={form.aliases} onChange={(v) => setForm({ ...form, aliases: v })} multiline placeholder="用頓號或逗號分開，例如：牛翠萊、紐翠萊" hint="中文至少兩個字；只有一個字的不會替換，避免亂改。" />
          <Field label="備註" value={form.note} onChange={(v) => setForm({ ...form, note: v })} />
        </EditSheet>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  head: { flexDirection: "row", alignItems: "baseline", justifyContent: "space-between", gap: space.sm },
  term: { fontSize: 18, fontWeight: "700", flexShrink: 1 },
  row: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
});
