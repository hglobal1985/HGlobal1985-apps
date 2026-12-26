/** 幫人接回帳號：換了登入方式、自己確認不了的人。看過以後按「就是他」，那個登入就接到原本的帳號。 */
import { useState } from "react";
import { View } from "react-native";
import { useApi } from "@kit/data";
import { useTheme } from "@kit/theme";
import { BottomSheet, Button, Card, CardGrid, EmptyState, ErrorView, SkeletonRows, Text, undoBar, useSheetDismiss } from "@kit/ui";
import type { Claim, PersonRow } from "@shared/id-api.ts";
import { whenText } from "@shared/time.ts";
import { AdminScreen } from "../../screen.tsx";
import { act, idGet } from "../data.ts";
import { FindMember } from "../find.tsx";

type Who = { id: string; name: string };
export default function Claims() {
  const { data, fail, loading, reload } = useApi<{ list: Claim[] }>(idGet("claims/list", {}), { fresh: 0 });
  const [gone, setGone] = useState<string[]>([]);
  const [find, setFind] = useState<Claim | null>(null);
  const list = (data?.list ?? []).filter((x) => !gone.includes(x.id));
  // 接錯了等於讓別人進他的帳號：等五秒沒按復原才真的接
  const decide = (x: Claim, who: Who | null) => {
    setGone((o) => [...o, x.id]);
    const back = () => setGone((o) => o.filter((id) => id !== x.id));
    undoBar(who ? `把「${x.name}」接到${who.name}` : `不接「${x.name}」`, {
      undo: back,
      commit: async () => {
        if (!(await act("claims/decide", { id: x.id, member: who?.id ?? null }, who ? "接好了，他可以登入了" : "好了"))) back();
      },
    });
  };
  return (
    <AdminScreen code="claims" count={list.length || undefined} onRefresh={reload}>
      {loading ? (
        <SkeletonRows />
      ) : !data ? (
        <ErrorView fail={fail!} onRetry={reload} />
      ) : list.length ? (
        <CardGrid min={340} max={2}>
          {list.map((x) => (
            <One key={x.id} x={x} onYes={(who) => decide(x, who)} onNo={() => decide(x, null)} onFind={() => setFind(x)} />
          ))}
        </CardGrid>
      ) : (
        <EmptyState icon="ph-check-circle-fill" title="沒有人在等" body="有人登入時按「請人幫我接回來」，會出現在這裡，也會放進「今天」。" />
      )}
      {find ? <Find x={find} onPick={(who) => decide(find, who)} onClose={() => setFind(null)} /> : null}
    </AdminScreen>
  );
}
function One({ x, onYes, onNo, onFind }: { x: Claim; onYes: (w: Who) => void; onNo: () => void; onFind: () => void }) {
  const { sp } = useTheme();
  const others = x.guess.filter((g) => g.id !== x.opened?.id);
  return (
    <Card gap={12}>
      <View style={{ gap: 2 }}>
        <Text variant="headline">{x.name || "（沒有名字）"}</Text>
        <Text variant="callout" tone="muted" selectable>
          {[`用 ${x.provider} 登入`, x.email, whenText(x.at)].filter(Boolean).join("・")}
        </Text>
      </View>
      {x.note ? <Text>「{x.note}」</Text> : null}
      {x.opened ? (
        <View style={{ gap: sp(8) }}>
          <Text tone="muted">他等不及，已經先開了新帳號「{x.opened.name}」。把新的併進原本的就好。</Text>
          {others.map((g) => (
            <Button key={g.id} fullWidth icon="git-merge-outline" label={`和原本的${g.name}比對、合併`} href={mergePath(g.id, x.opened!.id)} />
          ))}
          {others.length ? null : <Button fullWidth icon="git-merge-outline" label="找原本的帳號來合併" href={mergePath(x.opened.id)} />}
        </View>
      ) : (
        <View style={{ gap: sp(8) }}>
          {others.map((g) => (
            <View key={g.id} style={{ flexDirection: "row", gap: sp(8) }}>
              <View style={{ flex: 1 }}>
                <Button fullWidth label={`就是${g.name}`} onPress={() => onYes(g)} />
              </View>
              <Button variant="secondary" label="看資料" href={`/admin/people/${g.id}`} />
            </View>
          ))}
          <Button fullWidth variant="secondary" icon="search" label={others.length ? "是別人，找找看" : "找是哪一位"} onPress={onFind} />
        </View>
      )}
      <Button fullWidth variant="ghost" size="small" label="不接，請他當新會員加入" onPress={onNo} />
    </Card>
  );
}
const mergePath = (a: string, b?: string): string => `/admin/merge?a=${encodeURIComponent(a)}${b ? `&b=${encodeURIComponent(b)}` : ""}`;
function Find({ x, onPick, onClose }: { x: Claim; onPick: (p: Who) => void; onClose: () => void }) {
  return (
    <BottomSheet title={`「${x.name}」是哪一位`} tall onClose={onClose}>
      <Picks onPick={onPick} />
    </BottomSheet>
  );
}
function Picks({ onPick }: { onPick: (p: Who) => void }) {
  const close = useSheetDismiss();
  return <FindMember autoFocus label="他原本的帳號" onPick={(p: PersonRow) => close(() => onPick(p))} />;
}
