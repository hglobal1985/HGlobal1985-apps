import Ionicons from "@expo/vector-icons/Ionicons";
import { router } from "expo-router";
import { useState } from "react";
import { Platform, Pressable, StyleSheet, View } from "react-native";
import { canUsePage } from "@/features/perm/access";
import { api, download, type ReconcileReport, type ReconcileRow } from "@/api/client";
import { dateTime, ntd } from "@/features/format";
import { useApi, useSession } from "@/state/session";
import { useTheme } from "@/theme/theme";
import { minTouch, radius, space } from "@/theme/tokens";
import { AppText, Button, Card, Chips, DateSelect, EmptyState, ErrorView, LoadingView, NoticeBox, Pill, Screen, Section, SegmentTabs } from "@/ui";
import { flashText } from "@/ui/flash-notice";

const tw = (d: Date) => new Date(d.getTime() + 8 * 3600 * 1000).toISOString().slice(0, 10);
const monthStart = (d: string) => `${d.slice(0, 8)}01`;
const monthEnd = (y: number, m: number) => tw(new Date(Date.UTC(y, m, 0, 0)));
type State = "open" | "done" | "all";
const ALL = "__all";

/**
 * 設定 > 對帳（杜杜龍 2026-12-06 通知重新規劃第 2 階段，第 4 題 B：各中心窗口各自收款）：
 * 期間內「已確認收款並開通」的付費報名，依收款人、收款方式小計；勾選後「標記已對帳」；可匯出 Excel。
 * 不在網站內收款，只做對帳。看得到的範圍與報名審核相同。
 */
