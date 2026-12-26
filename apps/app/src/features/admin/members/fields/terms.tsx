/** 打字提示的詞：改名時，填過這個詞的會員一起改；改成已經有的詞就是合併；拿掉只是不再提示。 */
import { useState } from "react";
import { View } from "react-native";
import { api, put, useApi } from "@kit/data";
import { useStay } from "@kit/layers";
import { useTheme } from "@kit/theme";
import { Button, EditSheet, EmptyState, ErrorView, Field, flashText, List, ListRow, Select, SkeletonRows, SortList, undoBar } from "@kit/ui";
import type { Saved } from "@shared/id-api.ts";
import { norm } from "@shared/text.ts";
import { act, freshId, idGet } from "../data.ts";

type Page = { pools: { key: string; label: string; n: number; ordered: boolean }[]; list: { term: string; uses: number }[] };
export function Terms() {
  const { sp } = useTheme();
  const [pool, setPool] = useStay("pool", "job_title");
  const [q, setQ] = useState("");
  const [open, setOpen] = useState<string | null>(null);
  const path = idGet("terms/list", { pool });
  const { data, fail, loading, reload } = useApi<Page>(path);
  const list = (data?.list ?? []).filter((t) => !q || norm(t.term).includes(norm(q)));
  const now = data?.pools.find((p) => p.key === pool);
  const say = (t: Page["list"][number]) => (t.uses ? `${t.uses} 位用` : "還沒有人用");
  const order = async (next: Page["list"]) => {
    put(path, { ...data, list: next });
    if (!(await act("terms/order", { pool, terms: next.map((t) => t.term) }, "順序換好了"))) await reload();
  };
  return (
    <View style={{ gap: sp(12) }}>
      <Select label="哪一欄的提示" value={pool} options={(data?.pools ?? []).map((p) => ({ key: p.key, label: p.label, count: p.n }))} onChange={(k) => (setPool(k), setQ(""))} />
      <Field kind="search" value={q} onChange={setQ} placeholder="找一個詞" clearable />
      <Button fullWidth variant="secondary" icon="add" label="加一個詞" onPress={() => setOpen("")} />
      {loading ? (
        <SkeletonRows />
      ) : !data ? (
        <ErrorView fail={fail!} onRetry={reload} />
      ) : now?.ordered && !q ? (
        <SortList items={list} keyOf={(t) => t.term} label={(t) => t.term} onChange={(next) => void order(next)} render={(t) => <ListRow dense title={t.term} subtitle={say(t)} onPress={() => setOpen(t.term)} />} />
      ) : (
        <List items={list} keyOf={(t) => t.term} rowHeight={60} empty={<EmptyState icon="search" title={q ? `沒有「${q}」` : "還沒有詞"} compact />} render={(t) => <ListRow dense title={t.term} subtitle={say(t)} onPress={() => setOpen(t.term)} line />} />
      )}
      {open !== null ? <TermSheet pool={pool} term={open} all={data?.list ?? []} onClose={() => setOpen(null)} /> : null}
    </View>
  );
}
function TermSheet({ pool, term, all, onClose }: { pool: string; term: string; all: Page["list"]; onClose: () => void }) {
  const [v, setV] = useState(term);
  const had = v.trim() !== term && all.some((t) => norm(t.term) === norm(v) && norm(t.term) !== norm(term));
  const done = (r: Saved, say: string) => {
    if (r.undo) undoBar(r.undo, freshId);
    else flashText(say);
    freshId();
  };
  const save = async () => done(await api<Saved>("POST", "/id/terms/save", { pool, ...(term ? { from: term } : {}), to: v.trim() }), term ? "改好了" : "加好了");
  const drop = async () => {
    if (await act("terms/drop", { pool, terms: [term] }, "不再提示了")) onClose();
  };
  return (
    <EditSheet title={term ? "改這個詞" : "加一個詞"} dirty={v.trim() !== term} why={v.trim() ? undefined : "還沒打字"} saveLabel={had ? "合併" : undefined} onSave={save} onClose={onClose}>
      <Field label="" value={v} onChange={setV} max={100} autoFocus={!term} hint={had ? "已經有這個詞了：按下去會合成一個，填過的會員一起改。" : term ? "填過這個詞的會員會一起改。" : undefined} />
      {term ? <Button variant="ghost" icon="eye-off-outline" label="不再提示這個詞" sub="會員已經填的不會變" onPress={() => void drop()} /> : null}
    </EditSheet>
  );
}
