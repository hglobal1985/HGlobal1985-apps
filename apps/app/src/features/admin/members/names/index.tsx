/** 認名字：會員在上手欄打的名字是哪一位。系統一個都不自動連，只寫建議；按了，用這個寫法的人一起接上。 */
import { useState } from "react";
import { View } from "react-native";
import { useApi } from "@kit/data";
import { useTheme } from "@kit/theme";
import { BottomSheet, Button, Card, CardGrid, EmptyState, ErrorView, Pill, SkeletonRows, Text, useSheetDismiss } from "@kit/ui";
import type { NameAsk, NamePerson, Saved } from "@shared/id-api.ts";
import { AdminScreen } from "../../screen.tsx";
import { act, idGet } from "../data.ts";
import { FindMember } from "../find.tsx";
import { Two } from "../two.tsx";
import { suggested, usedBy } from "./say.ts";

/** 一次先畫這麼多張，往下按再多（幾百張一起畫，手機會卡）。 */
const STEP = 30;
export default function Names() {
  const { sp } = useTheme();
  const { data, fail, loading, reload } = useApi<{ list: NameAsk[]; total: number }>(idGet("names/list", {}));
  const [gone, setGone] = useState<string[]>([]);
  const [show, setShow] = useState(STEP);
  const [find, setFind] = useState<NameAsk | null>(null);
  const [busy, setBusy] = useState(false);
  const list = (data?.list ?? []).filter((x) => !gone.includes(x.norm));
  const ready = suggested(list);
  const decide = async (what: { norm: string; to: string | null }[], say: string) => {
    const keys = what.map((x) => x.norm);
    // 先從畫面拿掉，一張接一張按不用等
    setGone((o) => [...o, ...keys]);
    const r = await act<Saved>("names/decide", { list: what }, say);
    if (!r) setGone((o) => o.filter((k) => !keys.includes(k)));
    else await reload();
    setGone((o) => o.filter((k) => !keys.includes(k)));
  };
  const all = async () => {
    setBusy(true);
    await decide(ready, "都照建議接好了");
    setBusy(false);
  };
  return (
    <AdminScreen
      code="names" count={data ? data.total - gone.length || undefined : undefined} onRefresh={reload}
      footer={ready.length > 1 ? <Button fullWidth icon="ph-check-circle-fill" label={`${ready.length} 個都照建議`} loading={busy} onPress={() => void all()} /> : undefined}
    >
      {loading ? (
        <SkeletonRows />
      ) : !data ? (
        <ErrorView fail={fail!} onRetry={reload} />
      ) : list.length ? (
        <View style={{ gap: sp(12) }}>
          <Text tone="muted">會員在「上手」打的名字，還不知道是哪一位。沒按之前先照原來的字顯示。</Text>
          <CardGrid min={340} max={3}>
            {list.slice(0, show).map((x) => (
              <Ask key={x.norm} x={x} onPick={(to, say) => void decide([{ norm: x.norm, to }], say)} onFind={() => setFind(x)} />
            ))}
          </CardGrid>
          {list.length > show ? <Button fullWidth variant="secondary" label={`再看 ${Math.min(STEP, list.length - show)} 個`} onPress={() => setShow(show + STEP)} /> : null}
        </View>
      ) : (
        <EmptyState icon="ph-check-circle-fill" title="名字都認好了" body="有人在上手欄打了名冊上認不出來的名字，會出現在這裡。" />
      )}
      {find ? (
        <BottomSheet title={`「${find.text}」是哪一位`} tall onClose={() => setFind(null)}>
          <Finder onPick={(p) => void decide([{ norm: find.norm, to: p.id }], `「${find.text}」是${p.name}`)} />
        </BottomSheet>
      ) : null}
    </AdminScreen>
  );
}
function Finder({ onPick }: { onPick: (p: { id: string; name: string }) => void }) {
  const close = useSheetDismiss();
  return <FindMember all autoFocus label="名冊上的哪一位" onPick={(p) => close(() => onPick(p))} />;
}
const nameLine = (p: NamePerson): string => [p.registered ? "" : "人名簿", p.sub].filter(Boolean).join("・");
function Ask({ x, onPick, onFind }: { x: NameAsk; onPick: (to: string | null, say: string) => void; onFind: () => void }) {
  const { sp } = useTheme();
  const people = [...(x.suggest ? [x.suggest] : []), ...x.options].slice(0, 5);
  return (
    <Card gap={10}>
      <View style={{ gap: 2 }}>
        <Text variant="headline">{x.text}</Text>
        <Text variant="callout" tone="muted">
          {usedBy(x)}
        </Text>
      </View>
      {people.map((p) => (
        <Button key={p.id} fullWidth variant={p === x.suggest ? "primary" : "secondary"} label={p.name} sub={nameLine(p) || undefined} onPress={() => onPick(p.id, `「${x.text}」是${p.name}`)} />
      ))}
      {x.suggest && x.reason ? <Pill tone="success" icon="ph-lightbulb-fill" label={`建議：${x.reason}`} /> : null}
      <Two>
        <Button fullWidth size="small" variant="secondary" icon="search" label="找別人" onPress={onFind} />
        <Button fullWidth size="small" variant="secondary" icon="add" label="加進人名簿" onPress={() => onPick("new", "加進人名簿了")} />
      </Two>
      <Button size="small" variant="ghost" label="都不是，照原來的字" onPress={() => onPick(null, "照原來的字，不再問")} />
    </Card>
  );
}
