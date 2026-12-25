/** 依類別挑出來的課和教材。網址可以分享。 */
import { useMore, withQuery } from "@kit/data";
import { CardRow, CourseTile, LessonLine } from "@kit/content";
import { EmptyState, ErrorView, List, LoadingRow, Screen, Section, shareIcon, shareLink, SkeletonRows, TopBarButton } from "@kit/ui";
import type { LessonRow } from "@shared/content.ts";
import { PICK_KINDS, type PickKind, type PickPage as Page } from "@shared/walk/find.ts";
import { AddButton } from "../lists/add.tsx";
import { pickHref } from "./pick-sheet.tsx";

export default function PickPage({ kind, value }: { kind: PickKind; value: string }) {
  const { items, first, fail, loading, more, loadingMore, reload } = useMore<LessonRow>(withQuery("/find/pick", { kind, value }));
  const page = first as Page | undefined;
  const name = page?.label || (kind === "cat" || kind === "title" ? value : PICK_KINDS[kind]);
  return (
    <Screen title={name} subtitle={`依${PICK_KINDS[kind]}找`} up="/find" width="wide" onRefresh={reload} right={<TopBarButton icon={shareIcon()} label="分享" onPress={() => shareLink({ title: name, url: pickHref(kind, value) })} />}>
      {loading ? (
        <SkeletonRows count={8} />
      ) : !page ? (
        <ErrorView fail={fail} onRetry={reload} />
      ) : (
        <>
          {page.courses.length ? (
            <Section title="課程" count={page.courses.length} look="plain">
              <CardRow>
                {page.courses.map((x) => (
                  <CourseTile key={x.id} card={x} width={232} />
                ))}
              </CardRow>
            </Section>
          ) : null}
          <Section title="教材" count={page.total} look="plain" gap={2}>
            <List items={items} keyOf={(r) => r.id} rowHeight={84} more={more} empty={<EmptyState compact title="這一類還沒有教材" />} render={(r) => <LessonLine row={r} action={<AddButton what={{ kind: "lesson", id: r.id }} title={r.title} />} />} />
            {loadingMore ? <LoadingRow /> : null}
          </Section>
        </>
      )}
    </Screen>
  );
}
