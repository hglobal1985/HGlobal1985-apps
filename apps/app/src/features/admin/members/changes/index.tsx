/**
 * 會員資料的紀錄：會員中心裡的每一次改變，誰改的、改了誰、從什麼變成什麼。
 * 看錯了、改錯了可以整批退回。?member=編號：只看這一位的（從會員那一頁點「看全部」進來）。
 */
import { useState } from "react";
import { View } from "react-native";
import { useLocalSearchParams } from "expo-router";
import { useMore } from "@kit/data";
import { go } from "@kit/layers";
import { useTheme } from "@kit/theme";
import { Button, EmptyState, ErrorView, Field, List, ListRow, SegmentTabs, Select, SkeletonRows, Text } from "@kit/ui";
import type { Change } from "@shared/id-api.ts";
import { dateLine, twDay } from "@shared/time.ts";
import { AdminScreen } from "../../screen.tsx";
import { idMore } from "../data.ts";
import { useSlow } from "../find.tsx";
import { ChangeRow } from "./row.tsx";
import { byDay } from "./say.ts";

type By = "people" | "system";
type Page = { items: Change[]; next: string | null; what: { code: string; label: string }[] };
export default function Changes() {
  const { sp } = useTheme();
  const { member } = useLocalSearchParams<{ member?: string }>();
  const [by, setBy] = useState<By>("people");
  const [text, setText] = useState("");
  const [what, setWhat] = useState<string | null>(null);
  const q = useSlow(text, 300);
  const body = member ? { member, by: "all" } : { by, ...(q ? { text: q } : {}), ...(what ? { what } : {}) };
  const { items, first, fail, loading, more, loadingMore, reload } = useMore<Change, Page>(idMore("changes/list", body), { fresh: 15 });
  const him = member ? items.flatMap((x) => x.members).find((m) => m.id === member)?.name : undefined;
  return (
    <AdminScreen code="changes" title={member ? `${him ?? "這一位"}的紀錄` : undefined} width="read" onRefresh={reload}>
      {member ? (
        <Button fullWidth size="small" variant="secondary" label="看全部會員的紀錄" onPress={() => go("/admin/changes", "replace")} />
      ) : (
        <>
          <SegmentTabs<By> options={[{ key: "people", label: "有人改的" }, { key: "system", label: "系統自動做的" }]} value={by} onChange={setBy} />
          <Field kind="search" value={text} onChange={setText} placeholder="改的人、被改的人的名字" clearable />
          <Select label="哪一種" value={what} options={(first?.what ?? []).map((x) => ({ key: x.code, label: x.label }))} onChange={setWhat} onClear={() => setWhat(null)} placeholder="全部" />
        </>
      )}
      {fail && !items.length ? (
        <ErrorView fail={fail} onRetry={reload} />
      ) : loading ? (
        <SkeletonRows />
      ) : (
        <List
          items={byDay(items)} keyOf={(x) => x.key} rowHeight={96} more={more} footer={loadingMore ? <SkeletonRows /> : null}
          empty={<EmptyState icon="ph-clock-counter-clockwise-bold" title="沒有紀錄" body={q || what ? "換個條件試試。" : "搬到新網站以後，有人改了會員資料，這裡就看得到。"} compact />}
          render={(x) => (x.row ? <ChangeRow x={x.row} member={member} who={!member || x.row.people > 1} /> : <Day day={x.day!} />)}
        />
      )}
      {member ? null : (
        <View style={{ paddingTop: sp(6) }}>
          <ListRow dense icon="ph-clock-counter-clockwise-bold" title="課程、設定、報名這些的紀錄" subtitle="在「操作紀錄」" href="/admin/log" />
        </View>
      )}
    </AdminScreen>
  );
}
function Day({ day }: { day: string }) {
  const { sp } = useTheme();
  const name = day === twDay() ? "今天" : day === twDay(Date.now() - 86_400_000) ? "昨天" : dateLine(Date.parse(`${day}T04:00:00Z`));
  return (
    <Text variant="headline" style={{ paddingTop: sp(12) }}>
      {name}
    </Text>
  );
}
