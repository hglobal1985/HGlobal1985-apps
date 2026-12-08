import Ionicons from "@expo/vector-icons/Ionicons";
import { useMemo, useState } from "react";
import { Image, Pressable, StyleSheet, useWindowDimensions, View } from "react-native";
import { resolveUrl } from "@/api/client";
import { EdmLightbox } from "@/features/courses/edm-viewer";
import { centerTitle } from "@/features/format";
import { useThumb } from "@/lib/thumb";
import { useApi, useSession } from "@/state/session";
import { useTheme } from "@/theme/theme";
import { minTouch, radius, space } from "@/theme/tokens";
import { AppText, Card, EmptyState, ErrorView, LoadingView, Screen, Section, SegmentTabs } from "@/ui";

type MonthInfo = { url: string; at: string; by: string };
type Row = { key: string; label: string; gone?: boolean; months: Record<string, MonthInfo> };
type Progress = { thisMonth: string; firstMonth: string; centers: Row[] };

const ymText = (ym: string) => `${ym.slice(0, 4)} 年 ${Number(ym.slice(5))} 月`;
const shift = (ym: string, d: number) => {
  const n = Number(ym.slice(0, 4)) * 12 + Number(ym.slice(5)) - 1 + d;
  return `${Math.floor(n / 12)}-${String((n % 12) + 1).padStart(2, "0")}`;
};
/** 上傳時間 → 台灣時間的「月/日」。 */
const dayText = (iso: string) => {
  const t = new Date(new Date(iso).getTime() + 8 * 3600_000);
  return Number.isNaN(t.getTime()) ? "" : `${t.getUTCMonth() + 1}/${t.getUTCDate()}`;
};

/**
 * 設定 › 課表上傳進度（杜杜龍 2026-12-08，超級管理員與總部秘書）：
 * 「本月進度」＝選一個月份，看哪些中心還沒上傳課表、哪些已上傳（上傳日期、上傳的人，點縮圖放大看）；
 * 「歷年紀錄」＝選一個年份，每個中心 12 個月的格子（綠＝有上傳），點綠格看那個月的課表。
 * 中心清單以中央會員系統為準；資料只讀不改（上傳課表仍在各中心頁）。
 */
