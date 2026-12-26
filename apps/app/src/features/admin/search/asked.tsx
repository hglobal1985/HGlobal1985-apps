/** 大家在找什麼：最常找的，和找不到完全符合的。找不到的按一下，就能替它加關聯詞。不記是誰找的。 */
import { useState } from "react";
import { errorText, useApi, withQuery } from "@kit/data";
import { Button, Chips, CountPill, EmptyState, ErrorLine, FormBlock, ListRow, SegmentTabs, SkeletonRows, Text } from "@kit/ui";
import { EditGroup } from "./groups.tsx";

type Log = { top: { q: string; n: number; found: number }[]; missing: { q: string; n: number }[] };
const FEW = 8;
export function Asked() {
  const [tab, setTab] = useState<"missing" | "top">("missing");
  const [days, setDays] = useState("30");
  const [all, setAll] = useState(false);
  const [word, setWord] = useState<string | null>(null);
  const { data, fail, loading, reload } = useApi<Log>(withQuery("/admin/search-log", { days }), { keep: true });
  const list = data?.[tab] ?? [];
  return (
    <FormBlock title="大家在找什麼" hint="停下來看結果的才算，不記是誰找的。">
      <SegmentTabs value={tab} onChange={setTab} options={[{ key: "missing", label: "找不到的" }, { key: "top", label: "最常找的" }]} />
      <Chips value={days} onChange={setDays} options={[{ key: "7", label: "7 天" }, { key: "30", label: "30 天" }, { key: "90", label: "90 天" }]} />
      {loading ? (
        <SkeletonRows count={4} />
      ) : !data ? (
        <ErrorLine message={errorText(fail)} onRetry={() => void reload()} />
      ) : list.length ? (
        <>
          {tab === "missing" ? (
            <Text variant="caption" tone="muted">
              按一下，就能把它和別的詞放成一組關聯詞，下次就找得到。
            </Text>
          ) : null}
          {list.slice(0, all ? undefined : FEW).map((x) => (
            <ListRow key={x.q} line title={x.q} right={<CountPill count={`${x.n} 次`} />} onPress={tab === "missing" ? () => setWord(x.q) : undefined} href={tab === "top" ? `/find?q=${encodeURIComponent(x.q)}` : undefined} />
          ))}
          {list.length > FEW ? <Button fullWidth variant="secondary" label={all ? "收起來" : `看全部 ${list.length} 個`} onPress={() => setAll(!all)} /> : null}
        </>
      ) : (
        <EmptyState compact icon="search" title={tab === "missing" ? "都找得到" : "還沒有人找過"} />
      )}
      {word === null ? null : <EditGroup at={-1} words={[word]} onClose={() => setWord(null)} />}
    </FormBlock>
  );
}
