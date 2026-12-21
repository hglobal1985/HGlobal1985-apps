import { router } from "expo-router";
import { useState } from "react";
import { Pressable, View } from "react-native";
import { api, FM_FOLDER_NAME_MAX, FM_NAME, type FileFolder, type FileFolderView } from "@/api/client";
import { NameSheet } from "@/features/locker/locker-sheets";
import { useApi } from "@/state/session";
import { useTheme } from "@/theme/theme";
import { radius, space } from "@/theme/tokens";
import { AppText, Button, Card, Icon, SheetRow } from "@/ui";
import { BottomSheet, SheetScroll } from "@/ui/bottom-sheet";
import { flashText } from "@/ui/flash-notice";
import { AudSheet, audIcon, audTitle } from "./file-sheets";

/**
 * 檔案總管的資料夾畫面元件（杜杜龍 2026-12-19 第三批；規則見 docs/rules/file-manager.md「資料夾」）。
 * - `FolderRows`：一層的資料夾清單（首頁與資料夾頁共用）。
 * - `FolderCrumbs`：資料夾頁上方的路徑（檔案總管 › 產品 › 簡報），點了回到那一層。
 * - `FolderMenu`：管理員的資料夾設定（重新命名、誰看得到、搬到別的資料夾、刪除）。
 * - `FolderPickSheet`：挑一個資料夾（搬檔案、搬資料夾共用）。
 */
export const folderHref = (id?: string | null) => (id ? `/files?folder=${encodeURIComponent(id)}` : "/files");

export function FolderRows({ folders, manage }: { folders: FileFolder[]; manage: boolean }) {
  const { c } = useTheme();
  if (!folders.length) return null;
  return (
    <Card style={{ paddingVertical: 4, gap: 0 }}>
      {folders.map((f) => (
        <SheetRow
          key={f.id}
          leading={<Icon name="folder" size={28} color={c.accent} />}
          title={f.name}
          subtitle={[`${f.count} 個檔案`, f.subs ? `${f.subs} 個資料夾` : ""].filter(Boolean).join(" · ")}
          right={manage ? <Icon name={audIcon(f.aud) as never} size={18} color={c.textMuted} /> : undefined}
          onPress={() => router.push(folderHref(f.id) as never)}
        />
      ))}
    </Card>
  );
}

export function FolderCrumbs({ view }: { view: FileFolderView }) {
  const { c } = useTheme();
  const steps = [{ id: "", name: FM_NAME }, ...view.path];
  return (
    <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 2 }}>
      {steps.map((s) => (
        <View key={s.id || "root"} style={{ flexDirection: "row", alignItems: "center", gap: 2 }}>
          <Pressable accessibilityRole="link" accessibilityLabel={`回到${s.name}`} hitSlop={8} onPress={() => router.push(folderHref(s.id) as never)} style={{ minHeight: 32, justifyContent: "center" }}>
            <AppText variant="caption" style={{ color: c.accent, fontWeight: "700" }}>{s.name}</AppText>
          </Pressable>
          <Icon name="chevron-forward" size={14} color={c.textMuted} />
        </View>
      ))}
      <AppText variant="caption" tone="muted" numberOfLines={1} style={{ flexShrink: 1 }}>{view.self.name}</AppText>
    </View>
  );
}

type Choice = { id: string; name: string; path: string; depth: number };
/** 挑資料夾：列出全部資料夾的完整路徑；第一列是「不放在資料夾裡／最上層」。exclude＝不能選的（搬資料夾時是它自己和它裡面的）。 */
export function FolderPickSheet({ title, rootLabel, exclude, onPick, onClose }: { title: string; rootLabel: string; exclude?: (c: Choice) => boolean; onPick: (id: string, path: string) => void; onClose: () => void }) {
  const { c } = useTheme();
  const all = useApi<{ folders: Choice[] }>("/files/folders/all");
  const rows = (all.data?.folders ?? []).filter((x) => !exclude?.(x));
  return (
    <BottomSheet onClose={onClose}>
      <AppText variant="headline" numberOfLines={2}>{title}</AppText>
      <SheetScroll>
        <SheetRow leading={<Icon name="albums-outline" size={24} color={c.accent} />} title={rootLabel} chevron={false} onPress={() => (onClose(), onPick("", rootLabel))} />
        {all.error ? <AppText tone="danger">{all.error}</AppText> : !all.data ? <AppText tone="muted">讀取中…</AppText> : null}
        {rows.map((f) => (
          <SheetRow key={f.id} leading={<Icon name="folder" size={24} color={c.accent} />} title={f.name} subtitle={f.depth > 1 ? f.path : undefined} fitSubtitle chevron={false} onPress={() => (onClose(), onPick(f.id, f.path))} />
        ))}
        {all.data && !rows.length ? <AppText variant="caption" tone="muted">{`還沒有其他資料夾；可以在${FM_NAME}按右下角的＋「新增資料夾」。`}</AppText> : null}
      </SheetScroll>
      <Button variant="cancel" label="關閉" onPress={onClose} fullWidth />
    </BottomSheet>
  );
}