export default function ScheduleProgressScreen() {
  const { c } = useTheme();
  const thumb = useThumb();
  const oneRow = useWindowDimensions().width >= 700; // 手機一列 6 格（兩列），格子才夠大好點；平板電腦一列 12 格
  const { member } = useSession();
  const allowed = !!member && (member.titles.includes("超級管理員") || member.titles.includes("總部秘書"));
  const { data, error, loading, reload } = useApi<Progress>(allowed ? "/admin/schedule-progress" : null);
  const [tab, setTab] = useState<"month" | "years">("month");
  const [ymPick, setYmPick] = useState<string | null>(null);
  const [yearPick, setYearPick] = useState<number | null>(null);
  const [view, setView] = useState<{ url: string; title: string } | null>(null);
  const rows = useMemo(() => (data?.centers ?? []).filter((r) => !r.gone || Object.keys(r.months).length), [data]);
  if (!allowed)
    return (
      <Screen header={false}>
        <EmptyState icon="lock-closed-outline" title="只有超級管理員與總部秘書可以查看" />
      </Screen>
    );
  if (!data) return <Screen header={false}>{error ? <ErrorView message={error} onRetry={reload} /> : loading ? <LoadingView /> : null}</Screen>;
  const ym = ymPick ?? data.thisMonth;
  const next = shift(data.thisMonth, 1); // 最多看到下個月（中心會提早上傳下個月的課表）
  const active = rows.filter((r) => !r.gone);
  const done = active.filter((r) => r.months[ym]);
  const todo = active.filter((r) => !r.months[ym]);
  const pct = active.length ? Math.round((done.length / active.length) * 100) : 0;
  const firstYear = Number(data.firstMonth.slice(0, 4));
  const lastYear = Number(next.slice(0, 4));
  const years = Array.from({ length: lastYear - firstYear + 1 }, (_, i) => lastYear - i);
  const year = yearPick ?? Number(data.thisMonth.slice(0, 4));
  const monthsOf = (y: number) => Array.from({ length: 12 }, (_, i) => `${y}-${String(i + 1).padStart(2, "0")}`);
  const arrow = (label: string, icon: "chevron-back" | "chevron-forward", to: string, off: boolean) => (
    <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled: off }} disabled={off} onPress={() => setYmPick(to)} style={[styles.arrow, { borderColor: c.border, backgroundColor: c.surface, opacity: off ? 0.35 : 1 }]}>
      <Ionicons name={icon} size={24} color={c.accentText} />
    </Pressable>
  );
  return (
    <Screen header={false}>
      <SegmentTabs options={[{ key: "month" as const, label: "本月進度" }, { key: "years" as const, label: "歷年紀錄" }]} value={tab} onChange={setTab} />
      {tab === "month" ? (
        <>
          <View style={styles.monthBar}>
            {arrow("上個月", "chevron-back", shift(ym, -1), ym <= data.firstMonth)}
            <View style={{ flex: 1, alignItems: "center" }}>
              <AppText variant="headline">{ymText(ym)}</AppText>
              {ym !== data.thisMonth ? (
                <Pressable accessibilityRole="button" onPress={() => setYmPick(null)} hitSlop={8}>
                  <AppText variant="caption" tone="accent">
                    回到這個月
                  </AppText>
                </Pressable>
              ) : null}
            </View>
            {arrow("下個月", "chevron-forward", shift(ym, 1), ym >= next)}
          </View>
          <Card style={{ gap: space.sm }}>
            <View style={{ flexDirection: "row", alignItems: "baseline", gap: space.sm }}>
              <AppText variant="title">
                {done.length}／{active.length}
              </AppText>
              <AppText tone="muted">個中心已上傳（{pct}%）</AppText>
            </View>
            <View style={[styles.barBg, { backgroundColor: c.border }]}>
              <View style={[styles.barFill, { backgroundColor: c.accent, width: `${pct}%` }]} />
            </View>
          </Card>
          <Section title={`還沒上傳（${todo.length}）`}>
            {todo.length ? (
              <Card style={{ paddingVertical: 0 }}>
                {todo.map((r, i) => {
                  const last = Object.keys(r.months).sort().pop();
                  return (
                    <View key={r.key} style={[styles.row, i ? { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.border } : null]}>
                      <Ionicons name="close-circle" size={26} color={c.danger} />
                      <View style={{ flex: 1 }}>
                        <AppText variant="headline">{centerTitle(r.label)}</AppText>
                        <AppText variant="caption" tone="muted">
                          {last ? `最近一次上傳的是 ${ymText(last)}` : "從來沒有上傳過課表"}
                        </AppText>
                      </View>
                    </View>
                  );
                })}
              </Card>
            ) : (
              <AppText tone="muted">全部中心都上傳了。</AppText>
            )}
          </Section>
          <Section title={`已上傳（${done.length}）`}>
            {done.length ? (
              <Card style={{ paddingVertical: 0 }}>
                {done.map((r, i) => {
                  const m = r.months[ym]!;
                  return (
                    <Pressable key={r.key} accessibilityRole="button" accessibilityLabel={`看${centerTitle(r.label)}的課表`} onPress={() => setView({ url: m.url, title: `${centerTitle(r.label)} ${ymText(ym)}課表` })} style={[styles.row, i ? { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.border } : null]}>
                      <Ionicons name="checkmark-circle" size={26} color={c.accent} />
                      <View style={{ flex: 1 }}>
                        <AppText variant="headline">{centerTitle(r.label)}</AppText>
                        <AppText variant="caption" tone="muted">
                          {[dayText(m.at) ? `${dayText(m.at)} 上傳` : "", m.by].filter(Boolean).join("・")}
                        </AppText>
                      </View>
                      <Image source={{ uri: thumb(resolveUrl(m.url), 160) }} style={[styles.thumb, { backgroundColor: c.border }]} resizeMode="cover" accessibilityIgnoresInvertColors />
                    </Pressable>
                  );
                })}
              </Card>
            ) : (
              <AppText tone="muted">這個月還沒有中心上傳。</AppText>
            )}
          </Section>
        </>
      ) : (
        <>
          {years.length > 1 ? <SegmentTabs options={years.map((y) => ({ key: String(y), label: `${y} 年` }))} value={String(year)} onChange={(k) => setYearPick(Number(k))} /> : <AppText variant="headline">{year} 年</AppText>}
          <AppText variant="caption" tone="muted">
            每格是一個月（1～12 月），綠色＝有上傳課表，點綠色格子可以看那個月的課表。
          </AppText>
          <Card style={{ paddingVertical: 0 }}>
            {rows.map((r, i) => {
              const ms = monthsOf(year);
              const n = ms.filter((k) => r.months[k]).length;
              return (
                <View key={r.key} style={[styles.yearRow, i ? { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.border } : null]}>
                  <View style={{ flexDirection: "row", alignItems: "baseline", gap: space.sm }}>
                    <AppText variant="headline" style={{ flex: 1 }} numberOfLines={1}>
                      {centerTitle(r.label)}
                      {r.gone ? "（已不在中心清單）" : ""}
                    </AppText>
                    <AppText variant="caption" tone="muted">
                      {n} 個月
                    </AppText>
                  </View>
                  <View style={styles.cells}>
                    {ms.map((k, mi) => {
                      const m = r.months[k];
                      const future = k > next;
                      return (
                        <Pressable
                          key={k}
                          accessibilityRole="button"
                          accessibilityLabel={`${mi + 1} 月${m ? "已上傳，點一下看課表" : "沒有上傳"}`}
                          disabled={!m}
                          onPress={() => m && setView({ url: m.url, title: `${centerTitle(r.label)} ${ymText(k)}課表` })}
                          style={[styles.cellBox, oneRow ? styles.cellBoxWide : null]}
                        >
                          <View style={[styles.cell, { backgroundColor: m ? c.accent : "transparent", borderColor: m ? c.accent : c.border, opacity: future && !m ? 0.4 : 1 }]}>
                            <AppText variant="caption" style={{ color: m ? c.textOnAccent : c.textMuted, fontWeight: "700" }}>
                              {mi + 1} 月
                            </AppText>
                          </View>
                        </Pressable>
                      );
                    })}
                  </View>
                </View>
              );
            })}
          </Card>
        </>
      )}
      {view ? <EdmLightbox uri={view.url} title={view.title} onClose={() => setView(null)} /> : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  monthBar: { flexDirection: "row", alignItems: "center", gap: space.sm },
  arrow: { width: minTouch, height: minTouch, borderRadius: minTouch / 2, borderWidth: 1, alignItems: "center", justifyContent: "center" },
  barBg: { height: 12, borderRadius: 6, overflow: "hidden" },
  barFill: { height: "100%", borderRadius: 6 },
  row: { flexDirection: "row", alignItems: "center", gap: space.md, minHeight: 64, paddingVertical: space.sm },
  thumb: { width: 44, height: 56, borderRadius: radius.sm },
  yearRow: { paddingVertical: space.md, gap: space.sm },
  cells: { flexDirection: "row", flexWrap: "wrap", marginHorizontal: -3 },
  cellBox: { width: "16.666%", padding: 3 },
  cellBoxWide: { width: "8.333%" },
  cell: { minHeight: 44, borderWidth: 1, borderRadius: 8, alignItems: "center", justifyContent: "center" },
});
