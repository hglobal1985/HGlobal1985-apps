/** 最近改過什麼：自己改的、別人幫他改的都在這裡（總部才看得到）。 */
import { useApi } from "@kit/data";
import { Button, FormBlock, SkeletonRows, Text } from "@kit/ui";
import type { Change } from "@shared/id-api.ts";
import { ChangeRow } from "../changes/row.tsx";
import { idGet } from "../data.ts";

const SHOW = 5;
export function Recent({ id }: { id: string }) {
  const { data, loading } = useApi<{ list: Change[]; next: string | null }>(idGet("changes/list", { member: id, by: "all", limit: SHOW }));
  if (!loading && !data) return null;
  return (
    <FormBlock title="最近改過什麼">
      {loading ? <SkeletonRows count={2} /> : null}
      {data?.list.map((x, i) => <ChangeRow key={x.batch} x={x} member={id} who={x.people > 1} line={i < data.list.length - 1} />)}
      {data && !data.list.length ? <Text tone="muted">搬到新網站以後還沒有改過。</Text> : null}
      {data?.next ? <Button fullWidth size="small" variant="secondary" label="看全部" href={`/admin/changes?member=${encodeURIComponent(id)}`} /> : null}
    </FormBlock>
  );
}
