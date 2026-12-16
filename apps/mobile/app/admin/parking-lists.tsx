import * as Clipboard from "expo-clipboard";
import { useRef, useState } from "react";
import { StyleSheet, TextInput, View } from "react-native";
import { api } from "@/api/client";
import { Tool } from "@/features/admin/center-parking-field";
import { centerTitle } from "@/features/format";
import { canUseSuperPage } from "@/features/perm/access";
import { NO_AUTOFILL } from "@/lib/no-autofill";
import { useUnsavedPrompt } from "@/lib/settings-page";
import { useApi, useSession } from "@/state/session";
import { useTheme } from "@/theme/theme";
import { minTouch, radius, space, type } from "@/theme/tokens";
import { AppText, Button, Card, EmptyState, ErrorView, Fold, LoadingView, NoticeBox, Screen, SettingsFooter } from "@/ui";
import { flashText } from "@/ui/flash-notice";

export type ParkingList = { id: string; name: string; entries: string[]; centers: string[] };
type Entry = { name: string; url: string };
type Draft = { id?: string; name: string; entries: Entry[]; centers: string[] };

const toEntry = (line: string): Entry => {
  const [a = "", ...rest] = line.split("｜");
  const url = rest.join("｜").trim();
  return /^https?:\/\//i.test(a) && !url ? { name: "", url: a } : { name: a.trim(), url };
};
const fromServer = (ls: ParkingList[]): Draft[] => ls.map((l) => ({ id: l.id, name: l.name, entries: l.entries.map(toEntry), centers: l.centers }));
const move = <T,>(r: T[], i: number, d: -1 | 1): T[] => {
  const to = i + d;
  if (to < 0 || to >= r.length) return r;
  const n = [...r];
  [n[i], n[to]] = [n[to]!, n[i]!];
  return n;
};

/**
 * 設定 › 停車場清單（杜杜龍 2026-12-16，超級管理員）：附近好幾個中心共用的停車場打包成一份清單（名稱＋地圖網址）。
 * 中心在「編輯 › 基本資料 › 停車資訊」按「從停車場清單帶入」選清單，步行分鐘各中心自己填。
 * 這裡改了清單，用它的中心自動更新名稱與網址（分鐘保留）。一頁一個儲存鈕。
 */
