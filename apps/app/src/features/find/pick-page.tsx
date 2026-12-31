/** 依類別挑出來的課和教材（分類、品牌、獎銜、哪裡辦的…）。網址可以分享。一整區的「全部」是 head-page.tsx。 */
import { useState } from "react";
import { useMore, withQuery } from "@kit/data";
import { CardRow, CourseTile, LessonLine } from "@kit/content";
import { Button, EmptyState, ErrorView, FillGrid, List, LoadingRow, Screen, Section, shareIcon, shareLink, SkeletonRows, TopBarButton } from "@kit/ui";
import type { LessonRow } from "@shared/content.ts";
import { pickHref, PICK_KINDS, type PickKind, type PickPage as Page } from "@shared/walk/find.ts";
import { AddButton } from "../lists/add.tsx";

/** 哪裡辦的：課程就是要找的東西，排成一格一格，先放這麼多張。 */
const FIRST = 12;

export default function PickPage({ kind, value }: { kind: PickKind; value: string }) {
  const { items, first, fail, loading, more, loadingMore, reload } = useMore<LessonRow>(withQuery("/find/pick", { kind, value }));
  const page = first as Page | undefined;
  const [all, setAll] = useState(false);
  const grid = kind === "place";
  const name = page?.label || (kind === "cat" || kind === "title" ? value : PICK_KINDS[kind]);
  const how = kind === "place" ? "哪裡辦的" : `依${PICK_KINDS[kind]}找`;
  return (
    <Screen title={name} subtitle={how} up="/find" width="wide" onRefresh={reload} right={<TopBarButton icon={shareIcon()} label="分享" onPress={() => shareLink({ title: name, url: page?.path ?? pickHref(kind, value) })} />}>
      {loading ? (
        <SkeletonRows count={8} />
      ) : !page ? (
        <ErrorView fail={fail} onRetry={reload} />
      ) : (
        <>
          {page.courses.length ? (
            <Section title="課程" look="plain">
              {grid ? (
                <>
                  <FillGrid items={all ? page.courses : page.courses.slice(0, FIRST)} keyOf={(x) => x.id} render={(x, width) => <CourseTile plain card={x} width={width} />} />
                  {!all && page.courses.length > FIRST ? <Button variant="secondary" label="看全部" onPress={() => setAll(true)} /> : null}
                </>
              ) : (
                <CardRow>
                  {page.courses.map((x) => (
                    <CourseTile plain key={x.id} card={x} width={232} />
                  ))}
                </CardRow>
              )}
            </Section>
          ) : null}
          <Section title="教材" look="plain" gap={2}>
            <List items={items} keyOf={(r) => r.id} rowHeight={84} more={more} empty={<EmptyState compact title={grid ? "還沒有教材" : "這一類還沒有教材"} />} render={(r) => <LessonLine row={r} action={<AddButton what={{ kind: "lesson", id: r.id }} title={r.title} />} />} />
            {loadingMore ? <LoadingRow /> : null}
          </Section>
        </>
      )}
    </Screen>
  );
}
