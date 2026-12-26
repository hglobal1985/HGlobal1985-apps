/**
 * 列表／縮圖／附件／逐字稿／AI 五種看法，教材照區塊分好；區塊多的時候可以收合，換看法時展開的狀態不變。
 * 簡單畫面沒有縮圖，按了沒東西的也不放。伺服器先畫的（stage/view/real/course.ts）要跟著一起改。
 */
import { type ReactNode, useState } from "react";
import { View } from "react-native";
import type { LessonFile } from "@shared/content.ts";
import { hasPages } from "@shared/docs.ts";
import { nameWithoutExt } from "@shared/links.ts";
import type { CoursePage, PageLesson } from "@shared/watch/course.ts";
import { aiOff, blockNote, openAtFirst, type Shown } from "@shared/watch/steps.ts";
import { kv } from "@kit/store";
import { useTheme } from "@kit/theme";
import { Button, Chips, EmptyState, Fold, lazyPart, type SegmentOption, SegmentTabs, Text } from "@kit/ui";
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
type TabsProps = { page: CoursePage; blocks: readonly Shown[]; /** 網址指定要展開的區塊（?b=3）。 */ ask: string | null; doc: DocAsk } & Omit<RowsProps, "page" | "rows">;
export function Tabs({ page, blocks, ask, doc, ...rows }: TabsProps) {
  const { sp, simple } = useTheme();
  const [picked, setLook] = useState<Look>(() => (doc ? "speech" : kv.get(KEY) === "grid" ? "grid" : "list"));
  const [open, setOpen] = useState(() => openAtFirst(blocks, rows.now, ask));
  const files = page.lessons.reduce((n, l) => n + l.files.length, 0);
  const pick = (k: Look) => {
    setLook(k);
    if (k === "list" || k === "grid") kv.set(KEY, k);
  };
  const flip = (id: string, on: boolean) => setOpen((s) => (on ? new Set([...s, id]) : new Set([...s].filter((x) => x !== id))));
  if (!page.lessons.length) return <EmptyState compact icon="ph-book-open" title="敬請期待" body="這門課的教材還在準備" />;
  const at = page.lessons.find((l) => l.id === rows.now);
  const docs = at?.files.filter((f) => f.kind === "file" && hasPages(f.type)) ?? [];
  const all: SegmentOption<Look>[] = [
    { key: "list", label: "列表" },
    { key: "grid", label: "縮圖" },
    { key: "files", label: "附件", count: files, off: files ? undefined : "這門課沒有附件" },
    { key: "speech", label: "逐字稿", off: !at || (!at.media && !docs.length) ? "這一筆沒有影片、聲音或文件" : at.gate.open ? undefined : "可以看這一筆的人，才看得到逐字稿" },
    { key: "ai", label: "AI", off: aiOff(page, at) },
  ];
  const tabs = simple ? all.filter((x) => x.key !== "grid" && !x.off) : all;
  // 換到沒有逐字稿的那一筆時，回到列表。
  const look = tabs.some((x) => x.key === picked && !x.off) ? picked : "list";
  const show = look === "files" ? blocks.map((b) => ({ ...b, rows: b.rows.filter((l) => l.files.length) })).filter((b) => b.rows.length) : blocks;
  return (
    <View style={{ gap: sp(12) }}>
      {tabs.length > 1 ? <SegmentTabs<Look> options={tabs} perRow={simple ? undefined : 5} value={look} onChange={pick} /> : null}
      {look === "speech" ? (
        at ? <Words key={at.id} page={page} l={at} docs={docs} doc={doc} /> : null
      ) : look === "ai" ? (
        at ? <LessonAi key={at.id} page={page} l={at} /> : null
      ) : show.map((b) => (
        <Block key={b.id} b={b} many={blocks.length > 1} open={open.has(b.id)} onOpen={(on) => flip(b.id, on)}>
          {look === "files" ? <FileList page={page} rows={b.rows} /> : look === "grid" ? <RowGrid page={page} rows={b.rows} {...rows} /> : <RowList page={page} rows={b.rows} {...rows} />}
        </Block>
      ))}
    </View>
  );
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
        <SpeechPanel kind="lesson" id={l.id} on={page.card.id} title={l.title} path={path} />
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
