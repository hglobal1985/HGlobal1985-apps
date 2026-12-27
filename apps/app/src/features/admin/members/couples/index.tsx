/** 夫妻：已經綁定的、最近綁定的（可以一鍵解除，獎銜退回原本的）、系統看起來像夫妻的。 */
import { useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { View } from "react-native";
import { useApi } from "@kit/data";
import { useStay } from "@kit/layers";
import { useViewer } from "@kit/session";
import { useTheme } from "@kit/theme";
import { Avatar, Button, EmptyState, ErrorView, Field, List, ListRow, Pill, SegmentTabs, SkeletonRows } from "@kit/ui";
import type { Couple, CoupleHalf } from "@shared/id-api.ts";
import { isSuper } from "@shared/member.ts";
import { agoText } from "@shared/time.ts";
import { AdminScreen } from "../../screen.tsx";
import { act, idGet } from "../data.ts";
import { useSlow } from "../find.tsx";
import { MatePage, Mates } from "./mates.tsx";
import { Maybe } from "./maybe.tsx";
import { pairOfCouple, together } from "./pair.ts";
import { BindSheet, PairSheet } from "./pair-sheet.tsx";

type Tab = "all" | "recent" | "pairs";
const BY: Record<string, string> = { member: "會員自己綁的", staff: "後台綁的", move: "從舊網站搬來的" };
export default function Couples() {
  const { a, b } = useLocalSearchParams<{ a?: string; b?: string }>();
  return a && b ? <MatePage key={`${a} ${b}`} a={a} b={b} /> : <All />;
}
function All() {
  const { sp } = useTheme();
  const boss = isSuper(useViewer());
  const asked = useLocalSearchParams<{ tab?: string }>().tab;
  const [tab, setTab] = useStay<Tab>("tab", asked === "recent" || (asked === "pairs" && boss) ? asked : "all");
  const [text, setText] = useStay("text", "");
  const q = useSlow(text);
  const [open, setOpen] = useState<Couple | "new" | null>(null);
  const { data, fail, loading, reload } = useApi<{ list: Couple[] }>(tab === "pairs" ? null : idGet("couples/list", { ...(tab === "recent" ? { recent: true } : {}), ...(q && tab === "all" ? { text: q } : {}) }), { keep: true });
  const pair = open && open !== "new" ? pairOfCouple(open) : null;
  return (
    <AdminScreen code="couples" onRefresh={reload}>
      <Button fullWidth icon="add" label="綁定一對夫妻" onPress={() => setOpen("new")} />
      <SegmentTabs<Tab> options={[{ key: "all", label: "已綁定" }, { key: "recent", label: "最近 30 天" }, ...(boss ? [{ key: "pairs" as const, label: "可能是夫妻" }] : [])]} value={tab} onChange={setTab} />
      {tab === "all" ? <Field kind="search" value={text} onChange={setText} placeholder="其中一位的名字" clearable /> : null}
      {tab === "pairs" ? (
        <>
          <Mates />
          <Maybe />
        </>
      ) : loading ? (
        <SkeletonRows />
      ) : !data ? (
        <ErrorView fail={fail!} onRetry={reload} />
      ) : (
        <View style={{ gap: sp(2) }}>
          <List
            items={data.list} keyOf={(x) => x.id} rowHeight={84}
            empty={<EmptyState icon="people-outline" title={tab === "recent" ? "最近 30 天沒有新的" : q ? `找不到「${q}」` : "還沒有綁定的夫妻"} body="會員把會員編號填成和另一半一樣，按「是」就綁在一起了。" />}
            render={(x) => <Row x={x} quick={tab === "recent"} onOpen={() => setOpen(x)} />}
          />
        </View>
      )}
      {open === "new" ? <BindSheet onClose={() => setOpen(null)} /> : pair ? <PairSheet pair={pair} onClose={() => setOpen(null)} /> : null}
    </AdminScreen>
  );
}
const halfSay = (h: CoupleHalf): string => (h.registered ? (h.noName ? "未填本名" : "") : "還沒註冊");
function Row({ x, quick, onOpen }: { x: Couple; quick: boolean; onOpen: () => void }) {
  const [busy, setBusy] = useState(false);
  const pair = pairOfCouple(x);
  if (!pair) return null;
  const end = async () => {
    setBusy(true);
    await act("couples/end", { id: pair.people[0].id }, "解除了");
    setBusy(false);
  };
  const how = [x.mode === "shared" ? x.rank : "獎銜各自用", x.people[0]?.center, x.by ? BY[x.by] : "", quick ? agoText(x.at) : ""].filter(Boolean).join("・");
  return (
    <ListRow
      title={together(pair)} subtitle={how} note={x.people.map((h) => (halfSay(h) ? `${h.name}：${halfSay(h)}` : "")).filter(Boolean).join("、") || undefined} onPress={onOpen} line
      leading={
        <View style={{ flexDirection: "row" }}>
          {x.people.map((h, i) => (
            <View key={h.id} style={i ? { marginLeft: -14 } : null}>
              <Avatar name={h.name} src={h.avatar} size={40} />
            </View>
          ))}
        </View>
      }
      right={!quick && x.custom ? <Pill tone="muted" label="自己取的" /> : undefined}
      action={quick ? <Button size="small" variant="ghost" label="解除" loading={busy} onPress={() => void end()} /> : undefined}
    />
  );
}
