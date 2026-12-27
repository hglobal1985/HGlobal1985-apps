/** 會員編號一樣的兩位：問「是夫妻／不是夫妻」。他們是兩個獨立的會員，這裡只有綁定，沒有合併（杜杜龍 2026-12-27）。 */
import { useState } from "react";
import { View } from "react-native";
import { useApi } from "@kit/data";
import { go } from "@kit/layers";
import { useTheme } from "@kit/theme";
import { Button, Card, CardGrid, EmptyState, ErrorView, SkeletonRows, Text } from "@kit/ui";
import { type Dup, type DupSide, isMates } from "@shared/id-api.ts";
import { dayText, twDay } from "@shared/time.ts";
import { AdminScreen } from "../../screen.tsx";
import { act, idGet } from "../data.ts";
import { MemberLine } from "../member-line.tsx";
import { Two } from "../two.tsx";

export const useDups = () => useApi<{ list: Dup[] }>(idGet("dups/list", {}));
const HOME = "/admin/couples?tab=pairs";

/** 從通知的「看詳細」進來：只看這一對。 */
export function MatePage({ a, b }: { a: string; b: string }) {
  const { data, fail, loading, reload } = useDups();
  const d = data?.list.find((x) => isMates(x) && [x.a.id, x.b.id].includes(a) && [x.a.id, x.b.id].includes(b));
  return (
    <AdminScreen code="couples" title="這兩位是夫妻嗎？" up={HOME} onRefresh={reload}>
      {loading ? <SkeletonRows count={4} /> : !data ? <ErrorView fail={fail!} onRetry={reload} /> : d ? <MatePair d={d} full onDone={() => go(HOME, "replace")} /> : <EmptyState icon="ph-check-circle-fill" title="這一對已經處理好了" action={<Button label="看夫妻名單" href="/admin/couples" />} />}
    </AdminScreen>
  );
}
/** 「夫妻 › 可能是夫妻」最上面那一段：沒有就不佔位子。 */
export function Mates() {
  const { sp } = useTheme();
  const list = useDups().data?.list.filter(isMates) ?? [];
  if (!list.length) return null;
  return (
    <View style={{ gap: sp(10) }}>
      <Text variant="headline">會員編號一樣的（{list.length}）</Text>
      <CardGrid min={340} max={2}>
        {list.map((d) => (
          <MatePair key={`${d.a.id} ${d.b.id}`} d={d} />
        ))}
      </CardGrid>
    </View>
  );
}
const say = (s: DupSide): string => [s.registered ? "" : "人名簿", s.center, s.rank].filter(Boolean).join("・") || "沒有其他資料";
function MatePair({ d, full, onDone }: { d: Dup; /** 寫清楚按了會怎樣、哪一天加入。 */ full?: boolean; onDone?: () => void }) {
  const [busy, setBusy] = useState("");
  const run = async (key: string, path: string, done: string) => {
    setBusy(key);
    if (await act(path, { a: d.a.id, b: d.b.id }, done)) onDone?.();
    setBusy("");
  };
  const number = d.a.numbers.find((n) => d.b.numbers.includes(n));
  const since = (s: DupSide) => (full && s.registered ? `${dayText(twDay(Date.parse(s.joined)))}加入` : undefined);
  return (
    <Card gap={10}>
      <Text variant="callout" bold tone="accent">
        {number ? `${d.why}：${number}` : d.why}
      </Text>
      <View>
        <MemberLine m={d.a} sub={say(d.a)} note={since(d.a)} />
        <MemberLine m={d.b} sub={say(d.b)} note={since(d.b)} line={false} />
      </View>
      {d.codes ? (
        <Text variant="callout">
          {`綁定後對外的會員編號\n${d.a.name}　${d.codes.a}\n${d.b.name}　${d.codes.b}`}
        </Text>
      ) : null}
      {full ? <Text variant="callout" tone="muted">按「是夫妻」：兩個帳號照樣各自獨立，只是綁成夫妻，可以隨時解除。按「不是夫妻」：以後不再問。</Text> : null}
      <Two>
        <Button fullWidth variant="secondary" label="不是夫妻" loading={busy === "no"} disabled={!!busy} onPress={() => void run("no", "dups/different", "記住了，不再列出來")} />
        <Button fullWidth label="是夫妻" loading={busy === "yes"} disabled={!!busy} onPress={() => void run("yes", "couples/bind", "綁在一起了")} />
      </Two>
    </Card>
  );
}