export default function ReconcileScreen() {
  const { c } = useTheme();
  const { member } = useSession();
  const today = tw(new Date());
  const [from, setFrom] = useState(monthStart(today));
  const [to, setTo] = useState(today);
  const [state, setState] = useState<State>("open");
  const [who, setWho] = useState(ALL);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const allowed = canUsePage(member, "admin/reconcile", !!member?.reviewer);
  const qs = `from=${from}&to=${to}&state=${state}`;
  const r = useApi<ReconcileReport>(allowed && from && to ? `/admin/reconcile?${qs}` : null);
  const rows = (r.data?.rows ?? []).filter((x) => who === ALL || x.collector === who);
  const chosen = rows.filter((x) => picked.has(x.id));
  const undo = chosen.length > 0 && chosen.every((x) => x.reconciledAt);

  const mark = async () => {
    if (!chosen.length) return;
    setBusy(true);
    setMsg(null);
    try {
      const res = await api<{ changed: number }>("POST", "/admin/reconcile", { ids: chosen.map((x) => x.id), done: !undo });
      flashText(undo ? `已取消 ${res.changed} 筆的對帳` : `已標記 ${res.changed} 筆已對帳`);
      setPicked(new Set());
      r.reload();
    } catch (e) {
      setMsg((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  // 下方固定一列：全選／標記已對帳（手機單手按得到）。頁面本身的狀態，直接用 Screen 的 footer 參數。
  const footer =
    rows.length ? (
      <View style={styles.footer}>
        <View style={{ flex: 1 }}>
          <Button variant="secondary" label={chosen.length === rows.length ? "全部取消勾選" : "全選"} onPress={() => setPicked(chosen.length === rows.length ? new Set() : new Set(rows.map((x) => x.id)))} fullWidth />
        </View>
        <View style={{ flex: 1.4 }}>
          <Button label={undo ? `取消對帳（${chosen.length}）` : `標記已對帳（${chosen.length}）`} icon="checkmark-done" loading={busy} disabled={busy || !chosen.length} onPress={mark} fullWidth />
        </View>
      </View>
    ) : null;
  if (!allowed) return <Screen header={false}><EmptyState icon="lock-closed-outline" title="需要審核權限" /></Screen>;

  const y = Number(today.slice(0, 4));
  const m = Number(today.slice(5, 7));
  const presets: { key: string; label: string; range: [string, string] }[] = [
    { key: "this", label: "本月", range: [monthStart(today), today] },
    { key: "last", label: "上個月", range: [`${m === 1 ? y - 1 : y}-${String(m === 1 ? 12 : m - 1).padStart(2, "0")}-01`, monthEnd(y, m - 1)] },
    { key: "year", label: "今年", range: [`${y}-01-01`, today] },
  ];
  const preset = presets.find((p) => p.range[0] === from && p.range[1] === to)?.key ?? "";
  const exportCsv = async () => {
    setBusy(true);
    setMsg(null);
    try {
      await download(`/admin/reconcile.csv?${qs}`, `對帳-${from}至${to}.csv`);
    } catch (e) {
      setMsg((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const toggle = (id: string) =>
    setPicked((p) => {
      const n = new Set(p);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  const t = r.data?.total;

  return (
    <Screen header={false} footer={footer}>
      <Section fold title="期間（依確認收款的日期）">
        <Chips perm="preset" label="快速選擇" options={presets.map((p) => ({ key: p.key, label: p.label }))} value={preset} onChange={(k) => { const p = presets.find((x) => x.key === k)!; setFrom(p.range[0]); setTo(p.range[1]); setPicked(new Set()); }} />
        <DateSelect label="開始日期" value={from} clearable={false} onChange={(v) => (setFrom(v), setPicked(new Set()))} />
        <DateSelect label="結束日期" value={to} clearable={false} onChange={(v) => (setTo(v), setPicked(new Set()))} />
      </Section>
      <SegmentTabs perm="state" options={[{ key: "open", label: "未對帳" }, { key: "done", label: "已對帳" }, { key: "all", label: "全部" }]} value={state} onChange={(k) => (setState(k), setPicked(new Set()), setWho(ALL))} />
      {r.error && !r.data ? <ErrorView message={r.error} onRetry={r.reload} /> : null}
      {r.loading && !r.data ? <LoadingView /> : null}
      {t ? (
        <Card style={{ gap: space.xs }}>
          <AppText variant="caption" tone="muted">
            合計（{state === "open" ? "未對帳" : state === "done" ? "已對帳" : "全部"}）
          </AppText>
          <AppText variant="title" style={{ fontVariant: ["tabular-nums"] }}>
            {ntd(t.amount)}・{t.count} 筆
          </AppText>
          {state === "all" && t.open ? (
            <AppText variant="callout" tone="warning">
              其中未對帳 {t.open} 筆・{ntd(t.openAmount)}
            </AppText>
          ) : null}
          {r.data!.byMethod.length ? (
            <AppText variant="callout" tone="muted">
              {r.data!.byMethod.map((x) => `${x.key} ${ntd(x.amount)}`).join("・")}
            </AppText>
          ) : null}
        </Card>
      ) : null}
      {r.data?.byCollector.length ? (
        <Section title="依收款人小計（點一下只看這位）">
          <Card style={{ paddingVertical: 0 }}>
            {[{ key: ALL, count: t!.count, amount: t!.amount }, ...r.data.byCollector].map((x, i) => {
              const on = who === x.key;
              return (
                <Pressable
                  key={x.key}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: on }}
                  onPress={() => (setWho(x.key), setPicked(new Set()))}
                  style={[styles.sumRow, i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.border }, on && { backgroundColor: c.accentSoft }]}
                >
                  <Ionicons name={on ? "radio-button-on" : "radio-button-off"} size={20} color={on ? c.accent : c.textMuted} />
                  <AppText variant="headline" style={{ flex: 1 }} numberOfLines={1}>
                    {x.key === ALL ? "全部收款人" : x.key}
                  </AppText>
                  <AppText variant="callout" tone="muted">
                    {x.count} 筆
                  </AppText>
                  <AppText variant="headline" style={{ fontVariant: ["tabular-nums"], minWidth: 96, textAlign: "right" }}>
                    {ntd(x.amount)}
                  </AppText>
                </Pressable>
              );
            })}
          </Card>
        </Section>
      ) : null}
      {r.data && !rows.length ? <EmptyState icon="checkmark-done-outline" title={state === "open" ? "這段期間都對完帳了" : "這段期間沒有資料"} /> : null}
      {rows.map((x) => (
        <Row key={x.id} row={x} on={picked.has(x.id)} onToggle={() => toggle(x.id)} />
      ))}
      {r.data?.truncated ? <NoticeBox text="資料太多，只顯示最新 3000 筆；請縮短期間，或匯出 Excel。" /> : null}
      {Platform.OS === "web" ? (
        <>
          <AppText variant="caption" tone="muted">
            匯出的檔案是 CSV 格式，可用 Excel 開啟，最後附收款人小計。
          </AppText>
          <Button variant="secondary" icon="download-outline" label="匯出 Excel" loading={busy} disabled={!r.data} onPress={exportCsv} fullWidth />
        </>
      ) : (
        <NoticeBox text="匯出 Excel 請在網頁版操作。" />
      )}
      {msg ? <NoticeBox tone="danger" text={msg} /> : null}
    </Screen>
  );
}

function Row({ row, on, onToggle }: { row: ReconcileRow; on: boolean; onToggle: () => void }) {
  const { c } = useTheme();
  return (
    <Card style={[{ gap: 4 }, on && { borderColor: c.accent }]}>
      <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: on }} accessibilityLabel={`勾選 ${row.memberName} ${row.title}`} onPress={onToggle} style={styles.rowHead}>
        <Ionicons name={on ? "checkbox" : "square-outline"} size={28} color={on ? c.accent : c.textMuted} />
        <View style={{ flex: 1, gap: 2 }}>
          <AppText variant="headline" numberOfLines={2}>
            {row.legalName && row.legalName !== row.memberName ? `${row.legalName}（${row.memberName}）` : row.memberName}・{row.title}
          </AppText>
          <AppText variant="callout" style={{ fontVariant: ["tabular-nums"] }}>
            {ntd(row.paidTwd)}（{row.payMethod}）・收款人 {row.collector}
          </AppText>
          {row.paidTwd !== row.totalTwd ? (
            <AppText variant="caption" tone="warning">
              應繳 {ntd(row.totalTwd)}，實收不同
            </AppText>
          ) : null}
          <AppText variant="caption" tone="muted">
            {row.centerLabel ? `${row.centerLabel}・` : ""}確認收款 {row.paidAt ? dateTime(row.paidAt) : ""}
          </AppText>
          {row.report ? (
            <AppText variant="caption" tone="muted">
              學員回報：{row.report}
            </AppText>
          ) : null}
        </View>
        {row.reconciledAt ? <Pill label="已對帳" tone="success" /> : null}
      </Pressable>
      <Button variant="ghost" label="查看報名" onPress={() => router.push(`/admin/orders/${row.id}`)} />
    </Card>
  );
}

const styles = StyleSheet.create({
  footer: { flexDirection: "row", gap: space.sm },
  sumRow: { flexDirection: "row", alignItems: "center", gap: space.sm, minHeight: minTouch + 4, paddingHorizontal: space.sm, borderRadius: radius.sm },
  rowHead: { flexDirection: "row", alignItems: "flex-start", gap: space.sm, minHeight: minTouch },
});
