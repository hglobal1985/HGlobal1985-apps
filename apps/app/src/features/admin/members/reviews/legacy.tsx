/** 搬家前就在、從來沒有人按過的：沒按之前照舊可以用；按了「資料是對的」才算審過。 */
import { useState } from "react";
import { View } from "react-native";
import { useMore } from "@kit/data";
import { useTheme } from "@kit/theme";
import { Button, EmptyState, ErrorView, List, SkeletonRows, Text } from "@kit/ui";
import type { Review } from "@shared/id-api.ts";
import { act, idMore } from "../data.ts";
import { MemberLine, numberSay } from "../member-line.tsx";
import { type Piece, Two } from "../two.tsx";

type Member = Review["member"];
/** 會員中心一次最多收幾位。 */
const ONCE = 100;
export function useLegacy(show: boolean): Piece {
  const { sp } = useTheme();
  const { items, first, more, loading, fail, reload } = useMore<Member, { items: Member[]; next: string | null; total: number }>(show ? idMore("review/legacy") : null);
  const [picked, setPicked] = useState<ReadonlySet<string>>(new Set());
  const [busy, setBusy] = useState("");
  if (loading) return { body: <SkeletonRows /> };
  if (fail && !items.length) return { body: <ErrorView fail={fail} onRetry={reload} /> };
  const on = items.filter((m) => picked.has(m.id)).slice(0, ONCE);
  const run = async (ok: boolean) => {
    setBusy(ok ? "ok" : "no");
    if (await act("review/legacy/decide", { members: on.map((m) => m.id), ok })) setPicked(new Set());
    setBusy("");
  };
  const flip = (id: string) => setPicked((s) => new Set(s.has(id) ? [...s].filter((x) => x !== id) : [...s, id]));
  const body = (
    <View style={{ gap: sp(12) }}>
      <Text tone="muted">
        這 {first?.total ?? 0} 位搬家前就在，會員中心裡沒有人按過他們的中心和獎銜。沒按之前照舊可以用；看過沒問題就按「資料是對的」。
      </Text>
      {items.length > 1 ? (
        <Button size="small" variant="ghost" label={on.length ? "都不勾" : `勾選這 ${Math.min(items.length, ONCE)} 位`} onPress={() => setPicked(on.length ? new Set() : new Set(items.slice(0, ONCE).map((m) => m.id)))} />
      ) : null}
      <List
        items={items}
        keyOf={(m) => m.id}
        rowHeight={72}
        more={more}
        empty={<EmptyState icon="ph-check-circle-fill" title="都看過了" />}
        render={(m) => <MemberLine m={m} sub={[m.center, m.rank].filter(Boolean).join("・") || "沒有填中心和獎銜"} note={numberSay(m.numbers)} on={picked.has(m.id)} onPick={() => flip(m.id)} />}
      />
    </View>
  );
  const footer = on.length ? (
    <Two>
      <Button fullWidth variant="secondary" label="不對，要重新審" loading={busy === "no"} disabled={!!busy} onPress={() => void run(false)} />
      <Button fullWidth label={`${on.length} 位資料是對的`} loading={busy === "ok"} disabled={!!busy} onPress={() => void run(true)} />
    </Two>
  ) : undefined;
  return { body, footer };
}