export default function ParkingListsScreen() {
  const { c } = useTheme();
  const { member } = useSession();
  const ok = canUseSuperPage(member, "admin/parking-lists");
  const res = useApi<{ lists: ParkingList[] }>(ok ? "/parking-lists" : null);
  const [draft, setDraft] = useState<Draft[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const saveRef = useRef<() => Promise<boolean>>(async () => true);
  useUnsavedPrompt({ dirty: draft !== null, save: () => saveRef.current(), discard: () => setDraft(null) });
  if (!ok) return <Screen header={false}><EmptyState icon="lock-closed-outline" title="只有超級管理員可以設定" /></Screen>;
  if (!res.data) return <Screen header={false}>{res.error ? <ErrorView message={res.error} onRetry={res.reload} /> : <LoadingView />}</Screen>;
  const cur = draft ?? fromServer(res.data.lists);
  const setList = (i: number, patch: Partial<Draft>) => setDraft(cur.map((l, j) => (j === i ? { ...l, ...patch } : l)));
  const setEntry = (i: number, k: number, patch: Partial<Entry>) => setList(i, { entries: cur[i]!.entries.map((e, j) => (j === k ? { ...e, ...patch } : e)) });
  const save = async (): Promise<boolean> => {
    setErr(null);
    const bad = cur.findIndex((l) => !l.name.trim());
    if (bad >= 0) return (setErr(`第 ${bad + 1} 份清單還沒有名稱`), false);
    setBusy(true);
    try {
      const r = await api<{ updated: number }>("PUT", "/admin/parking-lists", { lists: cur.map((l) => ({ id: l.id, name: l.name, entries: l.entries.filter((e) => e.name.trim() || e.url) })) });
      await res.reload();
      setDraft(null);
      flashText(r.updated ? `已儲存停車場清單，${r.updated} 個中心一起更新` : "已儲存停車場清單");
      return true;
    } catch (e) {
      setErr((e as Error).message);
      return false;
    } finally {
      setBusy(false);
    }
  };
  saveRef.current = save;
  const paste = async (i: number, k: number) => {
    setErr(null);
    try {
      const text = (await Clipboard.getStringAsync()).trim().slice(0, 300);
      if (!/^https:\/\/\S+$/i.test(text)) return setErr("剪貼簿裡不是 https 開頭的網址，請先複製地圖連結");
      setEntry(i, k, { url: text });
      if (!cur[i]!.entries[k]!.name.trim()) {
        const t = await api<{ title: string | null }>("GET", `/admin/link-title?url=${encodeURIComponent(text)}`).catch(() => null);
        const name = (t?.title ?? "").replace(/｜/g, " ").trim().slice(0, 60);
        if (name) setDraft((d) => (d ?? cur).map((l, j) => (j === i ? { ...l, entries: l.entries.map((e, m) => (m === k && !e.name.trim() ? { ...e, name } : e)) } : l)));
      }
    } catch {
      setErr("無法讀取剪貼簿，請允許瀏覽器的貼上權限");
    }
  };
  return (
    <Screen header={false} footer={<SettingsFooter dirty={draft !== null} saving={busy} onSave={() => void save()} onDiscard={() => setDraft(null)} />}>
      <NoticeBox text="附近好幾個中心共用的停車場，打包成一份清單。中心在「編輯 › 基本資料 › 停車資訊」按「從停車場清單帶入」選清單，步行分鐘各中心自己填。這裡改了清單，用它的中心會一起更新名稱與網址（分鐘保留）。" />
      {cur.length === 0 ? <EmptyState icon="car-outline" title="還沒有停車場清單" /> : null}
      {cur.map((l, i) => (
        <Fold key={l.id ?? `new-${i}`} title={l.name.trim() || `清單 ${i + 1}（還沒有名稱）`} subtitle={`${l.entries.length} 個停車場${l.centers.length ? `・${l.centers.length} 個中心使用中` : ""}`} defaultOpen={!l.id}>
          <View style={{ gap: space.sm }}>
            <TextInput {...NO_AUTOFILL}
              value={l.name}
              onChangeText={(t) => setList(i, { name: t.slice(0, 40) })}
              placeholder="清單名稱，例如：台北民權西路"
              placeholderTextColor={c.textMuted}
              accessibilityLabel={`第 ${i + 1} 份清單名稱`}
              style={[styles.input, type.body, { color: c.text, borderColor: c.border, backgroundColor: c.surface }]}
            />
            <AppText variant="caption" tone="muted">
              使用中的中心：{l.centers.length ? l.centers.map(centerTitle).join("、") : "還沒有"}
            </AppText>
            {l.entries.map((e, k) => (
              <Card key={k} style={{ gap: space.xs }}>
                <TextInput {...NO_AUTOFILL}
                  value={e.name}
                  onChangeText={(t) => setEntry(i, k, { name: t.slice(0, 60) })}
                  placeholder="停車場名稱，例如：冠價停車場"
                  placeholderTextColor={c.textMuted}
                  accessibilityLabel={`第 ${k + 1} 個停車場名稱`}
                  style={[styles.input, type.body, { color: c.text, borderColor: c.border, backgroundColor: c.surface }]}
                />
                <View style={styles.tools}>
                  <AppText variant="caption" tone="muted" style={{ flex: 1 }} numberOfLines={1}>
                    {e.url ? "✓ 已貼上地圖網址" : "還沒有地圖網址"}
                  </AppText>
                  <Tool icon="arrow-up" label={`第 ${k + 1} 個上移`} disabled={k === 0} onPress={() => setList(i, { entries: move(l.entries, k, -1) })} />
                  <Tool icon="arrow-down" label={`第 ${k + 1} 個下移`} disabled={k === l.entries.length - 1} onPress={() => setList(i, { entries: move(l.entries, k, 1) })} />
                  <Tool icon="clipboard-outline" label={`第 ${k + 1} 個貼上網址`} active={!!e.url} onPress={() => void paste(i, k)} />
                  <Tool icon="close-circle-outline" label={`第 ${k + 1} 個清除網址`} disabled={!e.url} onPress={() => setEntry(i, k, { url: "" })} />
                  <Tool icon="trash-outline" label={`刪除第 ${k + 1} 個停車場`} danger onPress={() => setList(i, { entries: l.entries.filter((_, j) => j !== k) })} />
                </View>
              </Card>
            ))}
            <View style={styles.row}>
              <Button variant="secondary" icon="add" label="新增停車場" disabled={l.entries.length >= 10} onPress={() => setList(i, { entries: [...l.entries, { name: "", url: "" }] })} />
              <Button variant="danger" icon="trash-outline" label="刪除這份清單" onPress={() => setDraft(cur.filter((_, j) => j !== i))} />
            </View>
            {l.centers.length ? <AppText variant="caption" tone="muted">刪除清單後，使用中的中心保留目前的停車資訊，改成自己編輯。</AppText> : null}
          </View>
        </Fold>
      ))}
      <Button icon="add-circle-outline" label="新增停車場清單" onPress={() => setDraft([...cur, { name: "", entries: [{ name: "", url: "" }], centers: [] }])} fullWidth />
      {err ? <NoticeBox tone="danger" text={err} /> : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  input: { minHeight: minTouch, borderWidth: 1, borderRadius: radius.md, paddingHorizontal: space.md },
  tools: { flexDirection: "row", alignItems: "center", gap: 6 },
  row: { flexDirection: "row", flexWrap: "wrap", gap: space.sm },
});
