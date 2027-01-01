/**
 * 列表／縮圖／附件／AI 四種看法，教材照區塊分好；每一種看法一進來都展開第一個區塊（杜杜龍 2027-01-01），哪幾塊打開由「列表、縮圖」共用，「附件」自己一份。
 * 逐字稿搬到編輯畫面的「這張卡的設定」（杜杜龍 2026-12-30），這裡不要加回來。
 * 那一排看法捲到哪裡都貼在影片下面，由 course-page.tsx 的 Stick 放。
 * 簡單畫面沒有縮圖，按了沒東西的也不放。伺服器先畫的（stage/view/real/course.ts）要跟著一起改。
 */
import { type ReactNode, useState } from "react";
import { View } from "react-native";
import type { CoursePage, PageLesson } from "@shared/watch/course.ts";
import { aiOff, blockNote, fileBlocks, inFiles, MANY_LESSONS, NO_PICK, openAtFirst, type Picking, pickRows, playBlocks, type Shown } from "@shared/watch/steps.ts";
import { useStay } from "@kit/layers";
import { kv } from "@kit/store";
import { useTheme } from "@kit/theme";
import { Button, EmptyState, Fold, lazyPart, type SegmentOption, SegmentTabs, Text } from "@kit/ui";
import { toTop } from "@/features/social/talk/scroll-to";
import { Finder, SaidHere } from "./finder.tsx";
import { FileList, RowGrid, RowList, type RowsProps } from "./rows.tsx";

/** 重點、小測驗、問 AI。 */
const LessonAi = lazyPart(() => import("@/features/ask/lesson-ai"));
type Look = "list" | "grid" | "files" | "ai";
/** 哪幾塊打開：列表和縮圖共用、附件一份。 */
type Opened = { plays: string[]; files: string[] };
const KEY = "hg:course-look";
/** 搜尋「檔案裡寫到」帶過來的：哪一份附件、第幾頁（?d=附件&p=3）。 */
export type DocAsk = { file: string; page: number } | null;
type TabsProps = { page: CoursePage; blocks: readonly Shown[]; /** 網址指定要展開的區塊（?b=3）、指定的那一堂。 */ ask: { block: string | null; lesson: string | null }; doc: DocAsk } & Omit<RowsProps, "page" | "rows">;
/** 清單最前面：捲到很下面換看法時，回到這裡。 */
const TOP = "course-list";
/** bar＝那一排看法（頁面把它貼在影片下面）、body＝下面的內容。教材還沒準備好的課沒有 bar。 */
export function useTabs({ page, blocks, ask, doc, ...rows }: TabsProps): { bar: ReactNode; body: ReactNode } {
  const { sp, simple } = useTheme();
  const [first] = useState((): { look: Look; open: Opened } => ({ look: doc || page.lessons.find((l) => l.id === ask.lesson)?.asFile ? "files" : kv.get(KEY) === "grid" ? "grid" : "list", open: { plays: [...openAtFirst(playBlocks(blocks), ask)], files: [...openAtFirst(fileBlocks(blocks), ask)] } }));
  const [picked, setLook] = useStay<Look>("look", first.look);
  // 不記在手機裡：每次重新進來都一樣，只展開第一個區塊。
  const [open, setOpen] = useState(first.open);
  const [find, setFind] = useStay<Picking>("find", NO_PICK);
  const many = page.lessons.length >= MANY_LESSONS && !simple;
  const files = page.lessons.some(inFiles);
  const pick = (k: Look) => {
    setLook(k);
    if (k === "list" || k === "grid") kv.set(KEY, k);
    toTop(TOP);
  };
  const flip = (of: keyof Opened, id: string, on: boolean) => setOpen((s) => ({ ...s, [of]: on ? [...s[of], id] : s[of].filter((x) => x !== id) }));
  if (!page.lessons.length) return { bar: null, body: <EmptyState compact icon="ph-book-open" title="敬請期待" body="這門課的教材還在準備" /> };
  const plays = playBlocks(blocks);
  const none = plays.length ? undefined : "這門課只有附件，沒有影片或聲音";
  const at = page.lessons.find((l) => l.id === rows.now);
  const all: SegmentOption<Look>[] = [
    { key: "list", label: "列表", off: none },
    { key: "grid", label: "縮圖", off: none },
    { key: "files", label: "附件", off: files ? undefined : "這門課沒有附件" },
    { key: "ai", label: "AI", off: aiOff(page, at) },
  ];
  const tabs = all.filter((x) => !simple || (x.key !== "grid" && !x.off));
  // 換到沒有 AI 的那一筆時，回到列表；整門課只有檔案的，直接看附件。
  const look = tabs.some((x) => x.key === picked && !x.off) ? picked : none ? "files" : "list";
  const mine: keyof Opened = look === "files" ? "files" : "plays";
  const show = look === "files" ? fileBlocks(blocks) : look === "ai" ? blocks : plays;
  const rowsOf = (list: readonly PageLesson[]) => (look === "files" ? <FileList page={page} rows={list} {...rows} /> : look === "grid" ? <RowGrid page={page} rows={list} {...rows} /> : <RowList page={page} rows={list} {...rows} />);
  const listing = look !== "ai";
  const found = many && listing ? pickRows(show, find) : null;
  const bar = tabs.length > 1 ? <SegmentTabs<Look> options={tabs} perRow={simple ? undefined : tabs.length} value={look} onChange={pick} /> : null;
  const body = (
    <View id={TOP} style={{ gap: sp(12) }}>
      {many && listing ? <Finder page={page} v={find} set={setFind} /> : null}
      {look === "ai" ? (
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
        <Block key={b.id} b={b} open={open[mine].includes(b.id)} onOpen={(on) => flip(mine, b.id, on)}>
          {rowsOf(b.rows)}
        </Block>
      ))}
    </View>
  );
  return { bar, body };
}
function Block({ b, open, onOpen, children }: { b: Shown; open: boolean; onOpen: (on: boolean) => void; children: ReactNode }) {
  const { c } = useTheme();
  // 沒有放進區塊的教材：不用標題，直接列（杜杜龍 2026-12-31：不要自己跑出「其他教材」）。
  if (!b.title) return children;
  const note = [blockNote(b), b.from ? `來自「${b.from.title}」` : ""].filter(Boolean).join("・");
  return (
    <Fold title={b.title} sub={note} open={open} onOpen={onOpen}>
      {children}
      {b.rows.length > 8 ? <Button variant="ghost" icon="chevron-up" label="收合這一塊" onPress={() => onOpen(false)} /> : null}
      {b.rows.length ? null : <Text style={{ color: c.textMuted }}>這一塊還沒有教材</Text>}
    </Fold>
  );
}
