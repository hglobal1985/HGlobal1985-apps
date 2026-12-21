import { useEffect, useState } from "react";
import { Image, Pressable, StyleSheet, View } from "react-native";
import { apiBlob, api, type UnusedFiles } from "@/api/client";
import { router } from "expo-router";
import { SegmentTabs } from "@/ui/segment-tabs";
import { confirmDanger } from "@/features/confirm";
import { canUseSuperPage } from "@/features/perm/access";
import { useApi, useSession } from "@/state/session";
import { useTheme } from "@/theme/theme";
import { radius, space } from "@/theme/tokens";
import { AppText, Button, EmptyState, LoadingView, Screen } from "@/ui";
import { Icon } from "@/ui/icon";
import { flashText } from "@/ui/flash-notice";

type Unused = { key: string; label: string; size: number; uploadedAt: string | null };

/** 沒人在用的圖片預覽（一般公開網址只服務使用中的檔案，超級管理員另外讀）。 */
function Thumb({ fileKey }: { fileKey: string }) {
  const { c } = useTheme();
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => {
    let url: string | null = null;
    let dead = false;
    apiBlob(`/admin/cover-library/file?k=${encodeURIComponent(fileKey)}`)
      .then((b) => {
        if (dead || typeof URL === "undefined") return;
        url = URL.createObjectURL(b);
        setSrc(url);
      })
      .catch(() => undefined);
    return () => {
      dead = true;
      if (url) URL.revokeObjectURL(url);
    };
  }, [fileKey]);
  return <View style={[styles.thumb, { backgroundColor: c.surface }]}>{src ? <Image source={{ uri: src }} style={StyleSheet.absoluteFill} resizeMode="cover" accessibilityIgnoresInvertColors /> : null}</View>;
}

