import { useEffect, useState } from "react";
import { View } from "react-native";
import { SYNC_DAY_OPTIONS, WEEKDAY_NAMES, api } from "@/api/client";
import { useApi } from "@/state/session";
import { AppText, Card, Check, Chips } from "@/ui";
import { IconButton } from "@/ui/icon-button";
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
        同步影片清單、雲端資料夾、網頁檔案共用這個總開關。影片清單依每份清單自己設定的開關與週期（在「修改規則」裡設定）；雲端資料夾、網頁檔案超過 7 天沒同步的會自動同步。隨時都能手動按「同步」。
      </AppText>
    </Card>
  );
}

/** 選教材卡之後，列出那張卡的區塊（不選＝放整張卡最前面）。同步 YouTube 清單、雲端資料夾、網頁檔案共用。
 * 從別張卡連結過來的區塊不列（內容存在來源卡，要到那張卡設定）。 */
export function BlockPick({ courseId, value, onChange }: { courseId: string; value: string; onChange: (v: string) => void }) {
  const d = useApi<{ lessons: { id: string; title: string; section?: boolean; material?: boolean; linkedBlockId?: string }[] }>(courseId ? `/courses/${courseId}` : null);
  const blocks = (d.data?.lessons ?? []).filter((l) => l.section && l.material && !l.linkedBlockId);
  if (!courseId || !blocks.length) return courseId ? <AppText variant="caption" tone="muted">這張卡還沒有區塊，同步的教材會放在整張卡最前面。</AppText> : null;
  return <Chips title="放進哪個區塊" label="放進哪個區塊" options={[{ key: "", label: "不放區塊（最前面）" }, ...blocks.map((b) => ({ key: b.id, label: b.title }))]} value={value} onChange={onChange} />;
}

/**
 * 每份 YouTube 同步清單自己的「自動同步」開關與週期（杜杜龍 2026-12-11）。
 * 週期最後一個選項是「永不」（杜杜龍 2026-12-23）：和上面的勾選是同一件事，選「永不」＝取消勾選、選其他週期＝打勾，兩邊一起變。
 * 設定頁與課程頁的新增／修改規則面板共用。
 */
export function SyncScheduleFields({ auto, setAuto, days, setDays, weekday, setWeekday }: { auto: boolean; setAuto: (v: boolean) => void; days: number; setDays: (v: number) => void; /** 指定每週星期幾（杜杜龍 2026-12-15）：-1＝不指定；有給才顯示。 */ weekday?: number; setWeekday?: (v: number) => void }) {
  const weekOn = auto && days === 7;
  return (
    <View style={{ gap: space.xs }}>
      <Check label="自動同步這份清單" value={auto} onChange={setAuto} />
      <Chips
        title="多久自動同步一次"
        label="多久自動同步一次"
        options={[...SYNC_DAY_OPTIONS.map((o) => ({ key: String(o.days), label: o.label })), { key: "never", label: "永不" }]}
        value={auto ? String(days) : "never"}
        onChange={(k) => {
          setAuto(k !== "never");
          if (k !== "never") setDays(Number(k));
        }}
      />
      {setWeekday ? (
        // 每週星期幾（杜杜龍 2026-12-15）：只有選「每週」時能選，其他週期灰色不能按。
        <View style={weekOn ? null : { opacity: 0.45 }} pointerEvents={weekOn ? "auto" : "none"}>
          <Chips title="每週星期幾同步" label="每週星期幾同步" options={[{ key: "-1", label: "不指定" }, ...[1, 2, 3, 4, 5, 6, 0].map((d) => ({ key: String(d), label: `週${WEEKDAY_NAMES[d]}` }))]} value={String(weekday ?? -1)} onChange={(k) => setWeekday(Number(k))} />
        </View>
      ) : null}
      <AppText variant="caption" tone="muted">{!auto ? "永不自動同步：這份清單只在你按「同步」時才更新。" : weekOn && (weekday ?? -1) >= 0 ? `每週${WEEKDAY_NAMES[weekday!]}（台灣時間）自動同步一次（設定頁的自動同步總開關也要開著）。` : "距離上次同步超過這個時間，系統會自動同步一次（設定頁的自動同步總開關也要開著）。"}</AppText>
    </View>
  );
}

/**
 * 同步清單卡片的標題列＋上移／下移（杜杜龍 2026-12-15「讓我可以移動每個區塊的清單上下」）：
 * YouTube 清單、雲端資料夾、網頁檔案三頁共用；按了把整份新順序存到 `PUT /admin/{kind}-syncs-order`，再重新讀取。最上面不能上移、最下面不能下移（灰色）。
 */
export function SyncCardTitle({ title, kind, ids, index, onMoved }: { title: string; kind: "youtube" | "drive" | "page"; ids: string[]; index: number; onMoved: () => void }) {
  const move = async (d: -1 | 1) => {
    const j = index + d;
    if (j < 0 || j >= ids.length) return;
    const next = [...ids];
    [next[index], next[j]] = [next[j]!, next[index]!];
    try {
      await api("PUT", `/admin/${kind}-syncs-order`, { ids: next });
      onMoved();
    } catch (e) {
      flashText((e as Error).message);
    }
  };
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: space.xs }}>
      <AppText variant="headline" style={{ flex: 1, minWidth: 0 }}>{title}</AppText>
      <IconButton icon="arrow-up" label="上移" disabled={index === 0} onPress={() => void move(-1)} />
      <IconButton icon="arrow-down" label="下移" disabled={index === ids.length - 1} onPress={() => void move(1)} />
    </View>
  );
}
