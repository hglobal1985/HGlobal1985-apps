/** 重播、附件：這個中心主辦的課，照課程（或課程裡的一塊）分組，新的在前；每一組預設收起，點了展開（杜杜龍 2026-12-28）。 */
import { View } from "react-native";
import { useMore, withQuery } from "@kit/data";
import { useStay } from "@kit/layers";
import { LessonLine } from "@kit/content";
import { useTheme } from "@kit/theme";
import { EmptyState, ErrorView, Fold, ListRow, Loading, LoadingRow, Press, Text } from "@kit/ui";
import type { LessonRow } from "@shared/content.ts";
import { sizeText } from "@shared/text.ts";
import { dayText } from "@shared/time.ts";
import type { CenterFile } from "@shared/walk/center.ts";
import { OwnFiles } from "./own-files.tsx";

/** 這一筆在哪個區塊（沒有區塊的照課程）：重播和附件用它對起來。 */
const spotOf = (x: LessonRow): string => x.block?.id ?? x.course.id;
type Group = { key: string; title: string; href: string; rows: LessonRow[] };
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
/** 自己的附件那一組。 */
const OWN = "own";
export function CenterLessonsTab({ id, kind, own = [] }: { id: string; kind: "replay" | "files"; /** 中心自己的附件（附件分頁才給）。 */ own?: readonly CenterFile[] }) {
  const { sp } = useTheme();
  const { items, more, loadingMore, loading, fail, reload } = useMore<LessonRow>(withQuery(`/centers/${id}/lessons`, { kind: kind === "files" ? "files" : undefined }));
  // 打開過哪幾組：重播和附件共用同一份，在重播打開的那一組，換到附件也是開著的（杜杜龍 2026-12-30）；返回以後照舊。
  const [open, setOpen] = useStay<string[]>("fold", []);
  // 同一個區塊在重播自己一組、在附件可能併回整門課：照裡面有哪些區塊對，不照組名對。
  const fold = (...keys: string[]) => ({ open: keys.some((k) => open.includes(k)), onOpen: (on: boolean) => setOpen((was) => [...was.filter((k) => !keys.includes(k)), ...(on ? keys : [])]) });
  const mine = own.length ? (
    <Fold title="中心的附件" count={own.length} {...fold(OWN)}>
      <OwnFiles list={own} url={`/centers/${id}`} />
    </Fold>
  ) : null;
  if (loading) return <Loading />;
  if (fail) return <ErrorView compact fail={fail} onRetry={reload} />;
  if (!items.length) return mine ?? <EmptyState icon={kind === "files" ? "document-text-outline" : "videocam-outline"} title={kind === "files" ? "還沒有附件" : "還沒有重播影片"} body="這個中心主辦的課有新內容時會出現在這裡。" />;
  return (
    <View>
      {mine}
      {groupsOf(items).map((g) => (
        <Fold key={g.key} title={g.title} sub={g.rows[0]!.on ? dayText(g.rows[0]!.on) : undefined} count={g.rows.length} {...fold(...new Set(g.rows.map(spotOf)))}>
          <View style={{ gap: sp(8) }}>
            {g.rows.map((x) => (kind === "files" ? <Files key={x.id} row={x} /> : <LessonLine key={x.id} row={x} where={false} />))}
          </View>
          <Press href={g.href} style={{ alignSelf: "flex-end", minHeight: 44, justifyContent: "center" }}>
            <Text variant="callout" bold tone="accent">
              看整門課 ›
            </Text>
          </Press>
        </Fold>
      ))}
      {loadingMore ? <LoadingRow /> : null}
      {more && !loadingMore ? (
        <Press onPress={more} style={{ alignSelf: "center", minHeight: 48, justifyContent: "center", paddingHorizontal: sp(16) }}>
          <Text bold tone="accent">
            看更多
          </Text>
        </Press>
      ) : null}
    </View>
  );
}
