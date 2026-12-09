import Ionicons from "@expo/vector-icons/Ionicons";
import { useEffect, useMemo, useState } from "react";
import { Image, Pressable, StyleSheet, Switch, useWindowDimensions, View } from "react-native";
import { canUsePage } from "@/features/perm/access";
import { api, resolveUrl } from "@/api/client";
import { confirmSheet } from "@/features/confirm";
import { EdmLightbox } from "@/features/courses/edm-viewer";
import { centerTitle } from "@/features/format";
import { useUnsavedPrompt } from "@/lib/settings-page";
import { useThumb } from "@/lib/thumb";
import { useApi, useSession } from "@/state/session";
import { useTheme } from "@/theme/theme";
import { minTouch, radius, space } from "@/theme/tokens";
import { AppText, Button, Card, EmptyState, ErrorView, LoadingView, Screen, Section, SegmentTabs, Select, SettingsFooter } from "@/ui";
import { flashText } from "@/ui/flash-notice";

type MonthInfo = { url: string; at: string; by: string };
type Row = { key: string; label: string; gone?: boolean; months: Record<string, MonthInfo> };
type Progress = { thisMonth: string; firstMonth: string; centers: Row[] };
type Remind = { on: boolean; target: "this" | "next"; startDay: number; everyDays: number; hour: number };
type RemindData = { settings: Remind; preview: { ym: string; centers: { label: string; staff: number }[] } };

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
 * 「自動提醒」＝設定每月幾號開始、每隔幾天、幾點，自動通知還沒上傳的中心管理員（會長、音控）上傳課表；
 * 也可以「立即提醒一次」。通知走通知頁＋推播，Email 依各人的通知寄送設定。
 * 中心清單以中央會員系統為準；資料只讀不改（上傳課表仍在各中心頁）。
 */
