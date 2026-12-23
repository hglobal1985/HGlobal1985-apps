import { useState } from "react";
import { StyleSheet, View } from "react-native";
import { canUseSuperPage } from "@/features/perm/access";
import { api, type CourseSummary } from "@/api/client";
import { confirmAsk, confirmDanger } from "@/features/confirm";
import { EditSheet } from "@/features/course-edit/edit-sheet";
import { BlockPick, SyncAutoCard, SyncCardTitle, SyncScheduleFields } from "@/features/sync-auto";
import { syncDaysLabel } from "@/api/client";
import { AppPlayerCheck, PlaylistUrlField, SyncNamingFields } from "@/features/admin-parts";
import { syncDone, TITLE_ONLY } from "@/features/course-edit/youtube-format";
import { useApi, useSession } from "@/state/session";
import { space } from "@/theme/tokens";
import { AppText, Button, Card, Chips, EmptyState, ErrorView, Field, LoadingView, NoticeBox, Screen } from "@/ui";
import { flashText } from "@/ui/flash-notice";

type Sync = { /** 新影片放進哪個區塊（空字串＝不放區塊，杜杜龍 2026-12-22）。 */ blockId?: string; blockTitle?: string; arabicNum?: number; appPlayer?: number; stripText?: string; includeText?: string; autoSync?: number; syncDays?: number; syncWeekday?: number; id: string; label: string; url: string; courseId: string; courseTitle: string; titlePrefix: string; titleFormat: string; sortMode: string; sortLocked: number; lastSyncedAt: string | null; lastImported: number; lastNote: string; /** 1＝依月份分課（銅章會議：每支影片放進當月那門課，沒有就照示範課程建一門）。 */ splitMonthly?: number };

const when = (iso: string | null) => (iso ? new Date(iso).toLocaleString("zh-TW", { hour12: false }) : "還沒同步過");

/**
 * 設定 › 同步影片清單（YouTube、乾淨世界，杜杜龍 2026-12-23 合併；原「同步 YouTube 清單」，杜杜龍 2026-11-20，超級管理員）：貼上播放清單網址、選要放進哪一張教材卡（或直接新建一張），
 * 之後清單有新影片，按該列的「同步」就會把新影片匯成教材（已經同步過的不重複）。每份清單各自有「命名規則」與「排序規則」，可在清單卡上修改；你手動調整過順序的卡會自動鎖定，同步不會重排。
 */
