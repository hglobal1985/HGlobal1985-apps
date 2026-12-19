import { useEffect, useRef, useState } from "react";
import { Image, Platform, TextInput, View } from "react-native";
import { api, FILE_TYPE_LABEL, FM_NAME, resolveUrl, type FileItem, type FileList } from "@/api/client";
import { itemHref } from "@/features/locker/locker-util";
import { NO_AUTOFILL } from "@/lib/no-autofill";
import { useTheme } from "@/theme/theme";
import { minTouch, radius, space, type } from "@/theme/tokens";
import { AppText, Button, Icon, SheetRow } from "@/ui";
import { BottomSheet, SheetScroll } from "@/ui/bottom-sheet";
import { fileBadge, fileTileIcon, sizeOf } from "./file-util";

/**
 * 【從檔案總管挑選】（杜杜龍 2026-12-19 第二批）：課程「新增教材」「新增附件」共用的挑檔面板。
 * 搜尋檔名（空白＝最近上傳的），點一個就選好；選到的是檔案的永久網址（/f/編號）——課程是「用連結引用」，不會再存一份。
 * 只列出這個人在檔案總管看得到的檔案（伺服器過濾）。
 */
export const libraryUrlOf = (id: string) => `${Platform.OS === "web" && typeof location !== "undefined" ? location.origin : ""}${itemHref(id)}`;

export function FilePickerSheet({ onPick, onClose }: { onPick: (file: { id: string; name: string; url: string }) => void; onClose: () => void }) {
  const { c } = useTheme();
  const [q, setQ] = useState("");
  const [state, setState] = useState<{ items: FileItem[]; loading: boolean; error: string | null }>({ items: [], loading: true, error: null });
  const seq = useRef(0);
  useEffect(() => {
    const id = ++seq.current;
    setState((s) => ({ ...s, loading: true, error: null }));
    const t = setTimeout(
      () => {
        api<FileList>("GET", `/files/list?sort=new${q.trim() ? `&q=${encodeURIComponent(q.trim())}` : ""}`).then(
          (r) => id === seq.current && setState({ items: r.items, loading: false, error: null }),
          (e: Error) => id === seq.current && setState({ items: [], loading: false, error: e.message }),
        );
      },
      q.trim() ? 350 : 0,
    );
    return () => clearTimeout(t);
  }, [q]);
  return (
    <BottomSheet onClose={onClose}>
      <AppText variant="headline">從「{FM_NAME}」挑選</AppText>
      <AppText variant="caption" tone="muted">
        選到的檔案不會再存一份：課程裡放的是它的連結，點了會打開檔案頁（可以預覽、下載）。誰看得到，照這個檔案在「{FM_NAME}」的設定。
      </AppText>
      <TextInput {...NO_AUTOFILL} value={q} onChangeText={setQ} placeholder="搜尋檔名" placeholderTextColor={c.textMuted} autoCapitalize="none" autoCorrect={false} accessibilityLabel={`搜尋${FM_NAME}`} style={[type.body, { minHeight: minTouch, borderWidth: 1, borderRadius: radius.md, paddingHorizontal: space.md, color: c.text, borderColor: c.border, backgroundColor: c.surface }]} />
      <SheetScroll>
        {state.error ? (
          <AppText variant="callout" tone="danger">{state.error}</AppText>
        ) : state.loading && !state.items.length ? (
          <AppText variant="callout" tone="muted">讀取中…</AppText>
        ) : !state.items.length ? (
          <AppText variant="callout" tone="muted">{q.trim() ? "找不到符合的檔案" : `「${FM_NAME}」還沒有檔案；請先到「${FM_NAME}」上傳。`}</AppText>
        ) : (
          state.items.map((it) => (
            <SheetRow
              key={it.id}
              leading={
                it.thumbUrl ? (
                  <Image source={{ uri: resolveUrl(it.thumbUrl) }} style={{ width: 44, height: 44, borderRadius: radius.sm, backgroundColor: c.surfaceMuted }} />
                ) : (
                  <View style={{ width: 44, height: 44, borderRadius: radius.sm, alignItems: "center", justifyContent: "center", backgroundColor: c.surfaceMuted }}>
                    <Icon name={fileTileIcon(it)} size={24} color={c.accent} />
                  </View>
                )
              }
              title={it.name}
              subtitle={[fileBadge(it) ?? FILE_TYPE_LABEL[it.ftype], sizeOf(it.bytes)].filter(Boolean).join(" · ")}
              fitSubtitle
              chevron={false}
              onPress={() => (onClose(), onPick({ id: it.id, name: it.name, url: libraryUrlOf(it.id) }))}
            />
          ))
        )}
      </SheetScroll>
      <Button variant="cancel" label="關閉" onPress={onClose} fullWidth />
    </BottomSheet>
  );
}
