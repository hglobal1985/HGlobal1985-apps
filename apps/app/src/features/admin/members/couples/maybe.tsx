/** 看起來像夫妻的：表揚影片裡名字連在一起的兩位。按「是」就綁在一起；按「不是」「單身」以後不再問。 */
import { useState } from "react";
import { View } from "react-native";
import { api, errorText, put, refresh, useApi } from "@kit/data";
import { useTheme } from "@kit/theme";
import { Button, Card, CardGrid, EmptyState, ErrorView, flashText, Fold, ListRow, SkeletonRows, Text, undoBar } from "@kit/ui";
import type { Saved } from "@shared/id-api.ts";
import type { CouplePair, PairPage, PairSide } from "@shared/pairs.ts";
import { freshId } from "../data.ts";
import { Two } from "../two.tsx";

const PATH = "/members/pairs";
export function Maybe() {
  const { sp } = useTheme();
  const { data, fail, loading, reload } = useApi<PairPage>(PATH);
  if (loading) return <SkeletonRows />;
  if (!data) return <ErrorView fail={fail!} onRetry={reload} />;
  const back = async (key: string) => {
    try {
      put(PATH, await api<PairPage>("POST", `${PATH}/back`, { key }));
    } catch (e) {
      flashText(errorText(e), "bad");
    }
  };
  return (
    <View style={{ gap: sp(12) }}>
      <Text tone="muted">「{data.series}」裡名字連在一起、還沒綁定的兩位。系統只列出來，不會自己綁。</Text>
      {data.list.length ? (
        <CardGrid min={320} max={3}>
          {data.list.slice(0, 60).map((p) => (
            <Pair key={p.key} p={p} onBack={back} />
          ))}
        </CardGrid>
      ) : (
        <EmptyState icon="ph-check-circle-fill" title="都看過了" body="有新的表揚影片時，會再找一次。" compact />
      )}
      {data.skipped.length ? (
        <Fold title={`按過「不是」「單身」的（${data.skipped.length}）`}>
          {data.skipped.map((s) => (
            <ListRow key={s.key} dense title={s.names.join("、")} subtitle={s.names.length > 1 ? "不是夫妻" : "單身"} right={<Button size="small" variant="ghost" label="再列出來" onPress={() => void back(s.key)} />} line />
          ))}
        </Fold>
      ) : null}
    </View>
  );
}
const side = (s: PairSide): string => `${s.name}${s.registered ? "" : s.id ? "（人名簿）" : "（名冊沒有）"}`;
function Pair({ p, onBack }: { p: CouplePair; onBack: (key: string) => Promise<void> }) {
  const [busy, setBusy] = useState("");
  const run = async (key: string, fn: () => Promise<void>) => {
    setBusy(key);
    try {
      await fn();
    } catch (e) {
      flashText(errorText(e), "bad");
    }
    setBusy("");
  };
  const half = (s: PairSide): string | { name: string } => s.id ?? { name: s.name };
  const yes = () =>
    run("yes", async () => {
      const r = await api<Saved>("POST", "/id/couples/bind", { a: half(p.a), b: half(p.b) });
      if (r.undo) undoBar(r.undo, freshId);
      else flashText("綁在一起了");
      freshId();
      await refresh(PATH);
    });
  const no = (key: string, names: string[], say: string) =>
    run(key, async () => {
      put(PATH, await api<PairPage>("POST", `${PATH}/skip`, { names }));
      undoBar(say, async () => {
        const now = await api<PairPage>("GET", PATH);
        const hit = now.skipped.find((s) => s.names.length === names.length && names.every((n) => s.names.includes(n)));
        if (hit) await onBack(hit.key);
      });
    });
  return (
    <Card gap={10}>
      <View>
        <Text variant="headline">
          {side(p.a)}、{side(p.b)}
        </Text>
        <Text variant="callout" tone="muted" lines={2}>
          一起出現 {p.n} 次・{p.course.title}
          {p.course.lesson ? `・${p.course.lesson}` : ""}
        </Text>
      </View>
      <Two>
        <Button fullWidth variant="secondary" label="不是" loading={busy === "no"} disabled={!!busy} onPress={() => void no("no", [p.a.name, p.b.name], "記住了，他們不是夫妻")} />
        <Button fullWidth label="是夫妻" loading={busy === "yes"} disabled={!!busy} onPress={() => void yes()} />
      </Two>
      <Two>
        {[p.a, p.b].map((s) => (
          <Button key={s.name} fullWidth size="small" variant="ghost" label={`${s.name}是單身`} loading={busy === s.name} disabled={!!busy} onPress={() => void no(s.name, [s.name], `記住了，${s.name}是單身`)} />
        ))}
      </Two>
    </Card>
  );
}
