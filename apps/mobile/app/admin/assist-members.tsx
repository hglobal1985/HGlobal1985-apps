import { useEffect, useMemo, useRef, useState } from "react";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { api, type AssistMe, type AssistMember, type AssistMembersAll } from "@/api/client";
import { AssistEditSheet, scopeText } from "@/features/assist/assist-parts";
import { AssistTable, cellText, sortMembers, yearsOf, type Sort } from "@/features/assist/assist-table";
import { useApi } from "@/state/session";
import { useTheme } from "@/theme/theme";
import { minTouch, radius, space, type } from "@/theme/tokens";
import { AppText, Button, EmptyState, Icon, LoadingLadybug, LoadingView, NoticeBox, Screen, Select } from "@/ui";
import { BottomSheet, SheetScroll } from "@/ui/bottom-sheet";
import { SegmentTabs } from "@/ui/segment-tabs";
import { SheetRow } from "@/ui/sheet-row";

/**
 * 我負責的會員（會員資料協助窗口，杜杜龍 2026-12-08；2026-12-07 改成 D 款表格）：
 * 一次讀完自己負責的全部會員（伺服器每頁 50、最多 1000 位），畫面上依任一欄排序、篩選（中心、上手白金、上手鑽石、會後會小組、獎銜、年資）、搜尋姓名。
 * 點一列直接開「協助修改」面板（C 款兩欄）。名單只在這個畫面，不保存、不寫日誌；誰能看誰全由中央判斷。
 */
type FKey = "center" | "plat" | "diam" | "amg" | "rank" | "years";
type Filters = Partial<Record<FKey, string>>;
const F_LABEL: Record<FKey, string> = { center: "中心", plat: "上手白金", diam: "上手鑽石", amg: "會後會小組白金領導人", rank: "獎銜", years: "年資" };
/** 篩選鈕上的短名稱（六個強制同一列，杜杜龍 2026-12-07）。 */
const F_SHORT: Record<FKey, string> = { center: "中心", plat: "白金", diam: "鑽石", amg: "會後會", rank: "獎銜", years: "年資" };
const YEARS: { key: string; label: string; ok: (y: number | null) => boolean }[] = [
  { key: "0", label: "未滿 1 年", ok: (y) => y !== null && y < 1 },
  { key: "1", label: "1～3 年", ok: (y) => y !== null && y >= 1 && y < 3 },
  { key: "3", label: "3～5 年", ok: (y) => y !== null && y >= 3 && y < 5 },
  { key: "5", label: "5～10 年", ok: (y) => y !== null && y >= 5 && y < 10 },
  { key: "10", label: "10 年以上", ok: (y) => y !== null && y >= 10 },
  { key: "none", label: "沒填加入日期", ok: (y) => y === null },
];
const PAGE = 200;

