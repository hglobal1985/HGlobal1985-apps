/** 一門課的名單（/course/:id/roster）：報名的人，或不用報名的課有誰訂閱。可以找人、移除、匯出試算表。 */
import { useLocalSearchParams } from "expo-router";
import { useDeferredValue, useState } from "react";
import { View } from "react-native";
import { useMore, withQuery } from "@kit/data";
import { go } from "@kit/layers";
import { useTheme } from "@kit/theme";
import { Button, Chips, EmptyState, ErrorView, Field, List, Menu, PersonRow, Pill, saveFile, Screen, SkeletonRows, Text, TopBarButton } from "@kit/ui";
import { agoText } from "@shared/time.ts";
import { ORDER_LABEL, type RosterPage as Page, type RosterRow, viaLabel } from "@shared/walk/order.ts";
import { BackSheet } from "./back-sheet.tsx";
import { personOf, TONE } from "./say.ts";

type State = "all" | "ok" | "pending" | "invite";
export default function RosterPage() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { sp } = useTheme();
  const [q, setQ] = useState("");
  const [state, setState] = useState<State>("all");
  const [out, setOut] = useState<RosterRow | null>(null);
  const find = useDeferredValue(q.trim());
  const { items, first, more, loadingMore, loading, fail, reload } = useMore<RosterRow, Page>(withQuery(`/courses/${id}/roster`, { state: state === "all" ? undefined : state, q: find || undefined }), { fresh: 10 });
  const [seen, setSeen] = useState<Page | undefined>();
  if (first && first !== seen) setSeen(first);
  // 換篩選、打字的時候，上面的課名和人數先留著，不要閃一下。
  const p = first ?? seen;
  const orders = p?.kind !== "follows";
  const title = p ? (orders ? "報名名單" : "訂閱名單") : "名單";
  return (
    <Screen
      title={title}
      subtitle={p?.title}
      up={p?.path ?? "/find"}
      width="wide"
      onRefresh={reload}
      right={p ? <TopBarButton icon="download-outline" label="匯出試算表" onPress={() => void saveFile(`/courses/${id}/roster.csv`, `${p.title} ${title}.csv`)} /> : undefined}
    >
      {p ? (
        <View style={{ gap: sp(12) }}>
          {orders ? (
            <Chips
              label="狀態"
              options={[
                { key: "all", label: "全部", count: p.n.all },
                { key: "ok", label: "已報名", count: p.n.ok },
                { key: "pending", label: "審核中", count: p.n.pending },
                { key: "invite", label: "用邀請碼", count: p.n.invite },
              ]}
              value={state}
              onChange={(k) => setState(k as State)}
            />
          ) : (
            <Text tone="muted">{p.n.all} 位訂閱</Text>
          )}
          {p.n.all > 8 ? <Field label="" kind="search" value={q} onChange={setQ} placeholder="找名字、中心、獎銜" clearable /> : null}
        </View>
      ) : null}
      {loading ? (
        <SkeletonRows count={6} />
      ) : fail && !items.length ? (
        <ErrorView fail={fail} onRetry={reload} />
      ) : (
        <List
          items={items}
          keyOf={(r) => r.who.id}
          rowHeight={72}
          empty={<EmptyState icon="people-outline" title={find || state !== "all" ? "沒有符合的人" : orders ? "還沒有人報名" : "還沒有人訂閱"} />}
          render={(r) => (
            <PersonRow
              person={personOf(r.who)}
              sub={[r.state ? viaLabel(r.via, r.need) : "訂閱", agoText(r.at)].join("・")}
              right={
                <View style={{ flexDirection: "row", alignItems: "center", gap: sp(2) }}>
                  {r.state ? <Pill label={ORDER_LABEL[r.state]} tone={TONE[r.state]} /> : null}
                  {p?.remove && r.order ? (
                    <Menu
                      items={[
                        { label: "看這筆報名", icon: "document-text-outline", onPress: () => go(`/me/orders/${r.order}`) },
                        r.state === "ok" || r.state === "pending" ? { label: "移除上課資格", icon: "trash-outline", danger: true, onPress: () => setOut(r) } : null,
                      ]}
                    />
                  ) : null}
                </View>
              }
            />
          )}
        />
      )}
      {more ? <Button variant="secondary" label="看更多" loading={loadingMore} onPress={more} /> : null}
      {out ? <BackSheet out ids={[out.order!]} names={`${out.who.name}・${p?.title ?? ""}`} onClose={() => setOut(null)} onDone={() => void reload()} /> : null}
    </Screen>
  );
}
