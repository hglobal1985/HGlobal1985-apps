/** 中心與系統的正本清單：全部 App 都認這一份。拖了換順序，點一個可以改名、加其他寫法、停用、併成一個。 */
import { type ReactNode, useState } from "react";
import { View } from "react-native";
import { put, useApi } from "@kit/data";
import { useStay } from "@kit/layers";
import { useTheme } from "@kit/theme";
import { Button, EmptyState, ErrorView, Field, Fold, ListRow, Pill, SegmentTabs, SkeletonRows, SortList, Text } from "@kit/ui";
import type { LooseUnit, UnitView } from "@shared/id-api.ts";
import { norm } from "@shared/text.ts";
import { AdminScreen } from "../../screen.tsx";
import { act, idGet } from "../data.ts";
import { lineOf } from "./say.ts";
import { LooseSheet, UnitSheet } from "./unit-sheet.tsx";

export type Units = { units: UnitView[]; loose: LooseUnit[] };
type Tab = "center" | "system" | "loose";
const PATH = idGet("units/list", {});
type Group = { id: string; name: string; list: UnitView[] };
/** 每一組自己拖順序；存的時候整份一起送，組和組之間的先後不變。 */
function Groups({ groups, onOrder, row }: { groups: readonly Group[]; onOrder: (next: UnitView[]) => void; row: (u: UnitView) => ReactNode }) {
  const body = (g: Group) => (g.list.length ? <SortList items={g.list} keyOf={(u) => u.id} label={(u) => u.name} onChange={(next) => onOrder(groups.flatMap((x) => (x.id === g.id ? next : x.list)))} render={(u) => row(u)} /> : <Text tone="muted">還沒有中心。按上面的「加一個中心」，「屬於哪個系統」選「{g.name}」。</Text>);
  return groups.map((g) => (g.name ? <Fold key={g.id} title={g.name} count={g.list.length} defaultOpen>{body(g)}</Fold> : <View key="all">{body(g)}</View>));
}
export default function UnitsPage() {
  const { sp } = useTheme();
  const [tab, setTab] = useStay<Tab>("tab", "center");
  const [q, setQ] = useState("");
  const [open, setOpen] = useState<string | null>(null);
  const [fix, setFix] = useState<LooseUnit | null>(null);
  const { data, fail, loading, reload } = useApi<Units>(PATH);
  const all = data?.units ?? [];
  const mine = all.filter((u) => (tab === "system" ? u.kind === "system" : u.kind !== "system"));
  const hit = mine.filter((u) => !q || [u.name, ...u.names].some((n) => norm(n).includes(norm(q))));
  const systems = all.filter((u) => u.kind === "system").length;
  // 中心照系統分組：系統底下的子分類就是它的中心（杜杜龍 2027-01-01）；不在任何系統底下的（總部）放最後
  const tops = all.filter((u) => u.kind === "system");
  const groups: Group[] = [...tops.map((s) => ({ id: s.id, name: s.name, list: mine.filter((u) => u.parent === s.id) })), { id: "hq", name: "總部", list: mine.filter((u) => !tops.some((s) => s.id === u.parent)) }].filter((g) => g.list.length || tops.some((s) => s.id === g.id));
  const order = async (next: UnitView[]) => {
    put(PATH, { ...data, units: [...all.filter((u) => !next.includes(u)), ...next] });
    if (!(await act("units/order", { ids: next.map((u) => u.id) }, "順序換好了"))) await reload();
  };
  const row = (u: UnitView, line = false) => <ListRow dense title={u.name} subtitle={lineOf(u, all)} right={u.active ? undefined : <Pill tone="muted" label="停用" />} onPress={() => setOpen(u.id)} line={line} />;
  return (
    <AdminScreen code="units" onRefresh={reload}>
      <SegmentTabs<Tab>
        options={[{ key: "center", label: "中心", count: mine.length && tab !== "system" ? mine.length : undefined }, { key: "system", label: "系統", count: systems || undefined }, { key: "loose", label: "不在清單上", count: data?.loose.length || undefined }]}
        value={tab} onChange={(t) => (setTab(t), setQ(""))}
      />
      {loading ? (
        <SkeletonRows count={8} />
      ) : !data ? (
        <ErrorView fail={fail!} onRetry={reload} />
      ) : tab === "loose" ? (
        <View style={{ gap: sp(10) }}>
          <Text tone="muted">會員自己打的、清單上沒有的名字。點一個，選它其實是哪一個；以後再有人這樣打，會自動認得。</Text>
          <View>
            {data.loose.map((l) => (
              <ListRow key={l.kind + l.text} dense title={l.text} subtitle={`${l.kind === "system" ? "系統" : "中心"}・${l.members} 位這樣填`} onPress={() => setFix(l)} line />
            ))}
          </View>
          {data.loose.length ? null : <EmptyState icon="checkmark-circle" title="都在清單上" compact />}
        </View>
      ) : (
        <View style={{ gap: sp(12) }}>
          <Button fullWidth icon="add" label={tab === "system" ? "加一個系統" : "加一個中心"} onPress={() => setOpen("")} />
          <Field kind="search" value={q} onChange={setQ} placeholder="名字、其他寫法" clearable />
          {q ? <View>{hit.map((u) => <View key={u.id}>{row(u, true)}</View>)}</View> : <Groups groups={tab === "system" ? [{ id: "", name: "", list: mine }] : groups} onOrder={(next) => void order(next)} row={row} />}
          {q && !hit.length ? <EmptyState icon="search" title={`沒有「${q}」`} compact /> : null}
        </View>
      )}
      {open !== null ? <UnitSheet key={open} u={all.find((x) => x.id === open) ?? null} kind={tab === "system" ? "system" : "center"} all={all} onClose={() => setOpen(null)} /> : null}
      {fix ? <LooseSheet loose={fix} all={all} onClose={() => setFix(null)} /> : null}
    </AdminScreen>
  );
}