const mb = (n: number) => (n >= 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1)}MB` : `${Math.max(1, Math.round(n / 1024))}KB`);

/**
 * 設定 › 沒人在用的圖（超級管理員；杜杜龍 2026-12-20 相簿改唯讀時同意的建議）：
 * 雲端儲存裡的封面、EDM、相簿照片、中心課表，資料庫沒有任何地方引用的列在這裡，可以永久刪除（要打字 ok）。
 * 判斷「有沒有在用」只看 cover-library.ts 的 usedImageKeys（含 cover_media、center_schedules），刪除前伺服器會再確認一次。
 */
function ImagesTab() {
  const { c } = useTheme();
  const { data, loading, reload } = useApi<{ unused: Unused[]; unusedTotal: number }>("/admin/cover-library");
  const [gone, setGone] = useState<Set<string>>(new Set());
  if (loading && !data) return <LoadingView />;
  const items = (data?.unused ?? []).filter((x) => !gone.has(x.key));
  const remove = async (x: Unused) => {
    if (!(await confirmDanger("永久刪除這張圖？", `${x.label}（${mb(x.size)}）會從雲端儲存真的刪掉，刪了就救不回來。`, "永久刪除"))) return;
    try {
      await api("DELETE", `/admin/cover-library?k=${encodeURIComponent(x.key)}`);
      setGone((s) => new Set(s).add(x.key));
      flashText("已刪除");
    } catch (e) {
      flashText(e instanceof Error ? e.message : "刪除失敗");
      reload();
    }
  };
  return (
    <>
      <AppText variant="caption" tone="muted">
        雲端儲存裡的封面、EDM、相簿照片、中心課表，已經沒有任何課程、中心、系列或相簿在用的圖片。確定不要了可以永久刪除，省空間。共 {data?.unusedTotal ?? 0} 張（最多列 300 張，新的在前）。
      </AppText>
      {items.length ? (
        <View style={styles.grid}>
          {items.map((x) => (
            <View key={x.key} style={[styles.cell, { borderColor: c.border }]}>
              <Thumb fileKey={x.key} />
              <AppText variant="caption" numberOfLines={1}>{x.label}</AppText>
              <AppText variant="caption" tone="muted" numberOfLines={1}>{`${mb(x.size)}${x.uploadedAt ? ` · ${x.uploadedAt.slice(0, 10)}` : ""}`}</AppText>
              <Pressable accessibilityRole="button" accessibilityLabel="永久刪除" onPress={() => void remove(x)} style={[styles.del, { borderColor: c.danger }]}>
                <Icon name="trash-outline" size={18} color={c.danger} />
                <AppText variant="caption" style={{ color: c.danger, fontWeight: "700" }}>永久刪除</AppText>
              </Pressable>
            </View>
          ))}
        </View>
      ) : (
        <EmptyState icon="checkmark-circle-outline" title="目前沒有沒人在用的圖" />
      )}
    </>
  );
}

const fmtDay = (v: string) => (v ? v.slice(0, 10) : "");
/** 一列：名稱、大小日期、右邊永久刪除（不能刪的不給按鈕）。 */
function FileRow({ title, sub, onDelete, onOpen }: { title: string; sub: string; onDelete?: () => void; onOpen?: () => void }) {
  const { c } = useTheme();
  return (
    <View style={[styles.row, { borderColor: c.border }]}>
      <Pressable accessibilityRole={onOpen ? "button" : undefined} disabled={!onOpen} onPress={onOpen} style={{ flex: 1, minHeight: 44, justifyContent: "center" }}>
        <AppText numberOfLines={2}>{title}</AppText>
        <AppText variant="caption" tone="muted" numberOfLines={1}>{sub}</AppText>
      </Pressable>
      {onDelete ? (
        <Pressable accessibilityRole="button" accessibilityLabel="永久刪除" onPress={onDelete} style={[styles.del, { borderColor: c.danger, paddingHorizontal: space.sm }]}>
          <Icon name="trash-outline" size={18} color={c.danger} />
        </Pressable>
      ) : null}
    </View>
  );
}

/**
 * 檔案分頁（杜杜龍 2026-12-21「設定一個後台列出沒有被引用連結的孤兒檔案」；規則見 docs/rules/file-manager.md「檔案只存一份」）：
 * ① 沒有任何地方在用的實體檔案 ② 以前存了兩份的舊檔（課程已改用檔案庫那一份）③ 檔案總管裡沒有課程在用的檔案（只列出，點了打開）。
 */
function FilesTab() {
  const { data, loading, reload } = useApi<UnusedFiles>("/admin/unused-files");
  const [busy, setBusy] = useState(false);
  if (loading && !data) return <LoadingView />;
  if (!data) return <EmptyState icon="alert-circle-outline" title="讀不到資料" />;
  const del = async (title: string, body: string, path: string) => {
    if (busy || !(await confirmDanger(title, body, "永久刪除"))) return;
    setBusy(true);
    try {
      const r = await api<{ deleted: number }>("DELETE", path);
      flashText(`已刪除 ${r.deleted} 個`);
    } catch (e) {
      flashText(e instanceof Error ? e.message : "刪除失敗");
    } finally {
      setBusy(false);
      reload();
    }
  };
  return (
    <>
      <AppText variant="headline">① 沒有任何地方在用的檔案</AppText>
      <AppText variant="caption" tone="muted">課程、檔案總管、LINE 雲頻道、舊版、回收桶都沒有用到的實體檔案。共 {data.blobTotal} 個、{mb(data.blobBytes)}。</AppText>
      {data.blobs.length ? data.blobs.map((x) => <FileRow key={x.hash} title={x.name || x.mime || "（沒有名稱）"} sub={`${mb(x.bytes)} · ${fmtDay(x.at)}`} onDelete={() => void del("永久刪除這個檔案？", `${x.name || "這個檔案"}（${mb(x.bytes)}）會從雲端儲存真的刪掉，刪了就救不回來。`, `/admin/unused-files?hash=${x.hash}`)} />) : <EmptyState icon="checkmark-circle-outline" title="沒有沒人在用的檔案" />}
      <AppText variant="headline">② 以前多存的一份</AppText>
      <AppText variant="caption" tone="muted">以前課程檔案和檔案總管各存了一份；課程已經改用檔案總管那一份，這些是留下來的舊的那一份（內容還在，刪了不影響任何畫面）。共 {data.legacyTotal} 個、{mb(data.legacyBytes)}。</AppText>
      {data.legacy.length ? (
        <>
          <Button variant="secondary" icon="trash-outline" label={`全部刪除（${data.legacyTotal} 個）`} disabled={busy} onPress={() => void del("刪除全部多存的舊檔？", `${data.legacyTotal} 個舊檔（${mb(data.legacyBytes)}）會從雲端儲存真的刪掉，刪了就救不回來；檔案總管裡的那一份不受影響。`, "/admin/unused-files?legacy=all")} fullWidth />
          {data.legacy.map((x) => <FileRow key={x.key} title={x.name || x.key} sub={`${mb(x.bytes)} · ${fmtDay(x.at)}`} onDelete={() => void del("刪除這個多存的舊檔？", `${x.name}（${mb(x.bytes)}）多存的那一份會真的刪掉，刪了就救不回來；檔案總管裡的那一份不受影響。`, `/admin/unused-files?legacy=${encodeURIComponent(x.key)}`)} />)}
        </>
      ) : <EmptyState icon="checkmark-circle-outline" title="沒有多存的舊檔" />}
      <AppText variant="headline">③ 檔案總管裡沒有課程在用的</AppText>
      <AppText variant="caption" tone="muted">檔案總管裡的檔案，目前沒有任何課程的教材或附件用到。只是列出來，點了打開；要刪除請在檔案總管裡刪（會先進回收桶）。共 {data.libraryTotal} 個。</AppText>
      {data.library.length ? data.library.map((x) => <FileRow key={x.id} title={x.name} sub={`${mb(x.bytes)} · ${fmtDay(x.at)}`} onOpen={() => router.push(`/f/${x.id}` as never)} />) : <EmptyState icon="checkmark-circle-outline" title="檔案總管的檔案都有課程在用" />}
    </>
  );
}

/**
 * 設定 › 沒人在用的圖與檔案（超級管理員）：「圖片」＝封面、EDM、相簿、課表；「檔案」＝底層檔案庫（杜杜龍 2026-12-21 檔案只存一份）。
 */
export default function UnusedImagesScreen() {
  const { member } = useSession();
  const ok = canUseSuperPage(member, "admin/unused-images");
  const [tab, setTab] = useState<"img" | "file">("img");
  if (!ok)
    return (
      <Screen header={false}>
        <EmptyState icon="lock-closed-outline" title="只有超級管理員可以看沒人在用的圖與檔案" />
      </Screen>
    );
  return (
    <Screen header={false}>
      <SegmentTabs options={[{ key: "img", label: "圖片", icon: "images-outline" }, { key: "file", label: "檔案", icon: "document-outline" }]} value={tab} onChange={setTab} />
      {tab === "img" ? <ImagesTab /> : <FilesTab />}
    </Screen>
  );
}

const styles = StyleSheet.create({
  grid: { flexDirection: "row", flexWrap: "wrap", gap: space.sm },
  cell: { width: "48%", gap: 4, padding: space.xs, borderWidth: 1, borderRadius: radius.md },
  thumb: { width: "100%", aspectRatio: 1, borderRadius: radius.sm, overflow: "hidden" },
  row: { flexDirection: "row", alignItems: "center", gap: space.sm, paddingVertical: space.xs, borderBottomWidth: 1 },
  del: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 4, minHeight: 44, borderWidth: 1.5, borderRadius: radius.md },
});
