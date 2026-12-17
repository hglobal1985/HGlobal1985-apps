import { useMemo, useState } from "react";
import { StyleSheet, View } from "react-native";
import { api, GLOSSARY_KIND_LABEL, GLOSSARY_KINDS, type GlossaryEntry, type GlossaryKind } from "@/api/client";
import { EditSheet } from "@/features/course-edit/edit-sheet";
import { canUseSuperPage } from "@/features/perm/access";
import { useApi, useSession } from "@/state/session";
import { useTheme } from "@/theme/theme";
import { space } from "@/theme/tokens";
import { AppText, Button, Card, Check, Chips, EmptyState, ErrorView, Field, LoadingView, NoticeBox, Screen, Section } from "@/ui";
import { flashText } from "@/ui/flash-notice";

type Form = { id: string; term: string; kind: GlossaryKind; aliases: string; hint: boolean; note: string };
const KIND_OPTIONS = GLOSSARY_KINDS.map((k) => ({ key: k, label: GLOSSARY_KIND_LABEL[k] }));
const FILTERS: { key: GlossaryKind | "all"; label: string }[] = [{ key: "all", label: "全部" }, ...KIND_OPTIONS];
const blank = (kind: GlossaryKind): Form => ({ id: "", term: "", kind, aliases: "", hint: true, note: "" });
const sig = (f: Form) => JSON.stringify([f.term, f.kind, f.aliases, f.hint, f.note]);

/**
 * 逐字稿詞庫（杜杜龍 2026-12-17）：專有名詞的標準寫法與常見錯字。逐字稿與字幕顯示時自動換成標準寫法，
 * 新增詞條後所有已經轉好的逐字稿馬上套用（不重新辨識、不花錢）。規則見 docs/rules/media-transcribe.md「逐字稿詞庫」。
 */
