/** 「全部內容」：全站的課程、影片、檔案、相簿在同一個清單；勾很多個，一次移到別處、改誰能看、改標籤、上下架（計劃書第 43 頁）。 */
import { useLocalSearchParams } from "expo-router";
import { useEffect, useMemo, useState } from "react";
import { View } from "react-native";
import { api, errorText, useMore, withQuery } from "@kit/data";
import { useLayout, useTheme } from "@kit/theme";
import { Card, Chips, choiceSheet, EmptyState, ErrorView, Field, flashText, Icon, IconButton, type IconName, lazyPart, List, Press, SkeletonRows, Text } from "@kit/ui";
import { LIB_KINDS, LIB_SORT, type LibDo, type LibDone, type LibKind, type LibPage, type LibRow, type LibSort } from "@shared/library.ts";
import { AdminScreen } from "../screen.tsx";
import type { Filter } from "./filter-sheet.tsx";
import { Line } from "./line.tsx";
import { type ActKey, PickBar, PickedSheet } from "./pick-bar.tsx";
import { change, CONTENT, type Work } from "./run.ts";

const FilterSheet = lazyPart(() => import("./filter-sheet.tsx"));
const ACT = { move: lazyPart(() => import("./move-sheet.tsx")), who: lazyPart(() => import("./who-sheet.tsx")), tags: lazyPart(() => import("./tag-sheet.tsx")), state: lazyPart(() => import("./state-sheet.tsx")) };

