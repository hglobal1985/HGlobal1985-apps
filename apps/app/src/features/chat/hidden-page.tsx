/** 已隱藏的對話：看得到、點得進去，按「恢復顯示」就回到聊天清單。 */
import { View } from "react-native";
import { useMore } from "@kit/data";
import { useSession } from "@kit/session";
import { useTheme } from "@kit/theme";
import { Button, EmptyState, ErrorView, List, LoadingRow, LoginPrompt, Screen, SkeletonRows } from "@kit/ui";
import type { ChatRow } from "@shared/chat.ts";
import { useAway } from "@/shell/again.ts";
import { HIDDEN, hideChat } from "./hide.ts";
import { ConvRow, ROW } from "./row.tsx";

export default function HiddenPage() {
  const { c, sp } = useTheme();
  const { state, viewAs } = useSession();
  useAway("chat", true);
  const mine = !viewAs && state === "member";
  const { items, more, loading, loadingMore, fail, reload } = useMore<ChatRow>(mine ? HIDDEN : null, { fresh: 5 });
  return (
    <Screen title="已隱藏的對話" up="/chat" subtitle="只有你看得到這一頁，對方不會知道" onRefresh={reload}>
      {viewAs ? (
        <EmptyState icon="lock-closed-outline" title="聊天內容只有本人看得到" />
      ) : state === "guest" ? (
        <LoginPrompt title="登入後就能聊天" />
      ) : loading || !mine ? (
        <SkeletonRows count={4} />
      ) : fail && !items.length ? (
        <ErrorView fail={fail} onRetry={reload} />
      ) : !items.length ? (
        <EmptyState icon="eye-off-outline" title="沒有隱藏的對話" body="在聊天清單長按一個對話，按「隱藏」就會收到這裡。訊息都還在；他再傳訊息來，會自己回到清單。" />
      ) : (
        <View style={{ borderRadius: sp(16), borderWidth: 1, borderColor: c.border, backgroundColor: c.surface, overflow: "hidden" }}>
          <List items={items} keyOf={(r) => r.peer.id} rowHeight={ROW + 1} more={more} footer={loadingMore ? <LoadingRow /> : null} render={(r, i) => <Row row={r} last={i === items.length - 1} />} />
        </View>
      )}
    </Screen>
  );
}
function Row({ row, last }: { row: ChatRow; last: boolean }) {
  const { c, sp } = useTheme();
  return (
    <View style={{ flexDirection: "row", alignItems: "center", paddingRight: sp(12), borderBottomWidth: last ? 0 : 1, borderBottomColor: c.border }}>
      <View style={{ flex: 1, minWidth: 0 }}>
        <ConvRow row={row} last />
      </View>
      <Button size="small" variant="secondary" label="恢復顯示" onPress={() => void hideChat(row.peer, false)} />
    </View>
  );
}