export default function GlossaryScreen() {
  const { c } = useTheme();
  const { member } = useSession();
  const ok = canUseSuperPage(member, "admin/glossary");
  const { data, error, reload } = useApi<{ entries: GlossaryEntry[] }>(ok ? "/admin/glossary" : null);
  const [kind, setKind] = useState<GlossaryKind | "all">("all");
  const [q, setQ] = useState("");
  const [form, setForm] = useState<Form | null>(null);
  const [orig, setOrig] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [bulk, setBulk] = useState("");
  const [bulkKind, setBulkKind] = useState<GlossaryKind>("product");
  const [sample, setSample] = useState("");
  const [fixed, setFixed] = useState<string | null>(null);
  const list = useMemo(() => {
    const key = q.trim().toLowerCase();
    return (data?.entries ?? []).filter((e) => (kind === "all" || e.kind === kind) && (!key || [e.term, ...e.aliases].some((x) => x.toLowerCase().includes(key))));
  }, [data, kind, q]);
  if (!ok) return <Screen header={false}><EmptyState icon="lock-closed-outline" title="只有超級管理員可以編輯" /></Screen>;
  if (!data) return <Screen header={false}>{error ? <ErrorView message={error} onRetry={reload} /> : <LoadingView />}</Screen>;

  const open = (f: Form) => (setErr(null), setOrig(sig(f)), setForm(f));
  const run = async (fn: () => Promise<unknown>, done?: string) => {
    setBusy(true);
    setErr(null);
    try {
      await fn();
      reload();
      if (done) flashText(done);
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
    const body = { term: form.term, kind: form.kind, aliases: form.aliases, hint: form.hint, note: form.note };
    if (await run(() => (form.id ? api("PUT", `/admin/glossary/${form.id}`, body) : api("POST", "/admin/glossary", body)), "已儲存")) setForm(null);
  };
  const total = data.entries.length;
  const hints = data.entries.filter((e) => e.hint).length;

  return (
    <Screen header={false}>
      <NoticeBox text={`AI 把專有名詞、人名聽錯時，在這裡登記「標準寫法」和「常見錯字」。逐字稿與字幕顯示時會自動換成標準寫法；新增詞條後，所有已經轉好的逐字稿馬上套用，不必重新辨識、不花錢。原始辨識文字永久保留。目前 ${total} 個詞，其中 ${hints} 個會在辨識前提示 AI。`} />
      <Button label="新增一個詞" icon="add-circle-outline" onPress={() => open(blank(kind === "all" ? "product" : kind))} fullWidth />
      {err && !form ? <NoticeBox tone="danger" text={err} /> : null}

      <Section fold title="整批貼上">
        <Card>
          <AppText style={{ color: c.textMuted }}>一行一個詞，格式「標準寫法=錯字1、錯字2」。沒有錯字就只寫標準寫法（只用來提示 AI）。已經有的詞會把錯字加進去。</AppText>
          <Chips title="這一批的分類" options={KIND_OPTIONS} value={bulkKind} onChange={setBulkKind} />
          <Field label="詞庫內容" value={bulk} onChange={setBulk} multiline placeholder={"紐崔萊=牛翠萊、紐翠萊\n益之源=易之源"} />
          <Button label="匯入" icon="cloud-upload-outline" disabled={busy || !bulk.trim()} onPress={async () => void ((await run(() => api("POST", "/admin/glossary/import", { text: bulk, kind: bulkKind }), "已匯入")) && setBulk(""))} fullWidth />
        </Card>
      </Section>

      <Section fold title="試試看">
        <Card>
          <AppText style={{ color: c.textMuted }}>貼一段逐字稿，看詞庫會把它改成什麼。</AppText>
          <Field label="原本的文字" value={sample} onChange={(v) => (setSample(v), setFixed(null))} multiline />
          <Button variant="secondary" label="套用詞庫" icon="color-wand-outline" disabled={busy || !sample.trim()} onPress={async () => { setBusy(true); try { setFixed((await api<{ text: string }>("POST", "/admin/glossary/try", { text: sample })).text); } catch (e) { setErr((e as Error).message); } finally { setBusy(false); } }} fullWidth />
          {fixed !== null ? <AppText selectable>{fixed === sample ? "（沒有需要修改的字）" : fixed}</AppText> : null}
        </Card>
      </Section>

      <Chips title="分類" options={FILTERS} value={kind} onChange={setKind} perm="glossary-kind" />
      <Field label="搜尋" value={q} onChange={setQ} placeholder="標準寫法或錯字" />
      {list.length === 0 ? <EmptyState icon="book-outline" title={total ? "沒有符合的詞" : "詞庫還是空的"} /> : null}
      {list.map((e) => (
        <Card key={e.id}>
          <View style={styles.head}>
            <AppText style={styles.term}>{e.term}</AppText>
            <AppText style={{ color: c.textMuted }}>{GLOSSARY_KIND_LABEL[e.kind]}{e.hint ? " · 提示 AI" : ""}</AppText>
          </View>
          <AppText style={{ color: e.aliases.length ? c.text : c.textMuted }}>{e.aliases.length ? `錯字：${e.aliases.join("、")}` : "還沒有登記錯字"}</AppText>
          {e.note ? <AppText style={{ color: c.textMuted }}>{e.note}</AppText> : null}
          <View style={styles.row}>
            <Button variant="secondary" label="編輯" disabled={busy} onPress={() => open({ id: e.id, term: e.term, kind: e.kind, aliases: e.aliases.join("、"), hint: e.hint, note: e.note })} />
            <Button variant="danger" label="刪除" disabled={busy} onPress={() => void run(() => api("DELETE", `/admin/glossary/${e.id}`), "已刪除")} />
          </View>
        </Card>
      ))}

      {form ? (
        <EditSheet title={form.id ? "修改詞條" : "新增詞條"} onClose={() => setForm(null)} onSave={save} dirty={sig(form) !== orig && !!form.term.trim()} busy={busy} error={err ?? undefined}>
          <Field label="標準寫法" value={form.term} onChange={(v) => setForm({ ...form, term: v })} placeholder="例如：紐崔萊" />
          <Chips title="分類" options={KIND_OPTIONS} value={form.kind} onChange={(v) => setForm({ ...form, kind: v })} />
          <Field label="常見錯字" value={form.aliases} onChange={(v) => setForm({ ...form, aliases: v })} multiline placeholder="用頓號或逗號分開，例如：牛翠萊、紐翠萊" hint="中文至少兩個字；只有一個字的不會替換，避免亂改。" />
          <Check label="辨識前提示 AI（最常講的詞才勾，提示有字數上限）" value={form.hint} onChange={(v) => setForm({ ...form, hint: v })} />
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