/** 從別的地方帶條件進來：/admin/content?kind=course&series=none（「今天」的「還沒歸到系列的課」）。 */
const FILTERS = ["state", "who", "cat", "brand", "series", "unit", "place"] as const;
function useStart() {
  const p = useLocalSearchParams() as Partial<Record<string, string>>;
  const filter = Object.fromEntries(FILTERS.flatMap((k) => (p[k] ? [[k, p[k]]] : []))) as Filter;
  return { kind: (LIB_KINDS.some((x) => x.key === p.kind) ? p.kind : "") as LibKind | "", filter, sign: JSON.stringify([p.kind, filter]) };
}
export default function Content() {
  const start = useStart();
  return <Room key={start.sign} {...start} />;
}
function Room({ kind: kind0, filter: filter0 }: { kind: LibKind | ""; filter: Filter }) {
  const { sp } = useTheme();
  const { large } = useLayout();
  const [kind, setKind] = useState<LibKind | "">(kind0);
  const [filter, setFilter] = useState<Filter>(filter0);
  const [sort, setSort] = useState<LibSort>("at");
  const [text, setText] = useState("");
  const [q, setQ] = useState("");
  const [on, setOn] = useState<ReadonlySet<string>>(new Set());
  const [open, setOpen] = useState<ActKey | "filter" | "picked" | null>(null);
  const [work, setWork] = useState<Work | null>(null);
  const [skip, setSkip] = useState<LibDone["skip"]>([]);
  useEffect(() => {
    const t = setTimeout(() => setQ(text.trim()), 300);
    return () => clearTimeout(t);
  }, [text]);
  const where = { ...filter, kind: kind || undefined, q: q || undefined };
  const { items, first, fail, loading, more, loadingMore, reload } = useMore<LibRow, LibPage>(withQuery(CONTENT, { ...where, sort }), { fresh: 0 });
  const ids = useMemo(() => [...on], [on]);
  const total = first?.total ?? 0;
  const filters = Object.keys(filter).length;

  const flip = (id: string) => {
    const next = new Set(on);
    if (!next.delete(id)) next.add(id);
    setOn(next);
  };
  const all = async () => {
    try {
      const r = await api<{ ids: string[] }>("GET", withQuery(`${CONTENT}/ids`, where));
      setOn(new Set([...on, ...r.ids]));
    } catch (e) {
      flashText(errorText(e), "bad");
    }
  };
  const run = async (steps: LibDo[], say: string) => {
    setWork({ done: 0, all: ids.length * steps.length });
    const r = await change(ids, steps, say, setWork);
    setWork(null);
    setSkip(r.skip);
    if (r.ok) setOn(new Set());
  };
  const reorder = async () => {
    const pick = await choiceSheet({ title: "排序", options: LIB_SORT.map((s) => ({ key: s.key, label: s.label, icon: s.key === sort ? ("ph-check-bold" as const) : undefined })) });
    if (pick) setSort(pick as LibSort);
  };
  const Act = open && open !== "filter" && open !== "picked" ? ACT[open] : null;
  return (
    <AdminScreen
      code="library"
      home
      onRefresh={reload}
      float={on.size || work ? <PickBar n={on.size} work={work} onAct={setOpen} onSee={() => setOpen("picked")} onClear={() => setOn(new Set())} /> : null}
    >
      <Field kind="search" value={text} onChange={setText} placeholder="找課名、影片、分享人、品牌" clearable />
      <Chips scroll options={[{ key: "", label: "全部" }, ...LIB_KINDS]} value={kind} onChange={setKind} />
      {skip.length ? <Skipped list={skip} onClose={() => setSkip([])} /> : null}
      <View style={{ flexDirection: "row", alignItems: "center", gap: sp(8) }}>
        <Text variant="callout" tone="muted" lines={1} style={{ flex: 1 }}>
          {first ? `${total.toLocaleString("en-US")} 個` : ""}
        </Text>
        {total ? <Tool icon="ph-list-checks-bold" label="全選" onPress={() => void all()} /> : null}
        <Tool icon="ph-funnel-simple-bold" label={filters ? `篩選 ${filters}` : "篩選"} on={!!filters} onPress={() => setOpen("filter")} />
        <Tool icon="ph-sort-ascending-bold" label={LIB_SORT.find((s) => s.key === sort)!.label} onPress={() => void reorder()} />
      </View>
      {fail && !items.length ? (
        <ErrorView fail={fail} onRetry={reload} />
      ) : loading ? (
        <SkeletonRows count={6} />
      ) : (
        <List
          items={items}
          keyOf={(x) => x.id}
          rowHeight={large ? 80 : 104}
          render={(x, i) => <Line x={x} on={on.has(x.id)} picking={on.size > 0} flip={() => flip(x.id)} first={i === 0} last={i === items.length - 1} />}
          more={more}
          footer={loadingMore ? <SkeletonRows count={3} /> : null}
          empty={<EmptyState icon="ph-stack" title={q ? `沒有「${q}」` : "沒有符合的內容"} body={filters || kind || q ? "換個條件試試。" : "新增課程、影片以後，都會出現在這裡。"} />}
        />
      )}
      {open === "filter" ? <FilterSheet now={filter} onChange={setFilter} onClose={() => setOpen(null)} /> : null}
      {open === "picked" ? <PickedSheet ids={ids} onDrop={flip} onClose={() => setOpen(null)} /> : null}
      {Act ? <Act ids={ids} onDo={(steps: LibDo[], say: string) => void run(steps, say)} onClose={() => setOpen(null)} /> : null}
    </AdminScreen>
  );
}
function Tool({ icon, label, on, onPress }: { icon: IconName; label: string; on?: boolean; onPress: () => void }) {
  const { c, sz, sp } = useTheme();
  return (
    <Press label={label} onPress={onPress} style={{ flexDirection: "row", alignItems: "center", gap: 5, minHeight: sz(44), paddingHorizontal: sp(12), borderRadius: 999, backgroundColor: on ? c.accentSoft : c.surface }}>
      <Icon name={icon} size={18} color={on ? c.accentText : c.textMuted} />
      <Text variant="callout" bold lines={1} style={{ color: on ? c.accentText : c.text }}>
        {label}
      </Text>
    </Press>
  );
}
/** 哪幾個沒改到、為什麼。 */
function Skipped({ list, onClose }: { list: LibDone["skip"]; onClose: () => void }) {
  const { c, sp } = useTheme();
  return (
    <Card gap={6} style={{ backgroundColor: c.warningSoft, borderColor: c.warningSoft }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: sp(8) }}>
        <Text bold style={{ flex: 1 }}>
          有 {list.length} 個沒有改
        </Text>
        <IconButton icon="ph-x-bold" size={18} label="知道了" onPress={onClose} />
      </View>
      {list.slice(0, 20).map((x, i) => (
        <Text key={i} variant="callout">
          《{x.title}》：{x.why}
        </Text>
      ))}
      {list.length > 20 ? <Text variant="callout">還有 {list.length - 20} 個。</Text> : null}
    </Card>
  );
}
