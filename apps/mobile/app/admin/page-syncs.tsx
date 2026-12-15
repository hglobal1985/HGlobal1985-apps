import { useState } from "react";
import { StyleSheet, View } from "react-native";
import { canUseSuperPage } from "@/features/perm/access";
import { api, type CourseSummary } from "@/api/client";
import { confirmAsk } from "@/features/confirm";
import { EditSheet } from "@/features/course-edit/edit-sheet";
import { BlockPick, SyncAutoCard, SyncCardTitle } from "@/features/sync-auto";
import { useApi, useSession } from "@/state/session";
import { space } from "@/theme/tokens";
import { AppText, Button, Card, Chips, EmptyState, ErrorView, Field, LoadingView, Screen } from "@/ui";
import { flashText } from "@/ui/flash-notice";

type Sync = { id: string; label: string; url: string; courseId: string; courseTitle: string; blockId: string; blockTitle: string; lastSyncedAt: string | null; lastImported: number; lastTotal: number; lastNote: string };
type Data = { syncs: Sync[]; weekly: boolean };
type Result = { imported: number; total: number; note: string };

const when = (iso: string | null) => (iso ? new Date(iso).toLocaleString("zh-TW", { hour12: false }) : "還沒同步過");

/**
 * 設定 › 同步網頁檔案（杜杜龍 2026-12-08，超級管理員）：貼上一個公開網頁的網址（例如官方網站的「年度報告」頁），
 * 選要放進的教材卡與區塊，按「同步」就把那個網頁上的檔案（PDF、簡報、文件…）一個個加成教材——只存連結，點了開官方網站的檔案。
 * 加進來的教材會出現在那張卡的「附件」分頁；每週自動檢查一次（開關在最上面，和 YouTube 清單、雲端資料夾共用），官方有新檔案就自動加進來。
 */
export default function PageSyncsScreen() {
  const { member } = useSession();
  const isSuper = canUseSuperPage(member, "admin/page-syncs"); // 內建只有超級管理員；超級管理員可另外開放（功能權限模組）
  const list = useApi<Data>(isSuper ? "/admin/page-syncs" : null);
  const [adding, setAdding] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  if (!isSuper) return <Screen header={false}><EmptyState icon="lock-closed-outline" title="只有超級管理員可以設定" /></Screen>;
  if (!list.data) return <Screen header={false}>{list.error ? <ErrorView message={list.error} onRetry={list.reload} /> : <LoadingView />}</Screen>;
  const run = async (s: Sync) => {
    setBusyId(s.id);
    try {
      const r = await api<Result>("POST", `/admin/page-syncs/${s.id}/sync`);
      flashText(r.imported ? `已加入 ${r.imported} 個新檔案（網頁上共 ${r.total} 個）` : r.note || "沒有新的檔案");
      list.reload();
    } catch (e) {
      flashText((e as Error).message);
    } finally {
      setBusyId(null);
    }
  };
  const remove = async (s: Sync) => {
    // danger-ok: 只刪設定，已匯入的教材不受影響
    if (!(await confirmAsk("刪除同步設定", `確定刪除「${s.label || s.courseTitle}」的同步設定？已經加進去的教材不會被刪掉，只是之後不再自動檢查這個網頁。`, "刪除"))) return;
    try {
      await api("DELETE", `/admin/page-syncs/${s.id}`);
      list.reload();
    } catch (e) {
      flashText((e as Error).message);
    }
  };
  return (
    <Screen header={false}>
      <AppText variant="callout" tone="muted">
        貼上一個公開網頁的網址（例如官方網站的「年度報告」頁），按「同步」就把那個網頁上的檔案（PDF、簡報、文件…）一個個加成教材，放在那張卡的「附件」分頁。只存連結，點了會開官方網站的檔案；已經加過的不會重複。
      </AppText>
      <SyncAutoCard />
      <Button label="新增同步網頁" icon="add-circle-outline" onPress={() => setAdding(true)} fullWidth />
      {list.data.syncs.length ? (
        list.data.syncs.map((s, i, all) => (
          <Card key={s.id} style={{ gap: space.sm }}>
            <SyncCardTitle title={s.label || s.courseTitle} kind="page" ids={all.map((x) => x.id)} index={i} onMoved={list.reload} />
            <AppText variant="caption" tone="muted">{`放進：${s.courseTitle}${s.blockTitle ? `　›　${s.blockTitle}` : ""}`}</AppText>
            <AppText variant="caption" tone="muted" numberOfLines={2}>{s.url}</AppText>
            <AppText variant="callout" style={{ fontWeight: "700" }}>{s.lastSyncedAt ? `網頁上共 ${s.lastTotal} 個檔案，上次新增 ${s.lastImported} 個` : "還沒同步過"}</AppText>
            <AppText variant="caption" tone="muted">{`上次檢查：${when(s.lastSyncedAt)}`}</AppText>
            {s.lastNote ? <AppText variant="caption" tone="muted" numberOfLines={6}>{s.lastNote}</AppText> : null}
            <View style={styles.row}>
              <View style={{ flex: 1 }}><Button variant="cancel" label="刪除設定" onPress={() => void remove(s)} fullWidth /></View>
              <View style={{ flex: 1 }}><Button label="同步" icon="sync" loading={busyId === s.id} onPress={() => void run(s)} fullWidth /></View>
            </View>
          </Card>
        ))
      ) : (
        <EmptyState icon="globe-outline" title="還沒有同步網頁" body="按上面的「新增同步網頁」開始。" />
      )}
      {adding ? <AddSheet onClose={() => setAdding(false)} onDone={() => { setAdding(false); list.reload(); }} /> : null}
    </Screen>
  );
}