export default function YoutubeSyncsScreen() {
  const { member } = useSession();
  const isSuper = canUseSuperPage(member, "admin/youtube-syncs"); // 內建只有超級管理員；超級管理員可另外開放（功能權限模組）
  const list = useApi<{ syncs: Sync[]; keyReady: boolean; formatHelp: string; sortLabels: Record<string, string> }>(isSuper ? "/admin/youtube-syncs" : null);
  const [adding, setAdding] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [editing, setEditing] = useState<Sync | null>(null);
  if (!isSuper) return <Screen header={false}><EmptyState icon="lock-closed-outline" title="只有超級管理員可以設定" /></Screen>;
  if (!list.data) return <Screen header={false}>{list.error ? <ErrorView message={list.error} onRetry={list.reload} /> : <LoadingView />}</Screen>;
  const run = async (s: Sync) => {
    setBusyId(s.id);
    try {
      const r = await api<{ imported: number; skipped?: number; note: string }>("POST", `/admin/youtube-syncs/${s.id}/sync`);
      flashText(syncDone(r, "已同步"));
      list.reload();
    } catch (e) {
      flashText((e as Error).message);
    } finally {
      setBusyId(null);
    }
  };
  const renameAll = async (s: Sync) => {
    if (!(await confirmAsk("重新命名已匯入的教材", `依命名規則「${s.titleFormat}」，把「${s.courseTitle}」裡這份清單已匯入的教材全部改名？`, "改名"))) return;
    setBusyId(s.id);
    try {
      const r = await api<{ renamed: number; note: string }>("POST", `/admin/youtube-syncs/${s.id}/rename`);
      flashText(r.note);
    } catch (e) {
      flashText((e as Error).message);
    } finally {
      setBusyId(null);
    }
  };
  const remove = async (s: Sync) => {
    // danger-ok: 只刪設定，已匯入的教材不受影響
    if (!(await confirmAsk("刪除同步設定", `確定刪除「${s.label || s.courseTitle}」的同步設定？已經匯入的教材不會被刪掉。`, "刪除"))) return;
    try {
      await api("DELETE", `/admin/youtube-syncs/${s.id}`);
      list.reload();
    } catch (e) {
      flashText((e as Error).message);
    }
  };
  const removeAll = async (s: Sync) => {
    if (!(await confirmDanger("刪除清單與關聯教材", `會刪除「${s.label || s.courseTitle}」的同步設定，以及「${s.courseTitle}」裡來源是這個播放清單影片的所有教材（含學員的相關紀錄），無法復原。確定刪除？`, "全部刪除"))) return;
    setBusyId(s.id);
    try {
      const r = await api<{ deleted: number }>("POST", `/admin/youtube-syncs/${s.id}/delete-with-materials`);
      flashText(`已刪除清單與 ${r.deleted} 個教材`);
      list.reload();
    } catch (e) {
      flashText((e as Error).message);
    } finally {
      setBusyId(null);
    }
  };
  return (
    <Screen header={false}>
      <AppText variant="callout" tone="muted">
        貼上 YouTube 或乾淨世界播放清單的網址（系統自動判斷來源），之後清單有新影片，到這裡按「同步」就會自動加進教材卡。相同影片全站只會匯入一次：別的課程已經有的、同一支上傳兩次的，都會自動略過。
      </AppText>
      {!list.data.keyReady ? <NoticeBox tone="warning" text="尚未設定 YouTube 金鑰，目前只能同步乾淨世界的清單。" /> : null}
      <SyncAutoCard />
      <Button label="新增同步清單" icon="add-circle-outline" onPress={() => setAdding(true)} fullWidth />
      {list.data.syncs.length ? (
        list.data.syncs.map((s, i, all) => (
          <Card key={s.id} style={{ gap: space.sm }}>
            <SyncCardTitle title={s.label || s.courseTitle} kind="youtube" ids={all.map((x) => x.id)} index={i} onMoved={list.reload} />
            <AppText variant="caption" tone="muted">{s.splitMonthly ? `依月份分課：每支新影片放進當月那門課（沒有就照「${s.courseTitle}」的設定新建一門）` : `放進：${s.courseTitle}${s.blockTitle ? `　›　${s.blockTitle}` : ""}`}</AppText>
            <AppText variant="caption" tone="muted" numberOfLines={1}>{s.url}</AppText>
            <AppText variant="caption">{s.splitMonthly ? "命名規則：課程名稱＝系列名稱＋X年X月（依影片上傳月份）" : `命名規則：${s.titleFormat}`}</AppText>
            {s.splitMonthly ? null : <AppText variant="caption">{`排序規則：${list.data!.sortLabels[s.sortMode] ?? s.sortMode}`}</AppText>}
            <AppText variant="caption">{`自動同步：${s.autoSync === 0 ? "關閉（只手動同步）" : syncDaysLabel(s.syncDays ?? 7, s.syncWeekday ?? -1)}`}</AppText>
            {s.sortLocked ? <AppText variant="caption" tone="muted">已鎖定手動排序：你手動調整過這張卡的順序，同步不會重排你排好的，只會把新影片依日期插入正確位置。要恢復自動整張依日期排序，請按「修改規則」解除鎖定。</AppText> : null}
            <AppText variant="caption" tone="muted">{`上次同步：${when(s.lastSyncedAt)}${s.lastSyncedAt ? `（新增 ${s.lastImported} 支）` : ""}`}</AppText>
            {s.lastNote ? <AppText variant="caption" tone="muted" numberOfLines={6}>{s.lastNote}</AppText> : null}
            <View style={styles.row}>
              <View style={{ flex: 1 }}>
                <Button label="修改規則" variant="secondary" onPress={() => setEditing(s)} fullWidth />
              </View>
              <View style={{ flex: 1 }}>
                <Button label="依規則重新命名" variant="secondary" loading={busyId === s.id} disabled={!!s.splitMonthly} onPress={() => void renameAll(s)} fullWidth />
              </View>
            </View>
            <View style={styles.row}>
              <View style={{ flex: 1 }}>
                <Button variant="cancel" label="只刪除清單" onPress={() => void remove(s)} fullWidth />
              </View>
              <View style={{ flex: 1 }}>
                <Button label="同步" icon="sync" loading={busyId === s.id} onPress={() => void run(s)} fullWidth />
              </View>
            </View>
            <Button variant="cancel" label="刪除清單與關聯教材" loading={busyId === s.id} disabled={!!s.splitMonthly} onPress={() => void removeAll(s)} fullWidth />
            {s.splitMonthly ? <AppText variant="caption" tone="muted">依月份分課的清單：影片分散在每個月的課程，所以不能「依規則重新命名」或「刪除清單與關聯教材」（灰色）。</AppText> : null}
          </Card>
        ))
      ) : (
        <EmptyState icon="albums-outline" title="還沒有同步清單" body="按上面的「新增同步清單」開始。" />
      )}
      {editing ? <FormatSheet sync={editing} help={list.data.formatHelp} sortLabels={list.data.sortLabels} onClose={() => setEditing(null)} onDone={() => { setEditing(null); list.reload(); }} /> : null}
      {adding ? <AddSheet help={list.data.formatHelp} sortLabels={list.data.sortLabels} onClose={() => setAdding(false)} onDone={() => { setAdding(false); list.reload(); }} /> : null}
    </Screen>
  );
}

