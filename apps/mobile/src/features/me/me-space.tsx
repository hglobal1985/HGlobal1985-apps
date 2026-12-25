import { router } from "expo-router";
import { useEffect, useState } from "react";
import { Image, Pressable, StyleSheet, TextInput, View } from "react-native";
import { api, resolveUrl, STORAGE_STALE_DAYS, STORAGE_TRASH_DAYS, LOCKER_KIND_LABEL, type CoverMediaItem, type FileItem, type FileTrashRow, type ImageTrashItem, type LockerSearch, type StorageItemBrief, type StorageOverview } from "@/api/client";
import { EdmLightbox } from "@/features/courses/lightbox";
import { confirmDanger } from "@/features/confirm";
import { bytesText } from "@/features/locker/locker-util";
import { isSuperAdmin } from "@/lib/roles";
import { NO_AUTOFILL } from "@/lib/no-autofill";
import { useApi, useSession } from "@/state/session";
import { useTheme } from "@/theme/theme";
import { minTouch, radius, space } from "@/theme/tokens";
import { AppText, Button, EmptyState, Fold, Icon, LoadingLadybug, SheetRow } from "@/ui";
import { flashText } from "@/ui/flash-notice";

/**
 * 「我的空間」（杜杜龍 2026-12-20 檔案儲存統一第四、五、六項）：「我」頁的一格。
 * ① 統一搜尋：一個搜尋框同時找「我的雲頻道（含看得到的別人的）、檔案下載、相簿」，檔名、照片文字、文件內容、逐字稿都找得到；權限照各自原本的規則。
 * ② 空間總覽：用了多少、還剩多少、各種類各佔多少；同一份內容傳了好幾次的、90 天以上沒人打開過的。
 * ③ 回收桶：雲頻道刪掉的先放這裡 30 天，可以救回；永久刪除要打字 ok。
 * ④ 超級管理員另外看：雲頻道舊檔搬家進度、封面圖片同內容只存一份的整理結果、圖片回收桶。
 */
export function SpacePanel() {
  const { member } = useSession();
  const [q, setQ] = useState("");
  const overview = useApi<StorageOverview>(member ? "/storage/overview" : null);
  const trash = useApi<{ rows: FileTrashRow[] }>(member ? "/storage/trash" : null);
  const reload = () => (overview.reload(), trash.reload());
  if (!member) return null;
  return (
    <View style={{ gap: space.sm }}>
      <SearchBar value={q} onChange={setQ} />
      {q.trim().length >= 2 ? (
        <SearchResults q={q.trim()} owner={member.sub} />
      ) : (
        <>
          {overview.data ? <Overview o={overview.data} /> : <LoadingLadybug />}
          <TrashFold rows={trash.data?.rows} onChanged={reload} />
          {isSuperAdmin(member) && overview.data?.admin ? <AdminFold o={overview.data} onChanged={reload} /> : null}
        </>
      )}
    </View>
  );
}

