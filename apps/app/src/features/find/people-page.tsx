/** 人物：所有上台分享的人。上面一個框只找人；可以只看同中心的、我訂閱的。 */
import { useDeferredValue, useMemo } from "react";
import { View } from "react-native";
import { useApi } from "@kit/data";
import { useStay } from "@kit/layers";
import { columnsFor, useRoom, useTheme } from "@kit/theme";
import { Avatar, Card, Chips, EmptyState, ErrorView, Field, Icon, List, Screen, SkeletonRows, Text } from "@kit/ui";
import { wordsOf } from "@shared/text.ts";
import type { FindPerson } from "@shared/walk/find.ts";

type Only = "all" | "near" | "mine";
export default function PeoplePage() {
  const { data, fail, loading, reload } = useApi<{ items: FindPerson[] }>("/find/people", { fresh: 120 });
  const [q, setQ] = useStay("q", "");
  const [only, setOnly] = useStay<Only>("only", "all");
  const typed = useDeferredValue(q);
  const all = data?.items;
  const cols = columnsFor(useRoom(), 160, 12, 5);
  const items = useMemo(() => {
    const words = wordsOf(typed.toLowerCase());
    return (all ?? []).filter((p) => (only === "all" || (only === "near" ? p.near : p.followed)) && words.every((w) => [p.name, p.rank, p.center, ...p.titles].some((t) => t.toLowerCase().includes(w))));
  }, [all, typed, only]);
  const near = all?.filter((p) => p.near).length ?? 0;
  const mine = all?.filter((p) => p.followed).length ?? 0;
  return (
    <Screen
      title="人物"
      up="/find"
      width="wide"
      onRefresh={reload}
      top={
        <>
          <Field kind="search" value={q} onChange={setQ} placeholder="找名字、職稱、中心、獎銜" max={40} />
          {near || mine ? <Chips scroll value={only} onChange={setOnly} options={[{ key: "all", label: "全部", count: all?.length }, ...(near ? [{ key: "near" as const, label: "同中心", count: near }] : []), ...(mine ? [{ key: "mine" as const, label: "我訂閱的", count: mine }] : [])]} /> : null}
        </>
      }
    >
      {loading ? <SkeletonRows count={6} /> : !data ? <ErrorView fail={fail} onRetry={reload} /> : <List items={items} keyOf={(p) => p.id} columns={cols} gap={12} rowHeight={210} empty={<EmptyState icon="search" title="找不到符合的人物" body="換一個字，或只打名字其中一個字。" />} render={(p) => <Who p={p} />} />}
    </Screen>
  );
}
/** 一位：大頭照、名字、獎銜、中心、職稱、講過幾堂。 */
function Who({ p }: { p: FindPerson }) {
  const { c, sp } = useTheme();
  return (
    <Card href={p.path} label={p.name} gap={4} style={{ flex: 1, alignItems: "center" }}>
      <View style={{ paddingBottom: sp(4) }}>
        <Avatar name={p.name} src={p.pic?.src} size={84} badge={p.badge} />
        {p.followed ? (
          <View style={{ position: "absolute", left: -4, top: -2 }}>
            <Icon name="notifications" size={20} color={c.gold} />
          </View>
        ) : null}
      </View>
      <Text bold center lines={2}>
        {p.name}
      </Text>
      {p.rank ? (
        <Text variant="callout" tone="accent" center lines={2}>
          {p.rank}
        </Text>
      ) : null}
      {p.center ? (
        <Text variant="caption" tone="muted" center lines={2}>
          {p.center}
        </Text>
      ) : null}
      {p.titles.length ? (
        <Text variant="caption" tone="muted" center lines={2}>
          {p.titles.slice(0, 2).join("、")}
        </Text>
      ) : null}
      <View style={{ flex: 1 }} />
      <Text variant="caption" tone="muted" center>
        {p.outside ? "非寰宇・" : ""}
        {p.lessons} 個教材
      </Text>
    </Card>
  );
}
