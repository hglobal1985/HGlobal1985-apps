/** 每一款 App：哪幾款用這裡的會員登入。點一款看詳細、改登記；拖了換順序。另外兩件：共用功能、確認本人用的裝置。 */
import { useState } from "react";
import { View } from "react-native";
import { useLocalSearchParams } from "expo-router";
import { put, useApi } from "@kit/data";
import { go, useStay } from "@kit/layers";
import { useTheme } from "@kit/theme";
import { Button, ErrorView, Icon, Img, lazyPart, ListRow, Pill, SegmentTabs, SkeletonRows, SortList, Text } from "@kit/ui";
import type { AppView } from "@shared/id-api.ts";
import { AdminScreen } from "../../screen.tsx";
import { act, idGet } from "../data.ts";
import { lineOf, onePath, STATE } from "./say.ts";

const AddSheet = lazyPart(() => import("./add-sheet.tsx"));
const Together = lazyPart(() => import("./together.tsx"));
const Devices = lazyPart(() => import("./devices.tsx"));

export type AppsView = { apps: AppView[]; choices: { key: string; label: string; group: string }[]; scopes: Record<string, string>; purposes: Record<string, string> };
export const APPS_LIST = idGet("apps/list", {});
type Tab = "apps" | "together" | "devices";
export default function AppsPage() {
  const { sp } = useTheme();
  const from = useLocalSearchParams<{ tab?: Tab }>().tab;
  const [tab, setTab] = useStay<Tab>("tab", from ?? "apps");
  const [add, setAdd] = useState(false);
  const { data, fail, loading, reload } = useApi<AppsView>(APPS_LIST);
  const order = async (apps: AppView[]) => {
    put(APPS_LIST, { ...data, apps });
    if (!(await act("apps/order", { ids: apps.map((a) => a.id) }, "順序換好了"))) await reload();
  };
  return (
    <AdminScreen code="apps" onRefresh={reload}>
      <SegmentTabs<Tab> options={[{ key: "apps", label: "App" }, { key: "together", label: "共用功能" }, { key: "devices", label: "確認本人" }]} value={tab} onChange={setTab} />
      {tab === "together" ? (
        <Together />
      ) : tab === "devices" ? (
        <Devices />
      ) : loading ? (
        <SkeletonRows />
      ) : !data ? (
        <ErrorView fail={fail!} onRetry={reload} />
      ) : (
        <View style={{ gap: sp(12) }}>
          <Button fullWidth icon="add" label="接上一款新的 App" onPress={() => setAdd(true)} />
          <SortList
            items={data.apps} keyOf={(a) => a.id} label={(a) => a.name} onChange={(next) => void order(next)}
            render={(a) => (
              <ListRow
                title={a.name} subtitle={lineOf(a)} note={a.hook.failed ? `有 ${a.hook.failed} 則通知送不出去` : (a.why ?? undefined)} leading={<AppIcon a={a} />}
                right={a.state === "on" ? undefined : <Pill tone={STATE[a.state].tone} label={STATE[a.state].label} />} onPress={() => go(onePath(a.id))}
              />
            )}
          />
          <Text variant="caption" tone="muted">
            名稱、圖示、網址只在這裡登記；改了，每一款 App 上的「其他 App」都會一起換。
          </Text>
        </View>
      )}
      {add && data ? <AddSheet had={data.apps.map((a) => a.id)} onClose={() => setAdd(false)} /> : null}
    </AdminScreen>
  );
}
export function AppIcon({ a, size = 44 }: { a: Pick<AppView, "name" | "icon" | "kind">; size?: number }) {
  const { c, sz } = useTheme();
  const box = { width: sz(size), height: sz(size), borderRadius: sz(size) * 0.24 };
  return a.icon ? <Img src={a.icon} alt="" style={box} /> : (
    <View style={{ ...box, backgroundColor: c.accentSoft, alignItems: "center", justifyContent: "center" }}>
      <Icon name={a.kind === "login" ? "globe-outline" : "ph-squares-four-fill"} size={size * 0.52} color={c.accentText} />
    </View>
  );
}
