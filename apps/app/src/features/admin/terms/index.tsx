/** 分類、系列、場地：全站一起改名、合在一起、拿掉；看哪些課在用。 */
import { useState } from "react";
import { useApi } from "@kit/data";
import { Card, EmptyState, ErrorView, Field, lazyPart, ListRow, SegmentTabs, SkeletonRows, Text } from "@kit/ui";
import { type TermsPage } from "@shared/terms.ts";
import { norm } from "@shared/text.ts";
import { AdminScreen } from "../screen.tsx";
import { type Item, type Tab, TABS, TERMS } from "./part.ts";

const TermSheet = lazyPart(() => import("./term-sheet.tsx"));

const itemsOf = (d: TermsPage, tab: Tab): Item[] =>
  tab === "series"
    ? d.series.map((s) => ({ tab, key: s.id, name: s.title, n: s.n, also: "", fixed: s.fixed })).sort((a, b) => b.n - a.n)
    : d[tab].map((t) => ({ tab, key: t.name, name: t.name, n: t.n, also: t.also.join("、"), fixed: false }));

export default function Terms() {
  const { data, fail, reload } = useApi<TermsPage>(TERMS, { fresh: 0 });
  const [tab, setTab] = useState<Tab>("cat");
  const [q, setQ] = useState("");
  const [open, setOpen] = useState<Item | null>(null);
  const all = data ? itemsOf(data, tab) : [];
  const list = q ? all.filter((x) => norm(x.name).includes(norm(q))) : all;
  const label = TABS.find((t) => t.key === tab)!.label;
  return (
    <AdminScreen code="terms" onRefresh={reload} width="read">
      {!data ? (
        fail ? <ErrorView fail={fail} onRetry={reload} /> : <SkeletonRows />
      ) : (
        <>
          <SegmentTabs options={TABS.map((t) => ({ key: t.key, label: `${t.label} ${itemsOf(data, t.key).length}` }))} value={tab} onChange={setTab} />
          {all.length > 8 ? <Field kind="search" value={q} onChange={setQ} placeholder={`找${label}`} /> : null}
          {list.length ? (
            <Card gap={0}>
              {list.map((x, i) => (
                <ListRow key={x.key} line={i < list.length - 1} title={x.name} subtitle={x.also ? `也用在 ${x.also}` : undefined} right={<Text tone="muted">{x.n ? `${x.n} 門課` : "沒有課"}</Text>} onPress={() => setOpen(x)} />
              ))}
            </Card>
          ) : (
            <EmptyState icon="pricetags-outline" title={q ? `沒有「${q}」` : `還沒有${label}`} body={q ? "換個說法找找看。" : `編輯課程時填了${label}，就會出現在這裡。`} />
          )}
        </>
      )}
      {open ? <TermSheet x={open} others={all} onClose={() => setOpen(null)} /> : null}
    </AdminScreen>
  );
}
