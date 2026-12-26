/** 中心與系統的正本清單：全部 App 都認這一份。拖了換順序，點一個可以改名、加其他寫法、停用、併成一個。 */
import { useState } from "react";
import { View } from "react-native";
import { put, useApi } from "@kit/data";
import { useStay } from "@kit/layers";
import { useTheme } from "@kit/theme";
import { Button, EmptyState, ErrorView, Field, ListRow, Pill, SegmentTabs, SkeletonRows, SortList, Text } from "@kit/ui";
import type { LooseUnit, UnitView } from "@shared/id-api.ts";
import { norm } from "@shared/text.ts";
import { AdminScreen } from "../../screen.tsx";
import { act, idGet } from "../data.ts";
import { LooseSheet, UnitSheet } from "./unit-sheet.tsx";

export type Units = { units: UnitView[]; loose: LooseUnit[] };
type Tab = "center" | "system" | "loose";
const PATH = idGet("units/list", {});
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
          {q ? <View>{hit.map((u) => <View key={u.id}>{row(u, true)}</View>)}</View> : <SortList items={mine} keyOf={(u) => u.id} label={(u) => u.name} onChange={(next) => void order(next)} render={(u) => row(u)} />}
          {q && !hit.length ? <EmptyState icon="search" title={`沒有「${q}」`} compact /> : null}
        </View>
      )}
      {open !== null ? <UnitSheet key={open} u={all.find((x) => x.id === open) ?? null} kind={tab === "system" ? "system" : "center"} all={all} onClose={() => setOpen(null)} /> : null}
      {fix ? <LooseSheet loose={fix} all={all} onClose={() => setFix(null)} /> : null}
    </AdminScreen>
  );
}
export function lineOf(u: UnitView, all: readonly UnitView[]): string {
  const up = u.kind === "center" || u.kind === "group" ? all.find((x) => x.id === u.parent) : undefined;
  return [
    u.kind === "hq" ? "總部" : u.kind === "group" ? "小組" : u.hglobal ? "算寰宇" : "", up && up.kind === "system" && !up.hglobal ? up.name : "", `${u.members} 位會員`,
    u.staff ? `${u.staff} 位有職務` : "", u.names.length ? `也寫成 ${u.names.slice(0, 3).join("、")}` : "",
  ].filter(Boolean).join("・");
}
