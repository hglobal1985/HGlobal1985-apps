/** 我負責的會員（/me/assist）：杜杜龍請我幫忙的那幾位。點一位就看得到資料、幫他改；改了馬上生效，他會收到通知。 */
import { useEffect, useState } from "react";
import { useApi, useMore } from "@kit/data";
import { useStay } from "@kit/layers";
import { useViewer } from "@kit/session";
import { EmptyState, ErrorView, Field, List, MemberOnly, Screen, Select, SkeletonRows, Text } from "@kit/ui";
import type { MyScope, PersonRow } from "@shared/id-api.ts";
import { PickRow, usePick } from "../bulk/pick.tsx";
import { idMore } from "../data.ts";
import { useSlow } from "../find.tsx";
import { MemberLine } from "../member-line.tsx";
import { lineOf, type SortKey, sorted, SORTS } from "../people/filters.ts";

export default function AssistList() {
  return useViewer() ? (
    <Mine />
  ) : (
    <Screen title="我負責的會員" up="/me/settings">
      <MemberOnly title="我負責的會員" body="登入以後，看得到請你幫忙的會員。" icon="people-outline">
        {null}
      </MemberOnly>
    </Screen>
  );
}
function Mine() {
  const scope = useApi<MyScope>("/id/assist/me", { fresh: 300 });
  const [text, setText] = useStay("text", "");
  const [sort, setSort] = useStay<SortKey>("sort", "name");
  const [open] = useState(() => SORTS.filter((s) => s.key !== "roles" && s.key !== "seen"));
  const q = useSlow(text);
  const where = q ? { text: q } : {};
  const { items, first, more, loading, fail, reload } = useMore<PersonRow, { items: PersonRow[]; next: string | null; total: number | null }>(scope.data ? idMore("assist/list", where) : null);
  useEffect(() => more?.(), [more]);
  const pick = usePick({ where, from: "assist", items, total: first?.total ?? null, can: !!scope.data });
  if (scope.fail && !scope.data)
    return <Screen title="我負責的會員" up="/me/settings">{scope.fail.status === 403 ? <EmptyState icon="people-outline" title="現在沒有請你幫忙的會員" body="需要的話，請跟杜杜龍說一聲。" /> : <ErrorView fail={scope.fail} onRetry={scope.reload} />}</Screen>;
  const what = scope.data?.all ? "全部會員" : (scope.data?.scopes ?? []).map((s) => s.label).join("、");
  return (
    <Screen title="我負責的會員" up="/me/settings" top={pick.top} footer={pick.footer}>
      {what ? (
        <Text tone="muted">
          你負責：{what}
          {first?.total ? `，共 ${first.total} 位` : ""}
        </Text>
      ) : null}
      <Field kind="search" value={text} onChange={setText} placeholder="名字、會員編號、信箱" clearable />
      <Select label="" value={sort} options={open} onChange={setSort} />
      {pick.start}
      {loading || !scope.data ? (
        <SkeletonRows count={6} />
      ) : fail && !items.length ? (
        <ErrorView fail={fail} onRetry={reload} />
      ) : (
        <List
          items={sorted(items, sort)} keyOf={(p) => p.id} rowHeight={72}
          empty={<EmptyState icon="people-outline" title={q ? `找不到「${q}」` : "這個範圍現在沒有會員"} compact />}
          render={(p) => (
            <PickRow pick={pick} id={p.id} name={p.name}>
              {(still) => <MemberLine m={p} still={still} line={!still} sub={lineOf(p)} href={`/me/assist/${p.id}`} />}
            </PickRow>
          )}
        />
      )}
      {pick.sheet}
    </Screen>
  );
}