function SearchBar({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const { c } = useTheme();
  return (
    <View style={[styles.search, { borderColor: c.accent, backgroundColor: c.surface }]}>
      <Icon name="search" size={20} color={c.textMuted} />
      <TextInput {...NO_AUTOFILL} value={value} onChangeText={onChange} placeholder="搜尋雲頻道、課程檔案、相簿（含照片文字、逐字稿）" placeholderTextColor={c.textMuted} style={[styles.searchInput, { color: c.text }]} returnKeyType="search" accessibilityLabel="統一搜尋" />
      {value ? (
        <Pressable accessibilityRole="button" accessibilityLabel="清除搜尋" onPress={() => onChange("")} hitSlop={10}>
          <Icon name="close-circle" size={20} color={c.textMuted} />
        </Pressable>
      ) : null}
    </View>
  );
}

type Found = { locker: LockerSearch["items"]; files: FileItem[]; albums: (CoverMediaItem & { folderTitle?: string })[] } | null;
function SearchResults({ q, owner }: { q: string; owner: string }) {
  const [found, setFound] = useState<Found>(null);
  const [zoom, setZoom] = useState<number | null>(null);
  useEffect(() => {
    let alive = true;
    setFound(null);
    const t = setTimeout(() => {
      const e = encodeURIComponent(q);
      // 三個原本就照權限過濾的搜尋同時查；哪一個失敗（例如還沒開通雲頻道）就當作沒有結果。
      void Promise.all([
        api<LockerSearch>("GET", `/locker/search?owner=${encodeURIComponent(owner)}&scope=all&q=${e}`).then((r) => r.items).catch(() => []),
        api<{ items: FileItem[] }>("GET", `/files/list?q=${e}`).then((r) => r.items).catch(() => []),
        api<{ items: (CoverMediaItem & { folderTitle?: string })[] }>("GET", `/albums/search?q=${e}`).then((r) => r.items).catch(() => []),
      ]).then(([locker, files, albums]) => alive && setFound({ locker, files, albums }));
    }, 400);
    return () => ((alive = false), clearTimeout(t));
  }, [q, owner]);
  if (!found) return <LoadingLadybug />;
  const none = !found.locker.length && !found.files.length && !found.albums.length;
  if (none) return <EmptyState icon="search" title="找不到" body={`雲頻道、課程檔案、相簿都沒有符合「${q}」的內容`} />;
  const imgs = found.albums.filter((a) => a.kind === "image");
  return (
    <View style={{ gap: space.sm }}>
      {found.locker.length ? (
        <Fold title="雲頻道" subtitle={`${found.locker.length} 個`} defaultOpen>
          {found.locker.slice(0, 50).map((it) => (
            <SheetRow key={it.id} fitTitle title={it.name} subtitle={[it.ownerName, it.folderName, it.snippet].filter(Boolean).join("・")} leading={<Thumb uri={it.thumbUrl} />} onPress={() => router.push(`/f/${it.id}` as never)} />
          ))}
        </Fold>
      ) : null}
      {found.files.length ? (
        <Fold title="檔案下載" subtitle={`${found.files.length} 個`} defaultOpen>
          {found.files.slice(0, 50).map((it) => (
            <SheetRow key={it.id} fitTitle title={it.name} subtitle={bytesText(it.bytes)} leading={<Thumb uri={it.thumbUrl} />} onPress={() => router.push(`/f/${it.id}` as never)} />
          ))}
        </Fold>
      ) : null}
      {imgs.length ? (
        <Fold title="相簿" subtitle={`${imgs.length} 張`} defaultOpen>
          <View style={styles.grid}>
            {imgs.slice(0, 60).map((a, i) => (
              <Pressable key={a.id} accessibilityRole="imagebutton" accessibilityLabel={a.folderTitle ?? "相簿照片"} onPress={() => setZoom(i)} style={styles.cell}>
                <Image source={{ uri: resolveUrl(a.url) }} style={styles.cellImg} resizeMode="cover" />
              </Pressable>
            ))}
          </View>
        </Fold>
      ) : null}
      {zoom !== null && imgs[zoom] ? <EdmLightbox uri={resolveUrl(imgs[zoom].url)} title={imgs[zoom].folderTitle ?? "相簿"} items={imgs.slice(0, 60).map((a) => ({ uri: resolveUrl(a.url), title: a.folderTitle ?? "相簿", id: a.id }))} index={zoom} onClose={() => setZoom(null)} /> : null}
    </View>
  );
}

function Thumb({ uri }: { uri: string | null | undefined }) {
  const { c } = useTheme();
  return uri ? <Image source={{ uri: resolveUrl(uri) }} style={styles.thumb} /> : <View style={[styles.thumb, { backgroundColor: c.border, alignItems: "center", justifyContent: "center" }]}><Icon name="document-outline" size={18} color={c.textMuted} /></View>;
}

function Overview({ o }: { o: StorageOverview }) {
  const { c } = useTheme();
  const known = !o.quotaUnsure && o.quota > 0; // 總容量暫時查不到時不畫容量條，才不會誤顯示成快滿了
  const pct = known ? Math.min(1, o.used / o.quota) : 0;
  const open = (it: StorageItemBrief) => router.push(`/f/${it.id}` as never);
  return (
    <View style={{ gap: space.sm }}>
      <View style={[styles.card, { borderColor: c.border, backgroundColor: c.surface }]}>
        <AppText variant="body" style={{ fontWeight: "700" }}>
          已用 {bytesText(o.used)}
          {o.quotaUnsure ? "（總容量暫時查不到，稍後再看）" : o.quota > 0 ? ` ／ ${bytesText(o.quota)}（還剩 ${bytesText(Math.max(0, o.quota - o.used))}）` : "（容量不限）"}
        </AppText>
        {known ? (
          <View style={[styles.bar, { backgroundColor: c.border }]}>
            <View style={{ width: `${Math.round(pct * 100)}%`, height: "100%", borderRadius: 6, backgroundColor: pct > 0.9 ? c.danger : c.accent }} />
          </View>
        ) : null}
        <View style={styles.kinds}>
          {o.byKind.map((k) => (
            <AppText key={k.kind} variant="caption" tone="muted">
              {LOCKER_KIND_LABEL[k.kind]} {k.count} 個{k.bytes ? `・${bytesText(k.bytes)}` : ""}
            </AppText>
          ))}
        </View>
      </View>
      <Fold title="重複的檔案" subtitle={o.dups.length ? `${o.dups.length} 組，刪掉多的可省 ${bytesText(o.dupBytes)}` : "沒有"}>
        {o.dups.length ? (
          o.dups.map((g, i) => (
            <View key={i} style={{ gap: 2 }}>
              <AppText variant="caption" tone="muted">同一份內容傳了 {g.items.length} 次（每份 {bytesText(g.bytes)}）</AppText>
              {g.items.map((it) => (
                <SheetRow key={it.id} fitTitle title={it.name} subtitle={it.createdAt.slice(0, 10)} onPress={() => open(it)} />
              ))}
            </View>
          ))
        ) : (
          <AppText variant="caption" tone="muted">你的雲頻道沒有內容一模一樣的檔案。</AppText>
        )}
      </Fold>
      <Fold title="很久沒人打開" subtitle={o.stale.length ? `${STORAGE_STALE_DAYS} 天以上沒人打開過，共 ${bytesText(o.staleBytes)}` : "沒有"}>
        {o.stale.length ? (
          o.stale.map((it) => <SheetRow key={it.id} fitTitle title={it.name} subtitle={`${it.createdAt.slice(0, 10)}・${bytesText(it.bytes)}`} onPress={() => open(it)} />)
        ) : (
          <AppText variant="caption" tone="muted">每個檔案在 {STORAGE_STALE_DAYS} 天內都有人打開過。</AppText>
        )}
      </Fold>
    </View>
  );
}

function TrashFold({ rows, onChanged }: { rows: FileTrashRow[] | undefined; onChanged: () => void }) {
  const [busy, setBusy] = useState(false);
  const run = async (path: string, ids: string[], ok: string) => {
    setBusy(true);
    try {
      const r = await api<{ count: number }>("POST", path, { ids });
      flashText(`${ok} ${r.count} 個`);
      onChanged();
    } catch {
      flashText("沒有成功，請再試一次");
    } finally {
      setBusy(false);
    }
  };
  const purge = async (r: FileTrashRow) => {
    if (await confirmDanger("永久刪除", `「${r.name}」永久刪除後就救不回來了。`, "永久刪除")) void run("/storage/trash/purge", [r.id], "已永久刪除");
  };
  const list = rows ?? [];
  return (
    <Fold title="回收桶" subtitle={list.length ? `${list.length} 個，${STORAGE_TRASH_DAYS} 天後自動清掉` : `空的（刪掉的檔案會先放這裡 ${STORAGE_TRASH_DAYS} 天）`}>
      {list.length > 1 ? <Button label={`全部救回（${list.length} 個）`} variant="secondary" disabled={busy} onPress={() => void run("/storage/trash/restore", list.map((r) => r.id), "已救回")} /> : null}
      {list.map((r) => (
        <SheetRow
          key={r.id}
          chevron={false}
          fitTitle
          title={r.name}
          subtitle={`${bytesText(r.bytes)}・${r.purgeAt.slice(0, 10)} 自動清掉`}
          leading={<Thumb uri={r.thumbUrl} />}
          right={
            <View style={{ flexDirection: "row", gap: space.xs }}>
              <SmallBtn icon="arrow-undo-outline" label="救回" disabled={busy} onPress={() => void run("/storage/trash/restore", [r.id], "已救回")} />
              <SmallBtn icon="trash-outline" label="永久刪除" danger disabled={busy} onPress={() => void purge(r)} />
            </View>
          }
        />
      ))}
      {!list.length ? <AppText variant="caption" tone="muted">雲頻道刪掉的檔案會先放在這裡，{STORAGE_TRASH_DAYS} 天內都可以救回。</AppText> : null}
    </Fold>
  );
}

function SmallBtn({ icon, label, onPress, danger, disabled }: { icon: string; label: string; onPress: () => void; danger?: boolean; disabled?: boolean }) {
  const { c } = useTheme();
  const col = danger ? c.danger : c.accentText;
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} disabled={disabled} onPress={onPress} style={[styles.small, { borderColor: col, opacity: disabled ? 0.4 : 1 }]}>
      <Icon name={icon as never} size={18} color={col} />
    </Pressable>
  );
}

