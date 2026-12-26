/** 審過的：誰、在什麼時候、按了什麼。 */
import { useMore } from "@kit/data";
import { EmptyState, ErrorView, List, Pill, SkeletonRows } from "@kit/ui";
import type { Decided } from "@shared/id-api.ts";
import { whenText } from "@shared/time.ts";
import { idMore } from "../data.ts";
import { MemberLine } from "../member-line.tsx";

export function History({ member }: { member?: string }) {
  const { items, more, loading, fail, reload } = useMore<Decided>(idMore("review/history", member ? { member } : {}));
  if (loading) return <SkeletonRows />;
  if (fail && !items.length) return <ErrorView fail={fail} onRetry={reload} />;
  return (
    <List
      items={items}
      keyOf={(r) => r.id}
      rowHeight={84}
      more={more}
      empty={<EmptyState compact icon="time-outline" title="還沒有審過的" />}
      render={(r) => (
        <MemberLine
          m={{ ...r.member, avatar: null }}
          sub={r.to}
          note={[`${r.by ?? "系統"}・${whenText(r.at)}`, r.why ? `原因：${r.why}` : ""].filter(Boolean).join("\n")}
          right={<Pill tone={r.ok ? "success" : "danger"} label={r.ok ? "通過" : "退回"} />}
        />
      )}
    />
  );
}
