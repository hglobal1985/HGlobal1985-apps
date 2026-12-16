import * as Clipboard from "expo-clipboard";
import { useEffect, useRef, useState } from "react";
import { Pressable, StyleSheet, TextInput, View } from "react-native";
import { api } from "@/api/client";
import { useSheetSave } from "@/features/course-edit/edit-sheet";
import { useTheme } from "@/theme/theme";
import { minTouch, radius, space, type } from "@/theme/tokens";
import { AppText, Button, Icon, SheetRow, type IconName } from "@/ui";
import { useApi } from "@/state/session";
import { flashText } from "@/ui/flash-notice";
import { NO_AUTOFILL } from "@/lib/no-autofill";
import { splitWalk } from "@/features/courses/center-schedule";

/** 停車資訊多筆（存成換行分隔；每筆「名稱｜網址｜步行分鐘」，網址與分鐘可省略）。 */
export const parkingLines = (s?: string | null) => (s ?? "").split("\n").map((x) => x.trim()).filter(Boolean);
type Row = { name: string; url: string; walk: string };
type ParkingListLite = { id: string; name: string; entries: string[]; centers: string[] };
const EMPTY: Row = { name: "", url: "", walk: "" };
const toRow = (line: string): Row => {
  const { rest: parts, walk } = splitWalk(line);
  const [a, ...rest] = parts;
  const a1 = (a ?? "").trim();
  const w = walk ? String(walk) : "";
  if (!rest.length && /^https?:\/\//i.test(a1)) return { name: "", url: a1, walk: w };
  return { name: a1, url: rest.join("｜").trim(), walk: w };
};
const toLine = (r: Row) => {
  const name = r.name.replace(/｜/g, " ").trim();
  const url = r.url.trim();
  const base = name && url ? `${name}｜${url}` : name || url;
  // 步行分鐘（杜杜龍 2026-12-16）：放最後一段；只有名稱時中間留空（「名稱｜｜5」）。
  const w = /^\d{1,2}$/.test(r.walk) && +r.walk >= 1 && +r.walk <= 60 ? String(+r.walk) : "";
  if (!base || !w) return base;
  return url ? `${base}｜${w}` : `${base}｜｜${w}`;
};

const move = (r: Row[], i: number, d: -1 | 1) => {
  const to = i + d;
  if (to < 0 || to >= r.length) return r;
  const n = [...r];
  [n[i], n[to]] = [n[to]!, n[i]!];
  return n;
};

/** 圖示鈕（沒有文字）：44×44 好按；active＝深綠底（例如已經貼過網址）。 */
export function Tool({ icon, label, onPress, disabled, danger, active }: { icon: IconName; label: string; onPress: () => void; disabled?: boolean; danger?: boolean; active?: boolean }) {
  const { c } = useTheme();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled: !!disabled }} disabled={disabled} onPress={onPress} hitSlop={2} style={[styles.tool, { backgroundColor: active ? c.accent : c.surface, borderColor: danger ? c.danger : c.border, opacity: disabled ? 0.35 : 1 }]}>
      <Icon name={icon} size={20} color={danger ? c.danger : active ? c.textOnAccent : c.accentText} />
    </Pressable>
  );
}

/**
 * 中心停車資訊（杜杜龍 2026-12-11：可以新增多筆；是網址的那一列在課表卡上變成可點的連結）。
 * 每筆一個輸入框、右邊可刪；「＋新增一筆」最多 10 筆；按「儲存停車資訊」一次存全部（空白的自動略過）。
 */
