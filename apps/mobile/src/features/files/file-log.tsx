import { useState } from "react";
import { View } from "react-native";
import { api, FILE_LOG_LABEL, type FileLogRow } from "@/api/client";
import { dateOnly } from "@/features/locker/locker-util";
import { useTheme } from "@/theme/theme";
import { space } from "@/theme/tokens";
import { AppText, Button } from "@/ui";
import { BottomSheet, SheetScroll } from "@/ui/bottom-sheet";
import { flashText } from "@/ui/flash-notice";

type Page = { rows: FileLogRow[]; next: number | null };
const timeOf = (iso: string) => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "" : `${dateOnly(iso)} ${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
};

/**
 * 操作紀錄的清單（杜杜龍 2026-12-19 檔案總管第五批）：誰在什麼時候對哪個檔案做了什麼。只能看，不能改、不能刪。
 * itemId 有給＝只看這個檔案（不重複顯示檔名）；沒給＝全部（管理頁）。按「看更早的」往前翻。
 */
export function FileLogList({ itemId, initial }: { itemId?: string; initial: Page }) {
  const { c } = useTheme();
  const [more, setMore] = useState<FileLogRow[]>([]);
  const [next, setNext] = useState<number | null>(initial.next);
  const [busy, setBusy] = useState(false);
  const rows = [...initial.rows, ...more];
  const load = () => {
    if (!next || busy) return;
    setBusy(true);
    void api<Page>("GET", `/files/admin/log?before=${next}${itemId ? `&item=${encodeURIComponent(itemId)}` : ""}`).then((r) => (setMore((m) => [...m, ...r.rows]), setNext(r.next)), (e: Error) => flashText(e.message)).finally(() => setBusy(false));
  };
  if (!rows.length) return <AppText tone="muted" style={{ paddingVertical: space.md }}>還沒有操作紀錄。</AppText>;
  return (
    <View>
      {rows.map((r) => (
        <View key={r.id} style={{ paddingVertical: 8, borderTopWidth: 1, borderTopColor: c.border, gap: 2 }}>
          <AppText numberOfLines={2} style={{ fontWeight: "700" }}>{FILE_LOG_LABEL[r.action] ?? r.action}{itemId ? "" : `：${r.name || "（沒有名稱）"}`}</AppText>
          {r.detail ? <AppText numberOfLines={3}>{r.detail}</AppText> : null}
          <AppText variant="caption" tone="muted" numberOfLines={1}>{[timeOf(r.at), r.byName].filter(Boolean).join(" · ")}</AppText>
        </View>
      ))}
      {/* 不能用的保持顯示、灰色：沒有更早的紀錄時按鈕是灰的。 */}
      <View style={{ paddingTop: space.sm }}>
        <Button variant="secondary" label={next ? "看更早的" : "沒有更早的紀錄了"} icon="time-outline" disabled={!next || busy} onPress={load} fullWidth />
      </View>
    </View>
  );
}

/** 單一檔案的操作紀錄面板（檔案頁「設定」選單打開）。 */
export function FileLogSheet({ itemId, name, rows, onClose }: { itemId: string; name: string; rows: FileLogRow[]; onClose: () => void }) {
  return (
    <BottomSheet onClose={onClose}>
      <AppText variant="headline" numberOfLines={2}>「{name}」的操作紀錄</AppText>
      <AppText variant="caption" tone="muted">誰在什麼時候做了什麼。紀錄只能看，不能修改或刪除。</AppText>
      <SheetScroll>
        <FileLogList itemId={itemId} initial={{ rows, next: rows.length >= 15 ? rows[rows.length - 1]!.id : null }} />
      </SheetScroll>
      <Button variant="cancel" label="關閉" onPress={onClose} fullWidth />
    </BottomSheet>
  );
}
