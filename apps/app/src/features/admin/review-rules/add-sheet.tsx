/** 加一位審核的人：先選中心（或上手），再選誰來審。選到人就生效。 */
import { useState } from "react";
import { useApi } from "@kit/data";
import { Avatar, BottomSheet, Field, ListRow, SheetRow, SkeletonRows, Text, useSheetDismiss } from "@kit/ui";
import { norm } from "@shared/text.ts";
import type { CenterCard } from "@shared/walk/center.ts";
import type { ReviewRule, ReviewRuleKind } from "@shared/walk/order.ts";
import { PersonPick } from "../parts/person-pick.tsx";
import { putRule, RULES } from "./index.tsx";

type Target = ReviewRule["target"];
const PEOPLE = `${RULES}/people`;
export default function AddSheet({ kind, target, had, onClose }: { kind: ReviewRuleKind; target: Target | null; had: readonly ReviewRule[]; onClose: () => void }) {
  const [at, setAt] = useState(target);
  return (
    <BottomSheet title={at ? `誰審核「${at.name}」` : kind === "center" ? "哪一個中心" : "哪一位上手的團隊"} subtitle={at ? "選到人就生效，會通知他" : "先選這個，再選誰來審"} tall onClose={onClose}>
      {!at ? kind === "center" ? <Centers onPick={setAt} /> : <PersonPick autoFocus path={PEOPLE} label="找這位上手" onPick={(p) => setAt({ id: p.id, name: p.name, avatar: p.avatar })} /> : <Who kind={kind} at={at} had={had} onBack={target ? undefined : () => setAt(null)} />}
    </BottomSheet>
  );
}
function Who({ kind, at, had, onBack }: { kind: ReviewRuleKind; at: Target; had: readonly ReviewRule[]; onBack?: () => void }) {
  const close = useSheetDismiss();
  const now = had.find((x) => x.kind === kind && x.target.id === at.id)?.people ?? [];
  return (
    <>
      <ListRow
        title={at.name}
        subtitle={now.length ? `現在是${now.map((p) => p.name).join("、")}` : "還沒有指定審核的人"}
        {...(kind === "center" ? { icon: "business-outline" as const } : { leading: <Avatar name={at.name} src={at.avatar} /> })}
        onPress={onBack}
        right={onBack ? <Text variant="callout" bold tone="accent">換一個</Text> : undefined}
      />
      <PersonPick autoFocus path={PEOPLE} label="找審核的人" onPick={(p) => close(() => void putRule(kind, at.id, p.id, true))} />
    </>
  );
}
function Centers({ onPick }: { onPick: (t: Target) => void }) {
  const { data } = useApi<{ centers: CenterCard[] }>("/centers");
  const [q, setQ] = useState("");
  if (!data) return <SkeletonRows />;
  const list = data.centers.filter((x) => norm(x.name).includes(norm(q)));
  return (
    <>
      <Field kind="search" label="找中心" value={q} onChange={setQ} placeholder="中心名稱" />
      {list.map((x) => (
        <SheetRow key={x.id} icon="business-outline" title={x.name} onPress={() => onPick({ id: x.id, name: x.name, avatar: null })} />
      ))}
      {list.length ? null : <Text tone="muted">{`找不到「${q}」，換一個字試試。`}</Text>}
    </>
  );
}
