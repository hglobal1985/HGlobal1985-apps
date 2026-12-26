/** 誰審核報名：這個中心的人由誰審、這位上手的整個團隊由誰審；一組可以好幾位。按了就生效。 */
import { useState } from "react";
import { api, errorText, refresh, useApi } from "@kit/data";
import { useStay } from "@kit/layers";
import { useLayout } from "@kit/theme";
import { Avatar, Button, Card, CardGrid, EmptyState, ErrorView, flashText, IconButton, lazyPart, ListRow, PersonRow, SegmentTabs, SkeletonRows, Text, undoBar, type UndoInfo } from "@kit/ui";
import { type ReviewRule, type ReviewRuleKind, RULE_LABEL } from "@shared/walk/order.ts";
import { personOf } from "@/features/orders/say.ts";
import { AdminScreen } from "../screen.tsx";

const AddSheet = lazyPart(() => import("./add-sheet"));
export const RULES = "/admin/review-rules";
export async function putRule(kind: ReviewRuleKind, target: string, member: string, on: boolean): Promise<void> {
  const fresh = () => refresh(RULES);
  try {
    const { undo } = await api<{ undo: UndoInfo }>("PUT", RULES, { kind, target, member, on });
    await fresh();
    undoBar(undo, fresh);
  } catch (e) {
    flashText(errorText(e), "bad");
  }
}
export default function ReviewRulesPage() {
  const { large } = useLayout();
  const { data, fail, reload } = useApi<{ items: ReviewRule[] }>(RULES, { fresh: 0 });
  const [kind, setKind] = useStay<ReviewRuleKind>("kind", "center");
  const [add, setAdd] = useState<ReviewRule["target"] | "new" | null>(null);
  const list = data?.items.filter((x) => x.kind === kind) ?? [];
  const n = (k: ReviewRuleKind) => data?.items.filter((x) => x.kind === k).length || undefined;
  return (
    <AdminScreen code="review-rules" onRefresh={reload}>
      <SegmentTabs options={[{ key: "center", label: "照中心", count: n("center") }, { key: "team", label: "照上手的團隊", count: n("team") }]} perRow={2} value={kind} onChange={setKind} />
      <Text tone="muted">
        {kind === "center" ? "報名的人是這個中心的，就由下面這些人審核，也會通知他們。" : "報名的人在這位的團隊裡（往上找得到他），就由下面這些人審核，也會通知他們。"}
        秘書、負責那門課的會長和音控，本來就可以審，不用在這裡加。
      </Text>
      {data ? <Button fullWidth={!large} icon="add" label={kind === "center" ? "加一個中心" : "加一位上手"} onPress={() => setAdd("new")} /> : null}
      {!data ? (
        fail ? <ErrorView fail={fail} onRetry={reload} /> : <SkeletonRows />
      ) : !list.length ? (
        <EmptyState icon="ph-user-check" title={kind === "center" ? "還沒有指定哪個中心" : "還沒有指定哪位上手的團隊"} body="沒有指定的時候，由秘書和負責那門課的人審核。" />
      ) : (
        <CardGrid min={330}>
          {list.map((x) => (
            <Card key={x.target.id} gap={4}>
              <ListRow
                title={x.target.name}
                subtitle={RULE_LABEL[x.kind]}
                {...(x.kind === "center" ? { icon: "business-outline" as const } : { leading: <Avatar name={x.target.name} src={x.target.avatar} /> })}
              />
              {x.people.map((p) => (
                <PersonRow key={p.id} person={personOf(p)} right={<IconButton icon="close" label={`不要讓${p.name}審核${x.target.name}`} onPress={() => void putRule(x.kind, x.target.id, p.id, false)} />} />
              ))}
              <Button variant="secondary" size="small" icon="person-add-outline" label="再加一位審核的人" onPress={() => setAdd(x.target)} />
            </Card>
          ))}
        </CardGrid>
      )}
      {add ? <AddSheet kind={kind} target={add === "new" ? null : add} had={data?.items ?? []} onClose={() => setAdd(null)} /> : null}
    </AdminScreen>
  );
}
