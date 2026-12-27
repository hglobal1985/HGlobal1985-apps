/** 重複的人：系統找到像同一個人的，擺在一起比對、選留哪一邊；七天內可以拆回。?a=&b= 直接打開比對。 */
import { useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { View } from "react-native";
import { useApi } from "@kit/data";
import { go, useStay } from "@kit/layers";
import { useTheme } from "@kit/theme";
import { Button, Card, CardGrid, EmptyState, ErrorView, ListRow, SegmentTabs, SkeletonRows, Text } from "@kit/ui";
import { type Dup, type DupSide, isMates, type MergeRow } from "@shared/id-api.ts";
import { whenText } from "@shared/time.ts";
import { AdminScreen } from "../../screen.tsx";
import { useDups } from "../couples/mates.tsx";
import { act, idGet } from "../data.ts";
import { FindMember } from "../find.tsx";
import { MemberLine } from "../member-line.tsx";
import { Two } from "../two.tsx";
import { Compare } from "./compare.tsx";

export default function Merge() {
  const { a, b } = useLocalSearchParams<{ a?: string; b?: string }>();
  if (a && b)
    return (
      <AdminScreen code="merge" title="比對兩個帳號" up="/admin/merge">
        <Compare key={`${a} ${b}`} a={a} b={b} />
      </AdminScreen>
    );
  if (a) return <PickOther a={a} />;
  return <Lists />;
}
const path = (a: string, b?: string): string => `/admin/merge?a=${encodeURIComponent(a)}${b ? `&b=${encodeURIComponent(b)}` : ""}`;
/** 只有一位：再選另一位。 */
function PickOther({ a }: { a: string }) {
  return (
    <AdminScreen code="merge" title="再選另一個帳號" up="/admin/merge">
      <FindMember all autoFocus label="同一個人的另一個帳號" skip={[a]} onPick={(p) => go(path(a, p.id), "replace")} />
    </AdminScreen>
  );
}
type Tab = "open" | "done" | "pick";
function Lists() {
  const [tab, setTab] = useStay<Tab>("tab", "open");
  const { data: all, fail, loading, reload } = useDups();
  // 編號一樣的多半是夫妻，不是同一個人：不在這裡，去「夫妻」那一頁
  const mates = all?.list.filter(isMates).length ?? 0;
  const data = all && { list: all.list.filter((x) => !isMates(x)) };
  const done = useApi<{ list: MergeRow[] }>(tab === "done" ? idGet("merge/list", {}) : null);
  const now = tab === "done" ? done : { data, fail, loading, reload };
  return (
    <AdminScreen code="merge" count={data?.list.length || undefined} onRefresh={now.reload}>
      <SegmentTabs<Tab> options={[{ key: "open", label: "可能重複", count: data?.list.length }, { key: "done", label: "合併過的" }, { key: "pick", label: "自己挑" }]} value={tab} onChange={setTab} />
      {tab === "open" && mates ? <ListRow icon="ph-heart-fill" title={`另外有 ${mates} 對可能是夫妻`} subtitle="會員編號一樣，是兩位會員，不用合併" href="/admin/couples?tab=pairs" /> : null}
      {tab === "pick" ? (
        <FindMember all label="先選其中一個帳號" onPick={(p) => go(path(p.id))} />
      ) : now.loading ? (
        <SkeletonRows />
      ) : now.fail && !now.data ? (
        <ErrorView fail={now.fail} onRetry={now.reload} />
      ) : tab === "done" ? (
        <Done list={done.data?.list ?? []} />
      ) : data?.list.length ? (
        <CardGrid min={340} max={2}>
          {data.list.map((d) => (
            <Pair key={`${d.a.id} ${d.b.id}`} d={d} />
          ))}
        </CardGrid>
      ) : (
        <EmptyState icon="ph-check-circle-fill" title="沒有像同一個人的" body="名字、會員編號、電話或信箱一樣的，系統會列在這裡，由你決定。" />
      )}
    </AdminScreen>
  );
}
const sideSay = (s: DupSide): string => [s.registered ? "" : "人名簿", s.center, s.rank, s.numbers.join("、")].filter(Boolean).join("・") || "沒有其他資料";
function Pair({ d }: { d: Dup }) {
  const [busy, setBusy] = useState("");
  const run = async (key: string, path: string, say: string) => {
    setBusy(key);
    await act(path, { a: d.a.id, b: d.b.id }, say);
    setBusy("");
  };
  const no = () => run("no", "dups/different", "記住了，不再列出來");
  return (
    <Card gap={10}>
      <Text variant="callout" bold tone="warning">
        {d.why}
      </Text>
      <View>
        <MemberLine m={d.a} sub={sideSay(d.a)} />
        <MemberLine m={d.b} sub={sideSay(d.b)} line={false} />
      </View>
      <Two>
        <Button fullWidth variant="secondary" label="不是同一個人" loading={busy === "no"} disabled={!!busy} onPress={() => void no()} />
        <Button fullWidth label="比對、合併" href={path(d.a.id, d.b.id)} />
      </Two>
    </Card>
  );
}
function Done({ list }: { list: MergeRow[] }) {
  const { sp } = useTheme();
  const [busy, setBusy] = useState("");
  const split = async (m: MergeRow) => {
    setBusy(m.id);
    await act("merge/undo", { id: m.id }, "拆回兩個帳號了，兩位都會收到通知");
    setBusy("");
  };
  if (!list.length) return <EmptyState icon="git-merge-outline" title="最近 30 天沒有合併過" compact />;
  return (
    <View style={{ gap: sp(2) }}>
      {list.map((m) => (
        <ListRow
          key={m.id} title={`${m.dropped.name} 併進 ${m.kept.name}`} subtitle={[whenText(m.at), m.by, m.undoneAt ? "已經拆回" : ""].filter(Boolean).join("・")} href={`/admin/people/${m.kept.id}`} line
          action={m.canUndo ? <Button size="small" variant="ghost" label="拆回" loading={busy === m.id} onPress={() => void split(m)} /> : undefined}
        />
      ))}
    </View>
  );
}