export default function AssistMembersScreen() {
  const { c } = useTheme();
  const me = useApi<AssistMe>("/assist/me");
  const [scope, setScope] = useState("");
  const [q, setQ] = useState("");
  const [data, setData] = useState<AssistMembersAll | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sort, setSort] = useState<Sort>(null);
  const [filters, setFilters] = useState<Filters>({});
  const [rankGte, setRankGte] = useState(false);
  const [picking, setPicking] = useState<FKey | null>(null);
  const [open, setOpen] = useState<AssistMember | null>(null);
  const [shown, setShown] = useState(PAGE);
  const seq = useRef(0);
  const scopes = me.data?.scopes ?? [];

  const load = async () => {
    const id = ++seq.current;
    setLoading(true);
    setError(null);
    const sp = new URLSearchParams();
    const sc = scopes[Number(scope) - 1];
    if (scope && sc) {
      sp.set("scope_type", sc.type);
      sp.set("scope_value", sc.value);
    }
    try {
      // 不設上限（杜杜龍 2026-12-07）：伺服器每次回最多 1000 位，next 有值就接著讀，讀到的先顯示。
      const first = await api<AssistMembersAll>("GET", `/assist/members/all?${sp}`);
      if (id !== seq.current) return;
      setData(first);
      let next = first.next;
      let members = first.members;
      for (let i = 0; next && i < 500 && id === seq.current; i++) {
        sp.set("cursor", next);
        const r = await api<AssistMembersAll>("GET", `/assist/members/all?${sp}`);
        if (id !== seq.current) return;
        members = [...members, ...r.members];
        next = r.next;
        setData({ ...first, members, next });
      }
    } catch (e) {
      if (id === seq.current) setError((e as Error).message);
    } finally {
      if (id === seq.current) setLoading(false);
    }
  };
  useEffect(() => {
    if (me.data?.isHelper) void load();
  }, [me.data?.isHelper, scope]); // eslint-disable-line react-hooks/exhaustive-deps

  const all = data?.members ?? [];
  const rankOrder = useMemo(() => (data?.rankOptions ?? []).map((o) => o.value), [data]);
  /** 套用篩選（except＝算某個篩選的選項數量時，不套它自己）。 */
  const applied = (except?: FKey) =>
    all.filter((m) => {
      const needle = q.trim();
      if (needle && !`${m.legalName} ${m.name}`.includes(needle)) return false;
      for (const k of Object.keys(filters) as FKey[]) {
        const v = filters[k];
        if (!v || k === except) continue;
        if (k === "years") {
          if (!YEARS.find((y) => y.key === v)?.ok(yearsOf(m.joinDate))) return false;
        } else if (k === "rank") {
          if (rankGte) {
            if (rankOrder.indexOf(m.rank) < rankOrder.indexOf(v)) return false;
          } else if (m.rank !== v) return false;
        } else if (raw(m, k) !== v) return false;
      }
      return true;
    });
  const rows = useMemo(() => sortMembers(applied(), sort, rankOrder), [all, q, filters, rankGte, sort, rankOrder]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => setShown(PAGE), [q, filters, rankGte, sort, scope]);

  if (me.loading && !me.data) return <LoadingView />;
  if (!me.data?.isHelper)
    return (
      <Screen header={false}>
        <EmptyState icon="lock-closed-outline" title="你目前不是協助窗口" body="中心審核員會自動負責自己中心的會員；其他範圍由超級管理員指定。" />
      </Screen>
    );

  const chipText = (k: FKey) => {
    const v = filters[k];
    if (!v) return F_LABEL[k];
    if (k === "years") return `${F_LABEL[k]}：${YEARS.find((y) => y.key === v)?.label ?? v}`;
    if (k === "rank") return `${data?.rankOptions.find((o) => o.value === v)?.label ?? v}${rankGte ? "以上" : ""}`;
    return `${F_LABEL[k]}：${k === "center" ? cellText({ center: v } as AssistMember, "center") : v}`;
  };
  const active = Object.values(filters).filter(Boolean).length;

  return (
    <Screen header={false}>
      {!me.data.all && scopes.length > 1 ? (
        <Select label="範圍" value={scope} options={[{ key: "", label: "全部範圍" }, ...scopes.map((s, i) => ({ key: String(i + 1), label: `${scopeText(s)}${s.source === "auto" ? "（審核員自動）" : ""}` }))]} onChange={setScope} />
      ) : null}
      <View style={{ flexDirection: "row", alignItems: "center", gap: space.sm }}>
        <View style={[styles.search, { flex: 1, borderColor: c.border, backgroundColor: c.surface }]}>
          <Icon name="search" size={20} color={c.textMuted} />
          <TextInput value={q} onChangeText={setQ} returnKeyType="search" placeholder="搜尋姓名" placeholderTextColor={c.textMuted} autoCorrect={false} maxLength={30} accessibilityLabel="搜尋會員姓名" style={[type.body, { flex: 1, minWidth: 0, color: c.text, minHeight: minTouch }]} />
        </View>
        {data ? (
          <View style={{ alignItems: "flex-end" }}>
            <AppText variant="callout" style={{ fontWeight: "800" }}>共 {rows.length} 位</AppText>
            {sort ? (
              <Pressable onPress={() => setSort(null)} accessibilityRole="button" hitSlop={8}>
                <AppText variant="caption" style={{ color: c.accentText, fontWeight: "700" }}>清除排序</AppText>
              </Pressable>
            ) : rows.length !== all.length ? (
              <AppText variant="caption" tone="muted">全部 {all.length}</AppText>
            ) : null}
          </View>
        ) : null}
      </View>
      <View style={styles.chips}>
        {(Object.keys(F_LABEL) as FKey[]).map((k) => {
          const on = !!filters[k];
          return (
            <Pressable key={k} onPress={() => setPicking(k)} accessibilityRole="button" accessibilityLabel={on ? `篩選中：${chipText(k)}（點一下更換）` : `篩選${F_LABEL[k]}`} style={[styles.chip, { borderColor: on ? c.accentText : c.border, backgroundColor: on ? c.accent : c.surface }]}>
              <Text allowFontScaling={false} numberOfLines={1} style={{ fontWeight: "800", fontSize: 14, color: on ? c.textOnAccent : c.text }}>
                {F_SHORT[k]}
              </Text>
            </Pressable>
          );
        })}
      </View>
      {active ? (
        <View style={{ flexDirection: "row", alignItems: "center", gap: space.sm }}>
          <AppText variant="caption" tone="muted" numberOfLines={2} style={{ flex: 1 }}>
            {(Object.keys(F_LABEL) as FKey[]).filter((k) => filters[k]).map(chipText).join("・")}
          </AppText>
          <Pressable onPress={() => setFilters({})} accessibilityRole="button" hitSlop={8}>
            <AppText variant="caption" style={{ color: c.danger, fontWeight: "700" }}>清除篩選</AppText>
          </Pressable>
        </View>
      ) : null}
      {error ? <NoticeBox tone="danger" text={error} /> : null}
      {loading && data?.next ? <NoticeBox text={`已讀取 ${all.length} 位，還在繼續讀取其他會員…（讀完前排序、篩選只算已讀到的）`} /> : null}
      {rows.length ? <AssistTable rows={rows.slice(0, shown)} sort={sort} onSort={setSort} onOpen={setOpen} /> : null}
      {rows.length > shown ? <Button variant="secondary" label={`再顯示 ${Math.min(PAGE, rows.length - shown)} 位`} onPress={() => setShown((n) => n + PAGE)} fullWidth /> : null}
      {loading ? <LoadingLadybug /> : null}
      {!loading && data && !rows.length ? <EmptyState icon="people-outline" title={all.length ? "沒有符合條件的會員" : "目前沒有負責的會員"} /> : null}
      {picking ? (
        <FilterSheet
          k={picking}
          options={optionsFor(picking, applied(picking), data?.rankOptions ?? [])}
          value={filters[picking] ?? ""}
          rankGte={rankGte}
          onRankGte={setRankGte}
          onPick={(v) => {
            setFilters((f) => ({ ...f, [picking]: v || undefined }));
            setPicking(null);
          }}
          onClose={() => setPicking(null)}
        />
      ) : null}
      {open ? (
        <AssistEditSheet
          member={open}
          rankOptions={data?.rankOptions ?? []}
          onClose={() => setOpen(null)}
          onSaved={() => {
            setOpen(null);
            void load();
          }}
        />
      ) : null}
    </Screen>
  );
}

