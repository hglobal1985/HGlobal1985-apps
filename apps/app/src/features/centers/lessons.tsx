/** 重播、附件：這個中心主辦的課，照課程（或課程裡的一塊）分組，新的在前；每一組預設收起，點了展開（杜杜龍 2026-12-28）。 */
import { useEffect, useState } from "react";
import { View } from "react-native";
import { useMore, withQuery } from "@kit/data";
import { useStay } from "@kit/layers";
import { LessonLine } from "@kit/content";
import { useTheme } from "@kit/theme";
import { EmptyState, ErrorView, Field, Fold, ListRow, Loading, LoadingRow, Press, Text } from "@kit/ui";
import type { LessonRow } from "@shared/content.ts";
import { norm, sizeText, wordsOf } from "@shared/text.ts";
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
/** 搜尋框裡的提示：找得到什麼。 */
const HINT = { replay: "搜課名/區塊/分享者/日期", files: "搜檔名/課名/分享者/日期" } as const;
/** 自己的附件那一組。 */
const OWN = "own";
export function CenterLessonsTab({ id, kind, own = [] }: { id: string; kind: "replay" | "files"; /** 中心自己的附件（附件分頁才給）。 */ own?: readonly CenterFile[] }) {
  const { sp } = useTheme();
  const [q, setQ] = useState("");
  // 停下來才找，不用每打一個字就問一次。
  const [ask, setAsk] = useState("");
  useEffect(() => {
    const t = setTimeout(() => setAsk(q.trim()), q.trim() ? 300 : 0);
    return () => clearTimeout(t);
  }, [q]);
  const { items, more, loadingMore, loading, fail, reload } = useMore<LessonRow>(withQuery(`/centers/${id}/lessons`, { kind: kind === "files" ? "files" : undefined, q: ask || undefined }));
  const words = wordsOf(ask).map(norm);
  const asking = !!q.trim();
  // 打開過哪幾組：重播和附件共用同一份，在重播打開的那一組，換到附件也是開著的（杜杜龍 2026-12-30）；返回以後照舊。
  const [open, setOpen] = useStay<string[]>("fold", []);
  // 同一個區塊在重播自己一組、在附件可能併回整門課：照裡面有哪些區塊對，不照組名對。
  const fold = (...keys: string[]) => (asking ? { open: true } : { open: keys.some((k) => open.includes(k)), onOpen: (on: boolean) => setOpen((was) => [...was.filter((k) => !keys.includes(k)), ...(on ? keys : [])]) });
  const found = own.filter((f) => words.every((w) => norm(`${f.name} ${f.at.slice(0, 10)} ${f.at.slice(0, 10).replaceAll("-", "/")}`).includes(w)));
  const mine = found.length ? (
    <Fold title="中心的附件" count={found.length} {...fold(OWN)}>
      <OwnFiles list={found} url={`/centers/${id}`} />
    </Fold>
  ) : null;
  // 什麼都沒有的中心不放搜尋框；字還在打、還沒停下來的那一刻照舊顯示原本的。
  const bar = (
    <Field kind="search" value={q} onChange={setQ} placeholder={HINT[kind]} fitHint clearable />
  );
  if (loading && !asking) return <Loading />;
  if (fail) return <ErrorView compact fail={fail} onRetry={reload} />;
  if (!items.length && !asking && !mine) return <EmptyState icon={kind === "files" ? "document-text-outline" : "videocam-outline"} title={kind === "files" ? "還沒有附件" : "還沒有重播影片"} body="這個中心主辦的課有新內容時會出現在這裡。" />;
  return (
    <View style={{ gap: sp(8) }}>
      {bar}
      {loading ? <LoadingRow /> : asking && ask && !items.length && !mine ? <EmptyState compact icon="search-outline" title={`找不到「${ask}」`} body="換一個詞，或把字清掉看全部。" /> : null}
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
    </View>
  );
}
