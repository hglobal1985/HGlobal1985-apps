/** 協助窗口：指定誰可以幫哪些會員改資料；同一組人寫法不一樣時併成一組。只有超級管理員。 */
import { useState } from "react";
import { View } from "react-native";
import { useApi } from "@kit/data";
import { useStay } from "@kit/layers";
import { useTheme } from "@kit/theme";
import { BottomSheet, Button, EmptyState, ErrorView, SegmentTabs, SkeletonRows, Text, useSheetDismiss } from "@kit/ui";
import type { MyScope } from "@shared/id-api.ts";
import { AdminScreen } from "../../screen.tsx";
import { idGet } from "../data.ts";
import { FindMember } from "../find.tsx";
import { MemberLine } from "../member-line.tsx";
import { Groups } from "./groups.tsx";
import { HelperSheet } from "./helper-sheet.tsx";

export type Helper = { id: string; name: string; avatar: string | null; center: string | null; scopes: MyScope["scopes"] };
type Tab = "who" | "groups";
export default function Helpers() {
  const { sp } = useTheme();
  const [tab, setTab] = useStay<Tab>("tab", "who");
  const [find, setFind] = useState(false);
  const [open, setOpen] = useState<Pick<Helper, "id" | "name" | "scopes"> | null>(null);
  const { data, fail, loading, reload } = useApi<{ list: Helper[] }>(idGet("helpers/list", {}));
  return (
    <AdminScreen code="helpers" onRefresh={reload}>
      <SegmentTabs<Tab> options={[{ key: "who", label: "協助窗口" }, { key: "groups", label: "同一組的寫法" }]} value={tab} onChange={setTab} />
      {tab === "groups" ? (
        <Groups />
      ) : loading ? (
        <SkeletonRows />
      ) : !data ? (
        <ErrorView fail={fail!} onRetry={reload} />
      ) : (
        <View style={{ gap: sp(12) }}>
          <Text tone="muted">他們可以幫負責的會員改名字、獎銜、中心、傳統職業、上手、加入年份。改了馬上生效，會員會收到通知。審核員自動負責自己的中心。</Text>
          <Button fullWidth icon="add" label="指定一位窗口" onPress={() => setFind(true)} />
          <View>
            {data.list.map((h) => (
              <MemberLine key={h.id} m={h} sub={h.scopes.map((s) => s.label).join("、")} onPress={() => setOpen(h)} />
            ))}
          </View>
          {data.list.length ? null : <EmptyState icon="ph-handshake-fill" title="還沒有窗口" compact />}
        </View>
      )}
      {find ? (
        <BottomSheet title="請誰幫忙" tall onClose={() => setFind(false)}>
          <Pick onPick={(p) => setOpen({ ...p, scopes: data?.list.find((h) => h.id === p.id)?.scopes ?? [] })} />
        </BottomSheet>
      ) : open ? (
        <HelperSheet who={open} onClose={() => setOpen(null)} />
      ) : null}
    </AdminScreen>
  );
}
function Pick({ onPick }: { onPick: (p: { id: string; name: string }) => void }) {
  const close = useSheetDismiss();
  return <FindMember autoFocus onPick={(p) => close(() => onPick({ id: p.id, name: p.name }))} />;
}