export default function ScheduleProgressScreen() {
  const { c } = useTheme();
  const thumb = useThumb();
  const oneRow = useWindowDimensions().width >= 700; // 手機一列 6 格（兩列），格子才夠大好點；平板電腦一列 12 格
  const { member } = useSession();
  const allowed = canUsePage(member, "admin/schedule-progress", !!member && (member.titles.includes("超級管理員") || member.titles.includes("總部秘書")));
  const { data, error, loading, reload } = useApi<Progress>(allowed ? "/admin/schedule-progress" : null);
  const [tab, setTab] = useState<"month" | "years" | "remind">("month");
  const [draft, setDraft] = useState<Remind | null>(null);
  const [saving, setSaving] = useState(false);
  const thisMonth = data?.thisMonth ?? "";
  const remind = useApi<RemindData>(allowed && data ? "/admin/schedule-reminder" : null);
  const saved = remind.data?.settings ?? null;
  const cur = draft ?? saved;
  // 「還沒上傳」名單跟著畫面上選的月份（這個月／下個月）即時換
  const curYm = cur ? (cur.target === "next" ? shift(thisMonth, 1) : thisMonth) : null;
  const preview = useApi<RemindData>(curYm && curYm !== remind.data?.preview.ym ? `/admin/schedule-reminder?ym=${curYm}` : null);
  const shown = curYm && preview.data?.preview.ym === curYm ? preview.data : remind.data;
  const dirty = !!draft && !!saved && JSON.stringify(draft) !== JSON.stringify(saved);
  useEffect(() => {
    if (draft && saved && JSON.stringify(draft) === JSON.stringify(saved)) setDraft(null);
  }, [draft, saved]);
  const saveRemind = async (): Promise<boolean> => {
    if (!draft) return true;
    setSaving(true);
    try {
      await api("PUT", "/admin/schedule-reminder", draft);
      setDraft(null);
      remind.reload();
      preview.reload();
      flashText("已儲存提醒設定");
      return true;
    } catch (e) {
      flashText((e as Error).message);
      return false;
    } finally {
      setSaving(false);
    }
  };
  useUnsavedPrompt({ dirty, save: saveRemind, discard: () => setDraft(null) });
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
    <Screen header={false} footer={tab === "remind" && cur ? <SettingsFooter dirty={dirty} saving={saving} onSave={() => void saveRemind()} onDiscard={() => setDraft(null)} /> : undefined}>
      <SegmentTabs perm="tabs" options={[{ key: "month" as const, label: "本月進度" }, { key: "years" as const, label: "歷年紀錄" }, { key: "remind" as const, label: "自動提醒" }]} value={tab} onChange={setTab} />
      {tab === "remind" ? (
        <RemindPanel cur={cur} data={shown ?? null} error={remind.error} reload={remind.reload} onChange={(v) => setDraft(v)} />
      ) : tab === "month" ? (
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
          {/* 年份多（新竹中心匯入 2007 年起的歷年課表後超過 20 年，杜杜龍 2026-12-09）：4 年以內用分段鈕，超過改下拉選單，手機上才不會擠成一團。 */}
          {years.length > 4 ? (
            <Select label="年份" value={String(year)} options={years.map((y) => ({ key: String(y), label: `${y} 年` }))} onChange={(k) => setYearPick(Number(k))} />
          ) : years.length > 1 ? (
            <SegmentTabs options={years.map((y) => ({ key: String(y), label: `${y} 年` }))} value={String(year)} onChange={(k) => setYearPick(Number(k))} />
          ) : (
            <AppText variant="headline">{year} 年</AppText>
          )}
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

const pad2 = (n: number) => String(n).padStart(2, "0");
const DAY_OPTS = Array.from({ length: 28 }, (_, i) => ({ key: String(i + 1), label: `每月 ${i + 1} 號` }));
const EVERY_OPTS = [{ key: "0", label: "只提醒一次" }, ...[1, 2, 3, 5, 7, 10, 14].map((n) => ({ key: String(n), label: n === 1 ? "之後每天" : `之後每隔 ${n} 天` }))];
const HOUR_OPTS = Array.from({ length: 13 }, (_, i) => ({ key: String(i + 8), label: `${pad2(i + 8)}:00` }));

/** 「自動提醒」分頁：提醒頻率設定＋這次會提醒哪些中心＋立即提醒一次。 */
function RemindPanel({ cur, data, error, reload, onChange }: { cur: Remind | null; data: RemindData | null; error: string | null; reload: () => void; onChange: (v: Remind) => void }) {
  const { c } = useTheme();
  const [sending, setSending] = useState(false);
  if (!cur || !data) return error ? <ErrorView message={error} onRetry={reload} /> : <LoadingView />;
  const set = <K extends keyof Remind>(k: K, v: Remind[K]) => onChange({ ...cur, [k]: v });
  const ym = data.preview.ym;
  const todo = data.preview.centers;
  const people = todo.reduce((n, x) => n + x.staff, 0);
  const noStaff = todo.filter((x) => !x.staff);
  const sendNow = async () => {
    const ok = await confirmSheet({ title: "立即提醒一次", message: `現在通知 ${todo.length} 個還沒上傳 ${ymText(ym)}課表的中心管理員（共 ${people} 人）？`, confirmLabel: "立即提醒" });
    if (!ok) return;
    setSending(true);
    try {
      const r = await api<{ centers: number; people: number }>("POST", "/admin/schedule-reminder/send", { ym });
      flashText(r.people ? `已提醒 ${r.centers} 個中心、${r.people} 人` : "沒有需要提醒的人");
    } catch (e) {
      flashText((e as Error).message);
    } finally {
      setSending(false);
    }
  };
  const rule = cur.on ? `每月 ${cur.startDay} 號 ${pad2(cur.hour)}:00 開始提醒${cur.everyDays ? `，之後每隔 ${cur.everyDays} 天再提醒一次，直到上傳為止` : "（只提醒一次）"}。` : "目前沒有開啟，不會自動提醒。";
  return (
    <>
      <Card style={{ gap: space.md }}>
        <View style={styles.switchRow}>
          <View style={{ flex: 1 }}>
            <AppText variant="headline">自動提醒中心上傳課表</AppText>
            <AppText variant="caption" tone="muted">
              {rule}
            </AppText>
          </View>
          <Switch value={cur.on} onValueChange={(v) => set("on", v)} trackColor={{ false: c.border, true: c.accent }} accessibilityLabel="自動提醒中心上傳課表" />
        </View>
        <SegmentTabs options={[{ key: "this" as const, label: "提醒上傳這個月" }, { key: "next" as const, label: "提醒上傳下個月" }]} value={cur.target} onChange={(v) => set("target", v)} />
        <Select label="從幾號開始提醒" value={String(cur.startDay)} options={DAY_OPTS} onChange={(k) => set("startDay", Number(k))} />
        <Select label="提醒頻率" value={String(cur.everyDays)} options={EVERY_OPTS} onChange={(k) => set("everyDays", Number(k))} />
        <Select label="提醒時間（台灣時間）" value={String(cur.hour)} options={HOUR_OPTS} onChange={(k) => set("hour", Number(k))} />
        <AppText variant="caption" tone="muted">
          通知會出現在中心管理員（會長、音控）的通知頁並推播；Email 依各人在「通知寄送設定」選的方式寄送。已經上傳的中心不會再收到。
        </AppText>
      </Card>
      <Section permId="提醒對象：還沒上傳的中心" title={`${ymText(ym)}還沒上傳（${todo.length}）`}>
        {todo.length ? (
          <Card style={{ paddingVertical: 0 }}>
            {todo.map((x, i) => (
              <View key={x.label} style={[styles.row, i ? { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.border } : null]}>
                <Ionicons name={x.staff ? "notifications-outline" : "warning-outline"} size={24} color={x.staff ? c.accentText : c.danger} />
                <View style={{ flex: 1 }}>
                  <AppText variant="headline">{centerTitle(x.label)}</AppText>
                  <AppText variant="caption" tone={x.staff ? "muted" : "danger"}>
                    {x.staff ? `會通知 ${x.staff} 位管理員` : "找不到登入過行動大學的管理員，收不到提醒"}
                  </AppText>
                </View>
              </View>
            ))}
          </Card>
        ) : (
          <AppText tone="muted">全部中心都上傳了，不會提醒任何人。</AppText>
        )}
        {noStaff.length ? (
          <AppText variant="caption" tone="muted">
            只有登入過行動大學的中心會長、音控才收得到提醒；紅色的中心請另外聯絡。
          </AppText>
        ) : null}
      </Section>
      <Button label={`立即提醒一次（${ymText(ym)}）`} icon="paper-plane-outline" onPress={() => void sendNow()} loading={sending} disabled={!people || sending} fullWidth />
    </>
  );
}

const styles = StyleSheet.create({
  switchRow: { flexDirection: "row", alignItems: "center", gap: space.md, minHeight: minTouch },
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
