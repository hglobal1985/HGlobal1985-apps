/**
 * 列表／縮圖／附件／逐字稿／AI 五種看法，教材照區塊分好；有分區塊的一進來全部收起，哪幾塊打開三種看法共用。
 * 逐字稿只有超級管理員和他指定幫忙改稿的人看得到（page.can.words，杜杜龍 2026-12-28），其他人連分頁都沒有。
 * 那一排看法捲到哪裡都貼在影片下面，由 course-page.tsx 的 StickyBar 放。
 * 簡單畫面沒有縮圖，按了沒東西的也不放。伺服器先畫的（stage/view/real/course.ts）要跟著一起改。
 */
import { type ReactNode, useState } from "react";
import { View } from "react-native";
import type { LessonFile } from "@shared/content.ts";
import { hasPages } from "@shared/docs.ts";
import { nameWithoutExt } from "@shared/links.ts";
import type { CoursePage, PageLesson } from "@shared/watch/course.ts";
import { aiOff, blockNote, MANY_LESSONS, NO_PICK, openAtFirst, type Picking, pickRows, type Shown } from "@shared/watch/steps.ts";
import { useStay } from "@kit/layers";
import { kv } from "@kit/store";
import { useTheme } from "@kit/theme";
import { Button, Chips, EmptyState, Fold, lazyPart, type SegmentOption, SegmentTabs, Text } from "@kit/ui";
import { toTop } from "@/features/social/talk/scroll-to";
import { Finder, SaidHere } from "./finder.tsx";
import { openFile } from "./open.ts";
import { FileList, RowGrid, RowList, type RowsProps } from "./rows.tsx";

