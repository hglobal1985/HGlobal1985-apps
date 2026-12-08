import { useEffect, useState } from "react";
import { api } from "@/api/client";
import { useApi } from "@/state/session";
import { AppText, Card, Check, Chips } from "@/ui";
import { space } from "@/theme/tokens";
import { flashText } from "@/ui/flash-notice";

/**
 * 自動同步開關（杜杜龍 2026-11-26）：「同步 YouTube 清單」「同步雲端資料夾」「同步網頁檔案」三頁共用同一個設定——
 * 開＝每週自動同步一次（超過 7 天沒同步的清單／資料夾），手動「同步」鈕照常可按。
 */
export function SyncAutoCard() {
  const s = useApi<{ weekly: boolean }>("/admin/sync-settings");
  const [weekly, setWeekly] = useState(true);
  useEffect(() => {
    if (s.data) setWeekly(s.data.weekly);
  }, [s.data]);
  const change = async (v: boolean) => {
    setWeekly(v);
    try {
      await api("PUT", "/admin/sync-settings", { weekly: v });
      flashText(v ? "已開啟每週自動同步" : "已關閉自動同步");
    } catch (e) {
      setWeekly(!v);
      flashText((e as Error).message);
    }
  };
  return (
    <Card style={{ gap: space.xs }}>
      <Check label="每週自動同步一次" value={weekly} onChange={(v) => void change(v)} disabled={!s.data} />
      <AppText variant="caption" tone="muted">
        同步 YouTube 清單、雲端資料夾、網頁檔案共用這個設定。超過 7 天沒同步的會自動同步；隨時都能手動按「同步」。
      </AppText>
    </Card>
  );
}

/** 選教材卡之後，列出那張卡的區塊（不選＝放整張卡最前面）。同步雲端資料夾、同步網頁檔案共用。 */
export function BlockPick({ courseId, value, onChange }: { courseId: string; value: string; onChange: (v: string) => void }) {
  const d = useApi<{ lessons: { id: string; title: string; section?: boolean; material?: boolean }[] }>(courseId ? `/courses/${courseId}` : null);
  const blocks = (d.data?.lessons ?? []).filter((l) => l.section && l.material);
  if (!courseId || !blocks.length) return courseId ? <AppText variant="caption" tone="muted">這張卡還沒有區塊，同步的教材會放在整張卡最前面。</AppText> : null;
  return <Chips title="放進哪個區塊" label="放進哪個區塊" options={[{ key: "", label: "不放區塊（最前面）" }, ...blocks.map((b) => ({ key: b.id, label: b.title }))]} value={value} onChange={onChange} />;
}
