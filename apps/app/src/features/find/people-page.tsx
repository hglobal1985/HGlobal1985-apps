/** 寰宇明星的「全部」（/find?tab=people）：所有上台分享的人。上面一個框只找人；可以只看可以問 AI 的、我訂閱的、同中心的；可以問 AI 的有「AI」標示。 */
import { useDeferredValue, useMemo } from "react";
import { View } from "react-native";
import { useApi } from "@kit/data";
import { useStay } from "@kit/layers";
import { columnsFor, useRoom, useTheme } from "@kit/theme";
import { Avatar, Card, Chips, EmptyState, ErrorView, Field, List, Pill, Screen, SkeletonRows, Text } from "@kit/ui";
import { aiOrder } from "@shared/asks.ts";
import { wordsOf } from "@shared/text.ts";
import type { FindPerson } from "@shared/walk/find.ts";
import { reshuffle, useAiOrder } from "../ask/order.ts";
import { useHeadName } from "./head-name.ts";

type Only = "all" | "ask" | "near" | "mine";
const PASS: Record<Only, (p: FindPerson) => boolean> = { all: () => true, ask: (p) => p.ask, near: (p) => p.near, mine: (p) => p.followed };
export default function PeoplePage() {
  const { data, fail, loading, reload } = useApi<{ items: FindPerson[] }>("/find/people", { fresh: 120 });
  const name = useHeadName("people");
  const [q, setQ] = useStay("q", "");
  const [only, setOnly] = useStay<Only>("only", "all");
  const typed = useDeferredValue(q);
  const all = data?.items;
  const cols = columnsFor(useRoom(), 160, 12, 5);
  const seed = useAiOrder();
  const items = useMemo(() => {
    const words = wordsOf(typed.toLowerCase());
    const list = (all ?? []).filter((p) => PASS[only](p) && words.every((w) => [p.name, p.rank, p.center, ...p.titles].some((t) => t.toLowerCase().includes(w))));
    // 「可以問 AI」也是問 AI 的名單：和聊天「AI」那一類同一種排法。
    return only === "ask" ? aiOrder(list, seed) : list;
  }, [all, typed, only, seed]);
  const chips = ([["ask", "可以問 AI"], ["mine", "我訂閱的"], ["near", "同中心"]] as const).flatMap(([key, label]) => {
    const count = all?.filter(PASS[key]).length;
    return count ? [{ key, label, count }] : [];
  });
  return (
    <Screen
      title={name}
      up="/find"
      width="wide"
      onRefresh={reload}
      top={
        <>
          <Field kind="search" value={q} onChange={setQ} placeholder="找名字、傳統職業、中心、獎銜" max={40} />
          {chips.length ? <Chips scroll value={only} onChange={(k) => (k === "ask" && only !== "ask" && reshuffle(), setOnly(k))} options={[{ key: "all" as Only, label: "全部", count: all?.length }, ...chips]} /> : null}
        </>
      }
    >
      {loading ? <SkeletonRows count={6} /> : !data ? <ErrorView fail={fail} onRetry={reload} /> : <List items={items} keyOf={(p) => p.id} columns={cols} gap={12} rowHeight={210} empty={<EmptyState icon="search" title="找不到符合的人物" body="換一個字，或只打名字其中一個字。" />} render={(p) => <Who p={p} />} />}
    </Screen>
  );
}
/** 一位：大頭照、名字、獎銜、中心、傳統職業、講過幾堂。 */
function Who({ p }: { p: FindPerson }) {
  const { sp } = useTheme();
  return (
    <Card href={p.path} label={p.name} gap={4} style={{ flex: 1, alignItems: "center" }}>
      <View style={{ paddingBottom: sp(4) }}>
        <Avatar name={p.name} src={p.pic?.src} size={84} badge={p.badge} />
      </View>
      <Text bold center lines={2}>
        {p.name}
      </Text>
      {p.ask || p.followed ? (
        <View style={{ flexDirection: "row", flexWrap: "wrap", justifyContent: "center", gap: sp(4) }}>
          {p.ask ? <Pill label="AI" tone="accent" icon="sparkles" /> : null}
          {p.followed ? <Pill label="已訂閱" /> : null}
          {p.ask && p.pin ? <Pill tone="gold" icon="ph-push-pin-fill" label="已釘選" /> : null}
        </View>
      ) : null}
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
