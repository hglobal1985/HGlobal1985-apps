import { NO_AUTOFILL } from "@/lib/no-autofill";
import { useEffect, useRef, useState } from "react";
import { StyleSheet, TextInput, View } from "react-native";
import { api } from "@/api/client";
import { confirmDanger } from "@/features/confirm";
import { EditSheet } from "@/features/course-edit/edit-sheet";
import { useFeature } from "@/lib/app-mode";
import { useTheme } from "@/theme/theme";
import { radius, space, type } from "@/theme/tokens";
import { AppText, Button } from "@/ui";
import { flashText } from "@/ui/flash-notice";
import { centerShort } from "@/features/format";
import { useSeriesSettings } from "@/features/courses/series-settings";
import { BroadcastBand, BroadcastSheet } from "./broadcast-band";
import { useBroadcasts, type BroadcastItem } from "./use-broadcasts";
import { BroadcastComposer } from "./broadcast-composer";

/**
 * 「公告區」一整塊（黃色橫條＋點開的完整公告清單，有權限的人可在清單裡修改、刪除）：放在任何頁面封面正下方、頁面內容的第一個元素即可。
 * 中心頁：傳 center；該中心的課程頁、系列頁：傳 center 與／或 series（兩邊的公告一起輪播）。沒有公告就什麼都不顯示。
 * 杜杜龍 2026-11-21：公告模組化，之後新增任何頁面要放公告，只放這一個元件。
 */
export function BroadcastZone({ center, series, title, gutter, reloadKey, flush }: { /** 釘在封面下方（heroFooter）時傳 true。 */ flush?: boolean; center?: string; series?: string; title: string; gutter?: number; /** 頁面別處新增、修改公告後把這個數字加一，這裡就重新讀取。 */ reloadKey?: number }) {
  const bc = useBroadcasts({ center, series });
  const seriesSettings = useSeriesSettings();
  const [open, setOpen] = useState(false);
  const first = useRef(true);
  useEffect(() => {
    if (first.current) first.current = false;
    else bc.reload();
  }, [reloadKey]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!bc.data?.items.length) return null;
  return (
    <>
      <BroadcastBand flush={flush} items={bc.data.items} seconds={bc.data.seconds} onOpen={() => setOpen(true)} gutter={gutter} labelOf={(s) => (s === "center" && center ? centerShort(center) : s === "series" && series ? seriesSettings.titleOf(series) : "")} />
      {open ? <BroadcastSheet title={title} items={bc.data.items} onClose={() => setOpen(false)} onChanged={bc.reload} /> : null}
    </>
  );
}

/**
 * 首頁公告（跑馬燈）點開後：自己讀資料。
 * 杜杜龍 2026-12-15「點擊公告，可以修改公告」：有權限修改的人（超級管理員）點一下就直接打開「修改公告」面板（點到哪則改哪則）；
 * 其他人、或至尊模式（不顯示管理鈕）仍是完整公告清單。
 */
export function HomeBroadcastSheet({ onClose, onChanged, editId, add = false }: { onClose: () => void; onChanged: () => void; /** 點到的那則公告編號。 */ editId?: string; /** 直接開「新增首頁公告」（首頁沒有公告時，超級管理員點「＋ 新增首頁公告」）。 */ add?: boolean }) {
  const bc = useBroadcasts({ home: true });
  const adminEdit = useFeature("adminEdit");
  const [mode, setMode] = useState<"edit" | "list" | "add">(add ? "add" : "edit");
  const changed = () => (bc.reload(), onChanged());
  // 新增首頁公告（杜杜龍 2026-12-15：首頁公告只在首頁管理，其他頁面的＋與設定頁都不再有）。
  if (mode === "add") return <BroadcastComposer targets={[{ scope: "home", label: "首頁公告" }]} onClose={onClose} onDone={changed} />;
  if (!bc.data) return null;
  const target = editId ? bc.data.items.find((x) => x.id === editId) : undefined;
  if (mode === "edit" && target?.canEdit && adminEdit) return <BroadcastEditSheet item={target} onClose={onClose} onChanged={changed} onShowAll={() => setMode("list")} onAdd={() => setMode("add")} />;
  return <BroadcastSheet title="首頁公告" items={bc.data.items} onClose={onClose} onChanged={changed} />;
}

/** 修改一則公告（EditSheet：有改沒存時按取消、上一頁、返回手勢都會詢問）。 */
function BroadcastEditSheet({ item, onClose, onChanged, onShowAll, onAdd }: { item: BroadcastItem; onClose: () => void; onChanged: () => void; onShowAll: () => void; onAdd: () => void }) {
  const { c } = useTheme();
  const [text, setText] = useState(item.text);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const run = async (fn: () => Promise<unknown>, done: string) => {
    setBusy(true);
    setError(null);
    try {
      await fn();
      flashText(done);
      onChanged();
      onClose();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const save = () => (text.trim() ? run(() => api("PATCH", `/admin/broadcasts/${item.id}`, { text: text.trim() }), "已更新公告") : setError("公告內容不可空白"));
  const remove = async () => {
    if (!(await confirmDanger("刪除公告", "確定刪除這則公告？", "刪除"))) return;
    await run(() => api("DELETE", `/admin/broadcasts/${item.id}`), "已刪除公告");
  };
  return (
    <EditSheet title="修改首頁公告" onClose={onClose} onSave={() => void save()} dirty={text !== item.text} busy={busy} error={error}>
      <TextInput {...NO_AUTOFILL} value={text} onChangeText={setText} multiline maxLength={300} autoFocus accessibilityLabel="公告內容" placeholder="公告內容" placeholderTextColor={c.textMuted} style={[styles.input, type.body, { color: c.text, borderColor: c.border, backgroundColor: c.surface }]} />
      <AppText variant="caption" tone="muted">
        {`${text.length}/300 字`}
      </AppText>
      <View style={styles.btns}>
        <Button variant="secondary" icon="add" label="新增公告" disabled={busy || text !== item.text} onPress={onAdd} />
        <Button variant="secondary" label="看全部公告" disabled={busy} onPress={onShowAll} />
        <Button variant="ghost" label="刪除這則" disabled={busy} onPress={() => void remove()} />
      </View>
    </EditSheet>
  );
}

const styles = StyleSheet.create({
  input: { minHeight: 110, borderWidth: 1, borderRadius: radius.md, padding: space.md, textAlignVertical: "top" },
  btns: { flexDirection: "row", gap: space.sm, flexWrap: "wrap" },
});
