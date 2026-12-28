/** 會員：找人、篩選、排序。總部看全部，其他職務看自己負責的中心。電話、生日不在這裡。 */
import { useEffect, useState } from "react";
import { View } from "react-native";
import { useMore } from "@kit/data";
import { useStay } from "@kit/layers";
import { useViewer } from "@kit/session";
import { useLayout, useTheme } from "@kit/theme";
import { Avatar, Button, Chips, EmptyState, ErrorView, Field, List, ListRow, Pill, Press, Select, SkeletonRows, Text } from "@kit/ui";
import type { PersonRow } from "@shared/id-api.ts";
import { isHq } from "@shared/member.ts";
import { useForm } from "../../../account/data.ts";
import { AdminScreen } from "../../screen.tsx";
import { PickRow, usePick } from "../bulk/pick.tsx";
import { idMore } from "../data.ts";
import { useMay } from "../person/data.ts";
import { FilterSheet } from "./filter-sheet.tsx";
import { bodyOf, countOf, type Filters, KIND_CHIPS, lineOf, marksOf, NONE, type SortKey, sorted, SORTS } from "./filters.ts";
import { Leaving } from "./leaving.tsx";

export default function People() {
  const { sp } = useTheme();
  const { width } = useLayout();
  const form = useForm().data;
  const [f, setF] = useStay<Filters>("filters", NONE);
  const [sort, setSort] = useStay<SortKey>("sort", "joined");
  const [text, setText] = useState(f.text);
  const [open, setOpen] = useState(false);
  // 打字停一下才去找，不用每打一個字問一次
  useEffect(() => {
    const t = setTimeout(() => setF((x) => (x.text === text ? x : { ...x, text })), 250);
    return () => clearTimeout(t);
  }, [text, setF]);
  const level = (rank: string) => form?.ranks.find((r) => r.code === rank)?.level;
  const where = bodyOf(f, level);
  const { items, first, more, loading, fail, reload } = useMore<PersonRow, { items: PersonRow[]; next: string | null; total: number | null }>(idMore("people/list", where), { fresh: 30 });
  // 排序要整份才準：後面的自己接著拿（一次 500 位）
  useEffect(() => more?.(), [more]);
  const viewer = useViewer();
  const n = countOf(f);
  const wide = width >= 1100;
  const pick = usePick({ where, items, total: first?.total ?? null, can: useMay().can(["who"]) });
  return (
    <AdminScreen code="people" count={first?.total ?? undefined} onRefresh={reload} top={pick.top} footer={pick.footer}>
      <Field kind="search" value={text} onChange={setText} placeholder="名字、會員編號、信箱" clearable />
      <Chips scroll options={KIND_CHIPS} value={f.kind} onChange={(kind) => setF({ ...f, kind })} />
      <View style={{ flexDirection: "row", gap: sp(10), alignItems: "flex-end" }}>
        <View style={{ flex: 1 }}>
          <Button fullWidth variant={n ? "primary" : "secondary"} icon="ph-funnel-fill" label={n ? `篩選（${n}）` : "篩選"} onPress={() => setOpen(true)} />
        </View>
        <View style={{ flex: 1 }}>
          <Select label="" value={sort} options={SORTS} onChange={setSort} />
        </View>
      </View>
      {pick.start}
      {loading ? (
        <SkeletonRows count={8} />
      ) : fail && !items.length ? (
        <ErrorView fail={fail} onRetry={reload} />
      ) : (
        <List
          items={sorted(items, sort)}
          keyOf={(p) => p.id}
          rowHeight={76}
          header={wide ? <Head onSort={setSort} now={sort} picking={pick.picking} /> : null}
          empty={<EmptyState icon="ph-users-fill" title="沒有符合的會員" body={n || f.text || f.kind ? "換個條件試試，或把篩選全部清掉。" : "有人註冊以後會出現在這裡。"} />}
          render={(p) => (
            <PickRow pick={pick} id={p.id} name={p.name}>
              {(still) => (wide ? <Wide p={p} still={still} /> : <Narrow p={p} still={still} />)}
            </PickRow>
          )}
        />
      )}
      {viewer && isHq(viewer) ? <Leaving /> : null}
      {open ? <FilterSheet f={f} form={form} onChange={setF} onClose={() => setOpen(false)} /> : null}
      {pick.sheet}
    </AdminScreen>
  );
}
function Marks({ p }: { p: PersonRow }) {
  const { sp } = useTheme();
  const list = marksOf(p);
  if (!list.length) return null;
  return (
    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: sp(4), justifyContent: "flex-end", maxWidth: 150 }}>
      {list.slice(0, 3).map((m) => (
        <Pill key={m.label} label={m.label} tone={m.tone} />
      ))}
    </View>
  );
}
const Narrow = ({ p, still }: { p: PersonRow; still: boolean }) => <ListRow title={p.name} subtitle={lineOf(p)} leading={<Avatar name={p.name} src={p.avatar} size={44} />} right={<Marks p={p} />} href={still ? undefined : `/admin/people/${p.id}`} line={!still} />;