/** 管理員的資料夾設定。刪除資料夾不會刪檔案（裡面的東西移到上一層），所以不多問一次。 */
export function FolderMenu({ view, onClose, onChanged }: { view: FileFolderView; onClose: () => void; onChanged: () => void }) {
  const { c } = useTheme();
  const f = view.self;
  const [sub, setSub] = useState<null | "name" | "aud" | "move">(null);
  const put = async (body: object, done: (r: { files: number }) => string) => {
    try {
      const r = await api<{ files: number }>("PUT", `/files/folders/${f.id}`, body);
      flashText(done(r));
      onChanged();
      onClose();
    } catch (e) {
      flashText((e as Error).message);
    }
  };
  const remove = async () => {
    try {
      const r = await api<{ moved: number }>("DELETE", `/files/folders/${f.id}`);
      flashText(`已刪除資料夾「${f.name}」${r.moved ? `；裡面的 ${r.moved} 個檔案移到上一層（檔案都還在）` : ""}`);
      onClose();
      router.replace(folderHref(f.parentId) as never);
    } catch (e) {
      flashText((e as Error).message);
    }
  };
  if (sub === "name") return <NameSheet title="資料夾重新命名" label="資料夾名稱" initial={f.name} max={FM_FOLDER_NAME_MAX} onClose={() => setSub(null)} onSave={(name) => put({ name }, () => "已改名")} />;
  if (sub === "aud") return <AudSheet title={`「${f.name}」誰看得到？（會套用到裡面全部檔案）`} value={f.aud} onClose={() => setSub(null)} onPick={(a, rule) => (setSub(null), void put({ aud: a, rule }, (r) => `已改成「${audTitle(a)}」${r.files ? `，裡面 ${r.files} 個檔案一起改好了` : ""}`))} />;
  if (sub === "move") return <FolderPickSheet title={`「${f.name}」搬到哪裡？`} rootLabel="最上層" exclude={(x) => x.id === f.id || x.path.startsWith(`${[...view.path.map((p) => p.name), f.name].join(" › ")} › `)} onClose={() => setSub(null)} onPick={(id, path) => void put({ parent: id }, () => `已搬到「${path}」`)} />;
  return (
    <BottomSheet onClose={onClose}>
      <AppText variant="headline" numberOfLines={2}>資料夾「{f.name}」</AppText>
      <SheetRow leading={<Icon name="create-outline" size={22} color={c.accent} />} title="重新命名" chevron={false} onPress={() => setSub("name")} />
      <SheetRow leading={<Icon name={audIcon(f.aud) as never} size={22} color={c.accent} />} title={`誰看得到：${audTitle(f.aud)}`} subtitle="改了會一次套用到裡面（含子資料夾）全部檔案；之後單一檔案仍可個別改" chevron={false} onPress={() => setSub("aud")} />
      <SheetRow leading={<Icon name="return-up-forward-outline" size={22} color={c.accent} />} title="搬到別的資料夾" chevron={false} onPress={() => setSub("move")} />
      <SheetRow leading={<Icon name="trash-outline" size={22} color={c.danger} />} title="刪除資料夾" subtitle="不會刪檔案：裡面的檔案和子資料夾移到上一層" chevron={false} onPress={() => void remove()} />
      <Button variant="cancel" label="關閉" onPress={onClose} fullWidth />
    </BottomSheet>
  );
}

/** 小標題右邊帶一顆按鈕（資料夾頁的「設定」）。 */
export function FolderHead({ view, manage, onMenu }: { view: FileFolderView; manage: boolean; onMenu: () => void }) {
  const { c } = useTheme();
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: space.md }}>
      <Icon name="folder-open" size={36} color={c.accent} />
      <View style={{ flex: 1, minWidth: 0 }}>
        <AppText variant="headline" numberOfLines={1}>{view.self.name}</AppText>
        <AppText variant="caption" tone="muted">{[`${view.self.count} 個檔案`, view.children.length ? `${view.children.length} 個資料夾` : "", manage ? audTitle(view.self.aud) : ""].filter(Boolean).join(" · ")}</AppText>
      </View>
      {manage ? (
        <Pressable accessibilityRole="button" accessibilityLabel="資料夾設定" onPress={onMenu} style={{ minHeight: 40, flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: 14, borderRadius: radius.pill, borderWidth: 2, borderColor: c.accent, backgroundColor: c.surface }}>
          <Icon name="settings-outline" size={18} color={c.accent} />
          <AppText style={{ fontWeight: "800", color: c.accent }}>設定</AppText>
        </Pressable>
      ) : null}
    </View>
  );
}