function AdminFold({ o, onChanged }: { o: StorageOverview; onChanged: () => void }) {
  const a = o.admin!;
  const [busy, setBusy] = useState(false);
  const imgTrash = useApi<{ rows: ImageTrashItem[] }>("/storage/admin/image-trash");
  const dedupe = async () => {
    setBusy(true);
    try {
      const r = await api<{ merged: number; savedBytes: number }>("POST", "/storage/admin/dedupe");
      flashText(r.merged ? `合併了 ${r.merged} 張，省下 ${bytesText(r.savedBytes)}` : "沒有找到內容一樣的圖");
      onChanged();
      imgTrash.reload();
    } catch {
      flashText("沒有成功，請再試一次");
    } finally {
      setBusy(false);
    }
  };
  const restore = async (key: string) => {
    await api("POST", "/storage/admin/image-trash/restore", { keys: [key] }).then(() => (flashText("已移出回收桶"), imgTrash.reload()), () => flashText("沒有成功，請再試一次"));
  };
  return (
    <Fold title="全站整理進度（超級管理員）" subtitle={`雲頻道舊檔還有 ${a.lockerMigrate.left} 個沒搬・圖片已合併 ${a.images.merged} 張`}>
      <AppText variant="caption">雲頻道舊檔搬進底層檔案庫：已搬 {a.lockerMigrate.done} 個，還有 {a.lockerMigrate.left} 個（{bytesText(a.lockerMigrate.bytes)}），每 10 分鐘自動搬一批。</AppText>
      <AppText variant="caption">封面、EDM、相簿、課表同內容只存一份：已合併 {a.images.merged} 張、省下 {bytesText(a.images.savedBytes)}；每天凌晨自動整理{a.images.lastRun ? `（上次 ${a.images.lastRun.slice(0, 10)}）` : ""}。</AppText>
      <Button label={busy ? "整理中…" : "立刻整理一次"} variant="secondary" disabled={busy} onPress={() => void dedupe()} />
      <AppText variant="caption" style={{ fontWeight: "700" }}>圖片回收桶：{a.images.trash} 張（{bytesText(a.images.trashBytes)}），{STORAGE_TRASH_DAYS} 天後才真的刪；刪之前會再確認一次沒人在用。</AppText>
      {(imgTrash.data?.rows ?? []).slice(0, 60).map((r) => (
        <SheetRow key={r.key} chevron={false} fitTitle title={r.reason === "dup" ? "重複的圖（已併到另一張）" : "換掉或刪掉的圖"} subtitle={`${bytesText(r.bytes)}・${r.purgeAt.slice(0, 10)} 刪除${r.inUse ? "・又有地方在用，不會刪" : ""}`} leading={<Thumb uri={r.url} />} right={<SmallBtn icon="arrow-undo-outline" label="移出回收桶" onPress={() => void restore(r.key)} />} />
      ))}
    </Fold>
  );
}

const styles = StyleSheet.create({
  search: { flexDirection: "row", alignItems: "center", gap: space.xs, borderWidth: 2, borderRadius: radius.lg, paddingHorizontal: space.sm, minHeight: minTouch },
  searchInput: { flex: 1, fontSize: 16, paddingVertical: 8 },
  card: { borderWidth: 1, borderRadius: radius.lg, padding: space.sm, gap: space.xs },
  bar: { height: 12, borderRadius: 6, overflow: "hidden" },
  kinds: { flexDirection: "row", flexWrap: "wrap", columnGap: space.sm },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: 4 },
  cell: { width: "32%", aspectRatio: 1 },
  cellImg: { width: "100%", height: "100%", borderRadius: 6 },
  thumb: { width: 40, height: 40, borderRadius: 6 },
  small: { width: minTouch, height: minTouch, borderWidth: 1.5, borderRadius: 10, alignItems: "center", justifyContent: "center" },
});