/** 電腦：一人一列、一欄一欄對齊，按欄名就照那一欄排。 */
const COLS: { key: SortKey; label: string; flex: number; say: (p: PersonRow) => string }[] = [
  { key: "center", label: "中心", flex: 1.3, say: (p) => p.center ?? "" }, { key: "rank", label: "獎銜", flex: 1, say: (p) => p.rank ?? "" }, { key: "since", label: "加入", flex: 0.7, say: (p) => p.since?.slice(0, 4) ?? "" },
  { key: "platinum", label: "上手白金", flex: 1.2, say: (p) => p.platinum ?? "" }, { key: "diamond", label: "上手鑽石", flex: 1.2, say: (p) => p.diamond ?? "" }, { key: "meeting", label: "會後會", flex: 1.1, say: (p) => p.meeting ?? "" },
];
function Head({ now, onSort, picking }: { now: SortKey; onSort: (k: SortKey) => void; picking: boolean }) {
  const { c, sz, sp } = useTheme();
  const cell = (key: SortKey, label: string, flex: number) => (
    <Press key={key} label={`照${label}排`} onPress={() => onSort(key)} style={{ flex, minHeight: sz(40), justifyContent: "center" }}>
      <Text variant="callout" bold tone={now === key ? "accent" : "muted"}>
        {label}
      </Text>
    </Press>
  );
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: sp(10), borderBottomWidth: 1, borderBottomColor: c.border, paddingRight: sp(8), paddingLeft: sp(8) + (picking ? sz(26) + sp(16) : 0) }}>
      {cell("name", "名字", 2)}
      {COLS.map((x) => cell(x.key, x.label, x.flex))}
      {cell("roles", "職務", 1.2)}
    </View>
  );
}
function Wide({ p, still }: { p: PersonRow; still: boolean }) {
  const { c, sz, sp } = useTheme();
  const style = { flexDirection: "row", alignItems: "center", gap: sp(10), minHeight: sz(60), paddingHorizontal: sp(8), borderBottomWidth: 1, borderBottomColor: c.border } as const;
  const cells = (
    <>
      <View style={{ flex: 2, flexDirection: "row", alignItems: "center", gap: sp(10), minWidth: 0 }}>
        <Avatar name={p.name} src={p.avatar} size={38} />
        <Text bold lines={1} style={{ flex: 1 }}>
          {p.name}
        </Text>
      </View>
      {COLS.map((x) => (
        <Text key={x.key} variant="callout" lines={2} style={{ flex: x.flex, minWidth: 0 }}>
          {x.say(p)}
        </Text>
      ))}
      <View style={{ flex: 1.2, alignItems: "flex-start" }}>
        <Marks p={p} />
      </View>
    </>
  );
  return still ? (
    <View style={style}>{cells}</View>
  ) : (
    <Press squeeze="row" href={`/admin/people/${p.id}`} label={p.name} style={style}>
      {cells}
    </Press>
  );
}
