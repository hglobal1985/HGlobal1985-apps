/** 重播、附件：這個中心主辦的課，照課程（或課程裡的一塊）分組，新的在前。 */
import { View } from "react-native";
import { useMore, withQuery } from "@kit/data";
import { LessonLine } from "@kit/content";
import { useTheme } from "@kit/theme";
import { EmptyState, ErrorView, ListRow, Loading, LoadingRow, Press, Section, Text } from "@kit/ui";
import type { LessonRow } from "@shared/content.ts";
import { norm, sizeText } from "@shared/text.ts";
import { dayText } from "@shared/time.ts";

type Group = { key: string; title: string; href: string; rows: LessonRow[] };
/** 只有一支、名稱和課程一樣：標題只要寫一次，不另外放一條課名（杜杜龍 2026-12-27）；那一列按了就進整門課。 */
const same = (g: Group): boolean => g.rows.length === 1 && norm(g.rows[0]!.title) === norm(g.title);
/** 相連的同一門課放一起；一塊裡有兩個以上才自己成一組，只有一個的併回課程。 */
function groupsOf(items: readonly LessonRow[]): Group[] {
  const many = new Map<string, number>();
  for (const x of items) if (x.block) many.set(x.block.id, (many.get(x.block.id) ?? 0) + 1);
  const out = new Map<string, Group>();
  for (const x of items) {
    const block = x.block && x.block.title && many.get(x.block.id)! > 1 ? x.block : null;
    const key = block?.id ?? x.course.id;
    const g = out.get(key) ?? { key, title: block ? (block.title.includes(x.course.title) ? block.title : `${x.course.title}・${block.title}`) : x.course.title, href: x.course.path, rows: [] };
    g.rows.push(x);
    out.set(key, g);
  }
  return [...out.values()];
}
/** 一個教材底下的檔案、連結；按了到那個教材，在那裡打開或下載。 */
function Files({ row }: { row: LessonRow }) {
  const href = row.no ? `${row.course.path}?${row.no}` : row.course.path;
  return row.files.map((f) => (
    <ListRow
      key={f.id}
      icon={f.kind === "link" ? "link" : /pdf/i.test(f.type) ? "ph-file-pdf" : "document-text-outline"}
      title={f.name || row.title}
      subtitle={[f.name && f.name !== row.title ? row.title : "", f.size ? sizeText(f.size) : "", row.on ? dayText(row.on) : ""].filter(Boolean).join("・")}
      titleLines={2}
      href={href}
    />
  ));
}
export function CenterLessonsTab({ id, kind }: { id: string; kind: "replay" | "files" }) {
  const { sp } = useTheme();
  const { items, more, loadingMore, loading, fail, reload } = useMore<LessonRow>(withQuery(`/centers/${id}/lessons`, { kind: kind === "files" ? "files" : undefined }));
  if (loading) return <Loading />;
  if (fail) return <ErrorView compact fail={fail} onRetry={reload} />;
  if (!items.length) return <EmptyState icon={kind === "files" ? "document-text-outline" : "videocam-outline"} title={kind === "files" ? "還沒有附件" : "還沒有重播影片"} body="這個中心主辦的課有新內容時會出現在這裡。" />;
  return (
    <>
      {groupsOf(items).map((g) =>
        kind === "replay" && same(g) ? (
          <LessonLine key={g.key} row={g.rows[0]!} where={false} href={g.href} />
        ) : (
          <Section key={g.key} title={g.title} count={g.rows.length} href={g.href} look="plain" gap={8}>
            <View style={{ gap: sp(8) }}>
              {g.rows.map((x) => (kind === "files" ? <Files key={x.id} row={x} /> : <LessonLine key={x.id} row={x} where={false} />))}
            </View>
          </Section>
        ),
      )}
      {loadingMore ? <LoadingRow /> : null}
      {more && !loadingMore ? (
        <Press onPress={more} style={{ alignSelf: "center", minHeight: 48, justifyContent: "center", paddingHorizontal: sp(16) }}>
          <Text bold tone="accent">
            看更多
          </Text>
        </Press>
      ) : null}
    </>
  );
}