/** 篩選比對用的原始值。 */
function raw(m: AssistMember, k: FKey): string {
  return k === "center" ? m.center : k === "plat" ? m.uplinePlatinum : k === "diam" ? m.uplineDiamond : k === "amg" ? m.afterMeetingGroup : "";
}

/** 某個篩選的選項與人數（依其他篩選後的名單計算）。 */
function optionsFor(k: FKey, list: AssistMember[], rankOptions: { value: string; label: string }[]): { key: string; label: string; count: number }[] {
  if (k === "years") return YEARS.map((y) => ({ key: y.key, label: y.label, count: list.filter((m) => y.ok(yearsOf(m.joinDate))).length }));
  if (k === "rank") return rankOptions.map((o) => ({ key: o.value, label: o.label, count: list.filter((m) => m.rank === o.value).length }));
  const counts = new Map<string, number>();
  for (const m of list) {
    const v = raw(m, k);
    if (v) counts.set(v, (counts.get(v) ?? 0) + 1);
  }
  return [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "zh-Hant")).map(([v, n]) => ({ key: v, label: k === "center" ? cellText({ center: v } as AssistMember, "center") : v, count: n }));
}

function FilterSheet({ k, options, value, rankGte, onRankGte, onPick, onClose }: { k: FKey; options: { key: string; label: string; count: number }[]; value: string; rankGte: boolean; onRankGte: (v: boolean) => void; onPick: (v: string) => void; onClose: () => void }) {
  const { c } = useTheme();
  return (
    <BottomSheet onClose={onClose}>
      <AppText variant="title" style={{ fontWeight: "800" }}>篩選：{F_LABEL[k]}</AppText>
      {k === "rank" ? <SegmentTabs value={rankGte ? "gte" : "eq"} onChange={(v) => onRankGte(v === "gte")} options={[{ key: "eq", label: "只看這個獎銜" }, { key: "gte", label: "這個獎銜以上" }]} /> : null}
      <SheetScroll>
        <SheetRow title="全部（不篩選）" chevron={false} right={!value ? <Icon name="checkmark" size={22} color={c.accentText} /> : undefined} onPress={() => onPick("")} />
        {options.map((o) => (
          <SheetRow key={o.key} title={o.label} count={o.count} chevron={false} right={value === o.key ? <Icon name="checkmark" size={22} color={c.accentText} /> : undefined} onPress={() => onPick(o.key)} />
        ))}
        {!options.length ? <AppText tone="muted" style={{ padding: space.md }}>目前名單裡沒有人填這個欄位</AppText> : null}
      </SheetScroll>
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  search: { flexDirection: "row", alignItems: "center", gap: space.sm, borderWidth: 1, borderRadius: radius.md, paddingHorizontal: space.md },
  chips: { flexDirection: "row", gap: 5 },
  chip: { flex: 1, minWidth: 0, minHeight: 44, paddingHorizontal: 2, borderRadius: 999, borderWidth: 2, alignItems: "center", justifyContent: "center" },
});
