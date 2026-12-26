/** 報名紀錄（/me/orders）：我的報名；負責審核的人多兩個分頁（要審的、審過的）。 */
import { useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";
import { View } from "react-native";
import { useApi } from "@kit/data";
import { useStay } from "@kit/layers";
import { useSession } from "@kit/session";
import { useTheme } from "@kit/theme";
import { Button, ErrorView, LoginPrompt, saveFile, Screen, SegmentTabs, SkeletonRows, Text, TopBarButton } from "@kit/ui";
import type { MyOrders } from "@shared/walk/order.ts";
import { did } from "@/features/achieve/did.ts";
import { BackSheet } from "./back-sheet.tsx";
import { Mine } from "./mine.tsx";
import { pass, Review } from "./review.tsx";

type Tab = "mine" | "wait" | "done";
export default function OrdersPage() {
  const { viewer } = useSession();
  const { sp } = useTheme();
  const { tab: at } = useLocalSearchParams<{ tab?: string }>();
  const { data, fail, loading, reload } = useApi<MyOrders>(viewer ? "/orders" : null, { fresh: 10 });
  const [tab, setTab] = useStay<Tab | null>("tab", at === "review" || at === "wait" ? "wait" : at === "done" ? "done" : null);
  const [ids, setIds] = useState<string[]>([]);
  const [back, setBack] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => did("orders_view"), []);
  const n = data?.review ?? null;
  // 有要審的就先開「要審的」：進來多半是為了這個。
  const now: Tab = n === null ? "mine" : (tab ?? (n > 0 && !data?.items.length ? "wait" : "mine"));
  // 自動開到「要審核」以後就停在那裡：審完最後一筆不可以自己跳走（還要看得到「已通過、復原」）。
  useEffect(() => {
    if (now === "wait") setTab("wait");
  }, [now, setTab]);
  const change = (t: Tab) => {
    setTab(t);
    setIds([]);
  };
  const footer =
    now === "wait" && ids.length ? (
      <View style={{ flexDirection: "row", alignItems: "center", gap: sp(10) }}>
        <Text bold style={{ flex: 1 }}>
          選了 {ids.length} 筆
        </Text>
        <Button variant="cancel" label="退回" onPress={() => setBack(true)} />
        <Button
          label="通過"
          loading={busy}
          onPress={() => {
            setBusy(true);
            void pass(ids).finally(() => {
              setBusy(false);
              setIds([]);
            });
          }}
        />
      </View>
    ) : undefined;
  return (
    <Screen title="報名紀錄" up="/me" width="wide" onRefresh={reload} footer={footer} right={now !== "mine" ? <TopBarButton icon="download-outline" label="匯出試算表" onPress={() => void saveFile(`/orders/review.csv?state=${now === "done" ? "done" : "pending"}`, now === "done" ? "報名審核紀錄.csv" : "待審核的報名.csv")} /> : undefined}>
      {!viewer ? (
        <LoginPrompt title="登入後看報名紀錄" body="報名過的課、審核結果、快要開始的活動都在這裡。" />
      ) : loading ? (
        <SkeletonRows count={5} picture />
      ) : !data ? (
        <ErrorView fail={fail!} onRetry={reload} />
      ) : (
        <>
          {n === null ? null : (
            <SegmentTabs
              options={[
                { key: "mine", label: "我的報名" },
                { key: "wait", label: "要審核", count: n || undefined },
                { key: "done", label: "審過的" },
              ]}
              value={now}
              onChange={(k) => change(k as Tab)}
            />
          )}
          {now === "mine" ? <Mine items={data.items} /> : <Review key={now} done={now === "done"} picked={{ ids, set: setIds }} />}
        </>
      )}
      {back ? <BackSheet ids={ids} names={`選了 ${ids.length} 筆，原因會一起寫給他們`} onClose={() => setBack(false)} onDone={() => setIds([])} /> : null}
    </Screen>
  );
}