/** 逐字稿：影片留在上面（電腦在左邊），邊看邊讀、點一句跳過去。 */
const SpeechPanel = lazyPart(() => import("@/features/speech/panel"));
/** 文件每一頁的字，和逐字稿放在同一個分頁。 */
const DocPages = lazyPart(() => import("@/features/docs/pages"));
/** 重點、小測驗、問 AI。 */
const LessonAi = lazyPart(() => import("@/features/ask/lesson-ai"));
type Look = "list" | "grid" | "files" | "speech" | "ai";
const KEY = "hg:course-look";
/** 搜尋「檔案裡寫到」帶過來的：哪一份附件、第幾頁（?d=附件&p=3）。 */
export type DocAsk = { file: string; page: number } | null;
type TabsProps = { page: CoursePage; blocks: readonly Shown[]; /** 網址指定要展開的區塊（?b=3）、指定的那一堂。 */ ask: { block: string | null; lesson: string | null }; doc: DocAsk } & Omit<RowsProps, "page" | "rows">;
/** 清單最前面：捲到很下面換看法時，回到這裡。 */
const TOP = "course-list";
/** bar＝那一排看法（頁面把它貼在影片下面）、body＝下面的內容。教材還沒準備好的課沒有 bar。 */
export function useTabs({ page, blocks, ask, doc, ...rows }: TabsProps): { bar: ReactNode; body: ReactNode } {
  const { sp, simple } = useTheme();
  const [first] = useState((): { look: Look; open: string[] } => ({ look: doc ? (page.can.words ? "speech" : "files") : kv.get(KEY) === "grid" ? "grid" : "list", open: [...openAtFirst(blocks, ask)] }));
  const [picked, setLook] = useStay<Look>("look", first.look);
  // 不記在手機裡：每次重新進來都回到收起來的樣子（杜杜龍 2026-12-30）。
  const [open, setOpen] = useState(first.open);
  const [find, setFind] = useStay<Picking>("find", NO_PICK);
  const many = page.lessons.length >= MANY_LESSONS && !simple;
  const files = page.lessons.reduce((n, l) => n + l.files.length, 0);
  const pick = (k: Look) => {
    setLook(k);
    if (k === "list" || k === "grid") kv.set(KEY, k);
    toTop(TOP);
  };
  const flip = (id: string, on: boolean) => setOpen((s) => (on ? [...s, id] : s.filter((x) => x !== id)));
  if (!page.lessons.length) return { bar: null, body: <EmptyState compact icon="ph-book-open" title="敬請期待" body="這門課的教材還在準備" /> };
  const at = page.lessons.find((l) => l.id === rows.now);
  const docs = at?.files.filter((f) => f.kind === "file" && hasPages(f.type)) ?? [];
  const all: SegmentOption<Look>[] = [
    { key: "list", label: "列表" },
    { key: "grid", label: "縮圖" },
    { key: "files", label: "附件", off: files ? undefined : "這門課沒有附件" },
    { key: "speech", label: "逐字稿", off: !at || (!at.media && !docs.length) ? "這一筆沒有影片、聲音或文件" : at.gate.open ? undefined : "可以看這一筆的人，才看得到逐字稿" },
    { key: "ai", label: "AI", off: aiOff(page, at) },
  ];
  const tabs = all.filter((x) => (x.key !== "speech" || page.can.words) && (!simple || (x.key !== "grid" && !x.off)));
  // 換到沒有逐字稿的那一筆時，回到列表。
  const look = tabs.some((x) => x.key === picked && !x.off) ? picked : "list";
  const show = look === "files" ? blocks.map((b) => ({ ...b, rows: b.rows.filter((l) => l.files.length) })).filter((b) => b.rows.length) : blocks;
  const rowsOf = (list: readonly PageLesson[]) => (look === "files" ? <FileList page={page} rows={list} /> : look === "grid" ? <RowGrid page={page} rows={list} {...rows} /> : <RowList page={page} rows={list} {...rows} />);
  const listing = look !== "speech" && look !== "ai";
  const found = many && listing ? pickRows(show, find) : null;
  const bar = tabs.length > 1 ? <SegmentTabs<Look> options={tabs} perRow={simple ? undefined : tabs.length} value={look} onChange={pick} /> : null;
  const body = (
    <View id={TOP} style={{ gap: sp(12) }}>
      {many && listing ? <Finder page={page} v={find} set={setFind} /> : null}
      {look === "speech" ? (
        at ? <Words key={at.id} page={page} l={at} docs={docs} doc={doc} /> : null
      ) : look === "ai" ? (
        at ? <LessonAi key={at.id} page={page} l={at} /> : null
      ) : found ? (
        <>
          {found.length ? (
            rowsOf(found)
          ) : (
            <EmptyState compact icon="search-outline" title="沒有這樣的教材" body="換一個字，或按「恢復」看全部。" />
          )}
          {find.q ? <SaidHere page={page} q={find.q} /> : null}
        </>
      ) : show.map((b) => (
        <Block key={b.id} b={b} many={blocks.length > 1} open={open.includes(b.id)} onOpen={(on) => flip(b.id, on)}>
          {rowsOf(b.rows)}
        </Block>
      ))}
    </View>
  );
  return { bar, body };
}
/** 影片講的話、文件每一頁的字；這一筆兩種都有，上面就多一排可以選。 */
function Words({ page, l, docs, doc }: { page: CoursePage; l: PageLesson; docs: readonly LessonFile[]; doc: DocAsk }) {
  const { sp } = useTheme();
  const options = [...(l.media ? [{ key: "", label: "影片" }] : []), ...docs.map((f) => ({ key: f.id, label: nameWithoutExt(f.name) }))];
  const [pick, setPick] = useState(() => (docs.some((f) => f.id === doc?.file) ? doc!.file : (options[0]?.key ?? "")));
  const path = l.no === null ? page.card.path : `${page.card.path}?${l.no}`;
  const f = docs.find((x) => x.id === pick);
  return (
    <View style={{ gap: sp(12) }}>
      {options.length > 1 ? <Chips scroll options={options} value={pick} onChange={setPick} /> : null}
      {f ? (
        <DocPages key={f.id} at={`/docs/lesson/${l.id}/${encodeURIComponent(f.id)}`} title={f.name} path={path} first={f.id === doc?.file ? doc.page : 1} onOpen={() => void openFile(page, l, f)} />
      ) : l.media ? (
        <SpeechPanel kind="lesson" id={l.id} on={page.card.id} title={l.title} />
      ) : null}
    </View>
  );
}
function Block({ b, many, open, onOpen, children }: { b: Shown; many: boolean; open: boolean; onOpen: (on: boolean) => void; children: ReactNode }) {
  const { c } = useTheme();
  // 沒有名字又只有一塊：不用標題，直接列。
  if (!many && !b.title) return children;
  const note = [blockNote(b), b.from ? `來自「${b.from.title}」` : ""].filter(Boolean).join("・");
  return (
    <Fold title={b.title || "其他教材"} sub={note} open={open} onOpen={onOpen}>
      {children}
      {b.rows.length > 8 ? <Button variant="ghost" icon="chevron-up" label="收合這一塊" onPress={() => onOpen(false)} /> : null}
      {b.rows.length ? null : <Text style={{ color: c.textMuted }}>這一塊還沒有教材</Text>}
    </Fold>
  );
}