function FormatSheet({ sync, help, sortLabels, onClose, onDone }: { sync: Sync; help: string; sortLabels: Record<string, string>; onClose: () => void; onDone: () => void }) {
  const [fmt, setFmt] = useState(sync.titleFormat);
  const [block, setBlock] = useState(sync.blockId ?? "");
  const [strip, setStrip] = useState(sync.stripText ?? "");
  const [include, setInclude] = useState(sync.includeText ?? "");
  const [sortMode, setSortMode] = useState(sync.sortMode);
  const [unlock, setUnlock] = useState(false);
  const [appPlayer, setAppPlayer] = useState(sync.appPlayer !== 0);
  const [arabic, setArabic] = useState(sync.arabicNum === 1);
  const [auto, setAuto] = useState(sync.autoSync !== 0);
  const [days, setDays] = useState(sync.syncDays ?? 7);
  const [weekday, setWeekday] = useState(sync.syncWeekday ?? -1);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const submit = async () => {
    if (!fmt.trim()) return setError("請輸入命名規則");
    setBusy(true);
    setError(null);
    try {
      await api("PATCH", `/admin/youtube-syncs/${sync.id}`, { blockId: block, titleFormat: fmt.trim(), stripText: strip, includeText: include, sortMode, appPlayer, arabicNum: arabic, autoSync: auto, syncDays: days, syncWeekday: weekday, ...(unlock ? { unlock: true } : {}) });
      flashText("已儲存同步規則");
      onDone();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <EditSheet title="修改同步規則" onClose={onClose} onSave={submit} dirty={fmt.trim() !== sync.titleFormat || block !== (sync.blockId ?? "") || sortMode !== sync.sortMode || unlock || appPlayer !== (sync.appPlayer !== 0) || strip !== (sync.stripText ?? "") || include !== (sync.includeText ?? "") || auto !== (sync.autoSync !== 0) || days !== (sync.syncDays ?? 7) || weekday !== (sync.syncWeekday ?? -1) || arabic !== (sync.arabicNum === 1)} busy={busy} error={error}>
      {/* 依月份分課的清單放進每個月的課，沒有區塊可選：保留位置、灰色不能按 */}
      <View style={sync.splitMonthly ? { opacity: 0.45 } : null} pointerEvents={sync.splitMonthly ? "none" : "auto"}>
        <BlockPick courseId={sync.courseId} value={block} onChange={setBlock} />
      </View>
      <AppText variant="caption" tone="muted">{sync.splitMonthly ? "依月份分課的清單會放進當月那門課，不能指定區塊。" : "之後同步進來的新影片會放進這個區塊；已經匯入的不會移動。"}</AppText>
      <SyncNamingFields url={sync.url} courseId={sync.courseId} format={fmt} setFormat={setFmt} strip={strip} setStrip={setStrip} include={include} setInclude={setInclude} arabic={arabic} setArabic={setArabic} help={help} />
      <AppText variant="caption" tone="muted">{"範例：「{年}年{月}月{日}日 王老師小線對焦」→「2026年3月14日 王老師小線對焦」。按「同步」時，已匯入的舊教材名稱也會一起更新（也可單獨按「依規則重新命名」）。"}</AppText>
      <AppPlayerCheck value={appPlayer} onChange={setAppPlayer} />
      <SyncScheduleFields auto={auto} setAuto={setAuto} days={days} setDays={setDays} weekday={weekday} setWeekday={setWeekday} />
      <Chips title="排序規則" label="排序規則" options={Object.entries(sortLabels).map(([key, label]) => ({ key, label }))} value={sortMode} onChange={setSortMode} />
      <AppText variant="caption" tone="muted">你在課程頁手動調整過這張卡的順序，系統會自動「鎖定手動排序」：之後同步不會重排你排好的：「依日期」規則會把新影片依日期插入正確位置；選「放最上面／最後面」就照選的放。</AppText>
      {sync.sortLocked ? <Chips title="手動排序鎖定" label="手動排序鎖定" options={[{ key: "keep", label: "維持鎖定（保留我排好的）" }, { key: "unlock", label: "解除鎖定（恢復自動排序）" }]} value={unlock ? "unlock" : "keep"} onChange={(v) => setUnlock(v === "unlock")} /> : null}
    </EditSheet>
  );
}

function AddSheet({ help, sortLabels, onClose, onDone }: { help: string; sortLabels: Record<string, string>; onClose: () => void; onDone: () => void }) {
  const [sortMode, setSortMode] = useState("date_desc");
  const [appPlayer, setAppPlayer] = useState(true);
  const cards = useApi<CourseSummary[]>("/admin/courses");
  const [url, setUrl] = useState("");
  const [mode, setMode] = useState<"new" | "old">("new");
  const [newTitle, setNewTitle] = useState("");
  const [courseId, setCourseId] = useState("");
  const [block, setBlock] = useState("");
  const [prefix, setPrefix] = useState("");
  const [format, setFormat] = useState(TITLE_ONLY); // 預設勾選「教材名稱＝影片名稱」（杜杜龍 2026-11-23）
  const [strip, setStrip] = useState("");
  const [include, setInclude] = useState("");
  const [arabic, setArabic] = useState(false);
  const [auto, setAuto] = useState(true);
  const [days, setDays] = useState(7);
  const [weekday, setWeekday] = useState(-1);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const noChapter = (cards.data ?? []).filter((x) => x.isList);
  const submit = async () => {
    if (!url.trim()) return setError("請貼上播放清單網址");
    if (mode === "new" && !newTitle.trim()) return setError("請輸入新教材卡的名稱");
    if (mode === "old" && !courseId) return setError("請選擇要放進的教材卡");
    setBusy(true);
    setError(null);
    try {
      await api("POST", "/admin/youtube-syncs", { url: url.trim(), ...(mode === "new" ? { newCardTitle: newTitle.trim() } : { courseId, blockId: block }), titlePrefix: prefix.trim() || (mode === "new" ? newTitle.trim() : ""), ...(format.trim() ? { titleFormat: format.trim() } : {}), stripText: strip, includeText: include, sortMode, appPlayer, arabicNum: arabic, autoSync: auto, syncDays: days, syncWeekday: weekday });
      flashText("已新增，按「同步」就會匯入影片");
      onDone();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <EditSheet title="新增同步清單" onClose={onClose} onSave={submit} saveLabel="新增" dirty={!!url.trim()} busy={busy} error={error}>
      <PlaylistUrlField value={url} onChange={setUrl} />
      <Chips label="放進哪一張教材卡" options={[{ key: "new", label: "新建一張教材卡" }, { key: "old", label: "放進現有的教材卡" }]} value={mode} onChange={(v) => setMode(v as "new" | "old")} />
      {mode === "new" ? (
        <Field label="新教材卡的名稱" value={newTitle} onChange={setNewTitle} placeholder="例如：會長翡翠鑽石會議" />
      ) : (
        <>
          <Chips label="現有的教材卡（只列純教材卡）" options={noChapter.map((x) => ({ key: x.id, label: x.title }))} value={courseId} onChange={(v) => { setCourseId(v); setBlock(""); }} />
          <BlockPick courseId={courseId} value={block} onChange={setBlock} />
        </>
      )}
      <Field label="教材名稱（選填，預設同教材卡名稱）" value={prefix} onChange={setPrefix} placeholder="例如：會長翡翠鑽石會議" />
      <SyncNamingFields url={url} courseId={mode === "old" ? courseId : undefined} prefix={prefix.trim() || (mode === "new" ? newTitle.trim() : "")} format={format} setFormat={setFormat} strip={strip} setStrip={setStrip} include={include} setInclude={setInclude} arabic={arabic} setArabic={setArabic} help={help} />
      <Chips title="排序規則" label="排序規則" options={Object.entries(sortLabels).map(([key, label]) => ({ key, label }))} value={sortMode} onChange={setSortMode} />
      <AppPlayerCheck value={appPlayer} onChange={setAppPlayer} />
      <SyncScheduleFields auto={auto} setAuto={setAuto} days={days} setDays={setDays} weekday={weekday} setWeekday={setWeekday} />
    </EditSheet>
  );
}

const styles = StyleSheet.create({ row: { flexDirection: "row", gap: space.sm } });