function AddSheet({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const cards = useApi<CourseSummary[]>("/admin/courses");
  const [url, setUrl] = useState("");
  const [label, setLabel] = useState("");
  const [courseId, setCourseId] = useState("");
  const [block, setBlock] = useState("");
  const [newBlock, setNewBlock] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const noChapter = (cards.data ?? []).filter((x) => x.isList);
  const submit = async () => {
    if (!/^https:\/\/\S+\.\S+/.test(url.trim())) return setError("請貼上網頁的網址（https:// 開頭）");
    if (!courseId) return setError("請選擇要放進的教材卡");
    setBusy(true);
    setError(null);
    try {
      const r = await api<Result>("POST", "/admin/page-syncs", { url: url.trim(), courseId, blockId: block, newBlock: block ? "" : newBlock.trim(), label: label.trim() });
      flashText(r.imported ? `已新增並加入 ${r.imported} 個檔案` : r.note || "已新增");
      onDone();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <EditSheet title="新增同步網頁" onClose={onClose} onSave={submit} saveLabel="新增並同步" dirty={!!(url.trim() || label.trim() || newBlock.trim() || courseId)} busy={busy} error={error}>
      <Field label="網頁網址" value={url} onChange={setUrl} placeholder="https://…（有檔案下載連結的那一頁）" />
      <Field label="名稱（自己看的，可不填）" value={label} onChange={setLabel} placeholder="例如：希望工場年度報告" />
      <Chips title="放進哪一張教材卡" label="放進哪一張教材卡（只列純教材卡）" options={noChapter.map((x) => ({ key: x.id, label: x.title }))} value={courseId} onChange={(v) => { setCourseId(v); setBlock(""); }} />
      <BlockPick courseId={courseId} value={block} onChange={setBlock} />
      {courseId && !block ? <Field label="或是新增一個區塊（可不填）" value={newBlock} onChange={setNewBlock} placeholder="例如：年度報告" /> : null}
      <AppText variant="caption" tone="muted">教材名稱會用檔名（自動去掉副檔名與結尾的上傳時間）。同名的教材視為同一份，不會重複加入。</AppText>
    </EditSheet>
  );
}

const styles = StyleSheet.create({ row: { flexDirection: "row", gap: space.sm } });
