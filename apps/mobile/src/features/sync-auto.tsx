import { useEffect, useState } from "react";
import { View } from "react-native";
import { SYNC_DAY_OPTIONS, api } from "@/api/client";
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
      <Check label="開啟自動同步（總開關）" value={weekly} onChange={(v) => void change(v)} disabled={!s.data} />
      <AppText variant="caption" tone="muted">
        同步 YouTube 清單、雲端資料夾、網頁檔案共用這個總開關。YouTube 清單依每份清單自己設定的開關與週期（在「修改規則」裡設定）；雲端資料夾、網頁檔案超過 7 天沒同步的會自動同步。隨時都能手動按「同步」。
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

/**
 * 每份 YouTube 同步清單自己的「自動同步」開關與週期（杜杜龍 2026-12-11）。
 * 關掉時週期選項保持顯示、變灰色不能按（全站規則）。設定頁與課程頁的新增／修改規則面板共用。
 */
export function SyncScheduleFields({ auto, setAuto, days, setDays }: { auto: boolean; setAuto: (v: boolean) => void; days: number; setDays: (v: number) => void }) {
  return (
    <View style={{ gap: space.xs }}>
      <Check label="自動同步這份清單" value={auto} onChange={setAuto} />
      <View style={auto ? null : { opacity: 0.45 }} pointerEvents={auto ? "auto" : "none"}>
        <Chips title="多久自動同步一次" label="多久自動同步一次" options={SYNC_DAY_OPTIONS.map((o) => ({ key: String(o.days), label: o.label }))} value={String(days)} onChange={(k) => setDays(Number(k))} />
      </View>
      <AppText variant="caption" tone="muted">{auto ? "距離上次同步超過這個時間，系統會自動同步一次（設定頁的自動同步總開關也要開著）。" : "已關閉：這份清單只在你按「同步」時才更新。"}</AppText>
    </View>
  );
}