export function CenterParkingField({ center, current, onSaved }: { center: string; current: string; onSaved: () => void }) {
  const { c } = useTheme();
  const init = (): Row[] => (parkingLines(current).length ? parkingLines(current).map(toRow) : [{ ...EMPTY }]);
  const [rows, setRows] = useState<Row[]>(init);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  // 停車場清單（杜杜龍 2026-12-16）：附近中心共用的停車場打包成清單（設定 › 停車場清單）；選了清單，名稱與網址跟著清單，這裡只填步行分鐘。
  const lists = useApi<{ lists: ParkingListLite[] }>("/parking-lists");
  const all = lists.data?.lists ?? [];
  const linked = all.find((l) => l.centers.includes(center))?.id ?? "";
  const [listId, setListId] = useState(linked);
  const [picking, setPicking] = useState(false);
  const list = all.find((l) => l.id === listId) ?? null;
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => (setRows(init()), setListId(linked)), [current, linked]);
  /** 套用清單：名稱與網址用清單的，步行分鐘照原本填的（依名稱，再依網址對回去）。 */
  const pickList = (l: ParkingListLite) => {
    setRows((old) => {
      const next = l.entries.map((e) => {
        const p = toRow(e);
        const hit = old.find((o) => o.name && o.name === p.name) ?? old.find((o) => o.url && o.url === p.url);
        return { name: p.name, url: p.url, walk: hit?.walk ?? "" };
      });
      return next.length ? next : [{ ...EMPTY }];
    });
    setListId(l.id);
    setPicking(false);
  };
  const cleaned = rows.map(toLine).filter(Boolean);
  // 貼上網址、名稱還空著：自動抓網址的標題當名稱（Google 地圖取地點名稱；杜杜龍 2026-12-11）。抓不到就留空讓人自己填。
  const [fetching, setFetching] = useState<Record<number, boolean>>({});
  const timers = useRef<Record<number, ReturnType<typeof setTimeout>>>({});
  const autoName = (i: number, url: string) => {
    clearTimeout(timers.current[i]);
    if (!/^https:\/\/\S+\.\S+/i.test(url)) return;
    timers.current[i] = setTimeout(() => {
      setFetching((f) => ({ ...f, [i]: true }));
      api<{ title: string | null }>("GET", `/admin/link-title?url=${encodeURIComponent(url)}`)
        .then((r) => {
          const t = (r.title ?? "").replace(/｜/g, " ").trim().slice(0, 60);
          if (t) setRows((rs) => rs.map((x, j) => (j === i && !x.name.trim() && x.url === url ? { ...x, name: t } : x)));
        })
        .catch(() => undefined)
        .finally(() => setFetching((f) => ({ ...f, [i]: false })));
    }, 500);
  };
  // 貼上網址：讀剪貼簿；不是 https 網址就提示；貼好後名稱空著就自動抓名稱。
  const pasteUrl = async (i: number) => {
    setErr(null);
    try {
      const text = (await Clipboard.getStringAsync()).trim().slice(0, 300);
      if (!/^https:\/\/\S+$/i.test(text)) return setErr("剪貼簿裡不是 https 開頭的網址，請先複製地圖連結");
      setRows((r) => r.map((x, j) => (j === i ? { ...x, url: text } : x)));
      if (!rows[i]?.name.trim()) autoName(i, text);
    } catch {
      setErr("無法讀取剪貼簿，請允許瀏覽器的貼上權限");
    }
  };
  const dirty = cleaned.join("\n") !== parkingLines(current).join("\n") || listId !== linked;
  const save = async () => {
    setBusy(true);
    setErr(null);
    try {
      const r = await api<{ synced?: string[] }>("PUT", `/admin/center-info?center=${encodeURIComponent(center)}`, { parking: cleaned, ...(listId ? { parkingList: listId } : {}) });
      onSaved();
      const also = r.synced?.length ? `，同地址的 ${r.synced.length} 個中心也一起更新` : "";
      flashText(`${cleaned.length ? "已更新停車資訊" : "已清除停車資訊"}${also}`);
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  useSheetSave({ label: "儲存停車資訊", onPress: save, busy, dirty });
  return (
    <View style={{ gap: space.xs }}>
      <AppText variant="callout">停車資訊</AppText>
      {/* 停車場清單（杜杜龍 2026-12-16）：從清單帶入；用清單時名稱與網址灰色不能改（到設定頁改），只填步行分鐘。 */}
      {list ? (
        <View style={[styles.listBox, { borderColor: c.accent, backgroundColor: c.surface }]}>
          <AppText variant="callout" style={{ fontWeight: "700" }}>🅿️ 使用停車場清單「{list.name}」</AppText>
          <AppText variant="caption" tone="muted">名稱與網址跟著清單（到「設定 › 停車場清單」修改），這裡只填步行分鐘。</AppText>
          <View style={styles.row}>
            <Button variant="secondary" label="換一份清單" disabled={busy} onPress={() => setPicking((p) => !p)} />
            <Button variant="ghost" label="不使用清單" disabled={busy} onPress={() => setListId("")} />
          </View>
        </View>
      ) : (
        <Button variant="secondary" icon="list-outline" label="從停車場清單帶入" disabled={busy || !all.length} onPress={() => setPicking((p) => !p)} fullWidth />
      )}
      {!list && lists.data && !all.length ? <AppText variant="caption" tone="muted">還沒有停車場清單（超級管理員到「設定 › 停車場清單」建立）。</AppText> : null}
      {picking ? (
        <View style={[styles.pick, { borderColor: c.accent }]}>
          {all.map((l) => (
            <SheetRow key={l.id} title={l.name} subtitle={`${l.entries.length} 個停車場：${l.entries.map((e) => toRow(e).name || "（沒有名稱）").join("、")}`} chevron={false} onPress={() => pickList(l)} />
          ))}
        </View>
      ) : null}
      <AppText variant="caption" tone="muted">
        可以填多筆。每筆填「名稱」，也可以填「步行到中心約幾分鐘」；有地圖網址就按剪貼簿圖示貼上（名稱空著時會自動抓網址的名稱），課表卡上會出現「導航 ›」可以點開；只填名稱＝文字提醒（例如「大樓無停車位，請勿停騎樓」）。
      </AppText>
      {rows.map((v, i) => (
        <View key={i} style={[styles.item, { borderColor: c.border }]}>
          <TextInput {...NO_AUTOFILL}
            editable={!list}
            value={v.name}
            onChangeText={(t) => setRows((r) => r.map((x, j) => (j === i ? { ...x, name: t.slice(0, 60) } : x)))}
            placeholder={fetching[i] ? "正在抓取網址的名稱…" : "名稱，例如：嘉豐公有停車場"}
            placeholderTextColor={c.textMuted}
            accessibilityLabel={`停車資訊第 ${i + 1} 筆名稱`}
            style={[styles.input, type.body, { color: list ? c.textMuted : c.text, borderColor: c.border, backgroundColor: list ? c.surfaceMuted : c.surface }]}
          />
          {/* 步行到中心幾分鐘（杜杜龍 2026-12-16）：可不填，只收 1～60；課表卡在名稱下方顯示「步行約 N 分鐘到中心」。 */}
          <View style={styles.walkRow}>
            <AppText variant="caption" tone="muted">步行到中心約</AppText>
            <TextInput {...NO_AUTOFILL}
              value={v.walk}
              onChangeText={(t) => setRows((r) => r.map((x, j) => (j === i ? { ...x, walk: t.replace(/\D/g, "").slice(0, 2) } : x)))}
              keyboardType="number-pad"
              inputMode="numeric"
              placeholder="不填"
              placeholderTextColor={c.textMuted}
              accessibilityLabel={`停車資訊第 ${i + 1} 筆步行到中心幾分鐘`}
              style={[styles.input, styles.walkInput, type.body, { color: c.text, borderColor: c.border, backgroundColor: c.surface }]}
            />
            <AppText variant="caption" tone="muted">分鐘</AppText>
            {v.walk && (+v.walk < 1 || +v.walk > 60) ? <AppText variant="caption" tone="danger">請填 1～60</AppText> : null}
          </View>
          {/* 網址不顯示（杜杜龍 2026-12-11）：只有圖示鈕——上移、下移、貼上網址、清除網址、刪除這一筆（並排，沒有文字）。 */}
          <View style={styles.tools}>
            <AppText variant="caption" tone="muted" style={{ flex: 1 }} numberOfLines={1}>
              {v.url ? "✓ 已貼上地圖網址" : "還沒有地圖網址"}
            </AppText>
            <Tool icon="arrow-up" label={`第 ${i + 1} 筆上移`} disabled={!!list || i === 0} onPress={() => setRows((r) => move(r, i, -1))} />
            <Tool icon="arrow-down" label={`第 ${i + 1} 筆下移`} disabled={!!list || i === rows.length - 1} onPress={() => setRows((r) => move(r, i, 1))} />
            <Tool icon="clipboard-outline" label={`第 ${i + 1} 筆貼上網址`} active={!!v.url} disabled={!!list} onPress={() => void pasteUrl(i)} />
            <Tool icon="close-circle-outline" label={`第 ${i + 1} 筆清除網址`} disabled={!!list || !v.url} onPress={() => setRows((r) => r.map((x, j) => (j === i ? { ...x, url: "" } : x)))} />
            <Tool icon="trash-outline" label={`刪除第 ${i + 1} 筆`} danger disabled={!!list} onPress={() => setRows((r) => (r.length > 1 ? r.filter((_, j) => j !== i) : [{ ...EMPTY }]))} />
          </View>
        </View>
      ))}
      <View style={styles.row}>
        {rows.length < 10 ? <Button variant="ghost" label="＋新增一筆" disabled={busy || !!list} onPress={() => setRows((r) => [...r, { ...EMPTY }])} /> : null}
      </View>
      {err ? (
        <AppText variant="caption" tone="danger">
          {err}
        </AppText>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  item: { gap: space.xs, borderWidth: 1, borderRadius: radius.md, padding: space.xs },
  tools: { flexDirection: "row", alignItems: "center", gap: 6 },
  tool: { width: 44, height: 44, borderRadius: radius.md, borderWidth: 1, alignItems: "center", justifyContent: "center" },
  input: { minHeight: minTouch, borderWidth: 1, borderRadius: radius.md, paddingHorizontal: space.md },
  del: { width: minTouch, height: minTouch, alignItems: "center", justifyContent: "center" },
  walkRow: { flexDirection: "row", alignItems: "center", gap: space.xs },
  walkInput: { width: 76, textAlign: "center", paddingHorizontal: space.xs },
  row: { flexDirection: "row", alignItems: "center", gap: space.sm, flexWrap: "wrap" },
  listBox: { gap: space.xs, borderWidth: 2, borderRadius: radius.md, padding: space.sm },
  pick: { borderWidth: 2, borderRadius: radius.md, overflow: "hidden" },
});
