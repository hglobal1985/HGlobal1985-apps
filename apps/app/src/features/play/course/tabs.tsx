/**
 * 列表／縮圖／附件三種看法，教材照區塊分好；區塊多的時候可以收合，換看法時展開的狀態不變。
 * 簡單畫面只有列表，有附件的才多一個「附件」。
 */
import { type ReactNode, useState } from "react";
import { View } from "react-native";
import type { CoursePage } from "@shared/watch/course.ts";
import { blockNote, openAtFirst, type Shown } from "@shared/watch/steps.ts";
import { kv } from "@kit/store";
import { useTheme } from "@kit/theme";
import { Button, EmptyState, Fold, SegmentTabs, Text } from "@kit/ui";
import { FileList, RowGrid, RowList, type RowsProps } from "./rows.tsx";

type Look = "list" | "grid" | "files";
const KEY = "hg:course-look";
export function Tabs({ page, blocks, ask, ...rows }: { page: CoursePage; blocks: readonly Shown[]; /** 網址指定要展開的區塊（?b=3）。 */ ask: string | null } & Omit<RowsProps, "page" | "rows">) {
  const { sp, simple } = useTheme();
  const [picked, setLook] = useState<Look>(() => (kv.get(KEY) === "grid" ? "grid" : "list"));
  const [open, setOpen] = useState(() => openAtFirst(blocks, rows.now, ask));
  const files = page.lessons.reduce((n, l) => n + l.files.length, 0);
  const look = simple && picked === "grid" ? "list" : picked;
  const pick = (k: Look) => {
    setLook(k);
    if (k !== "files") kv.set(KEY, k);
  };
  const flip = (id: string, on: boolean) => setOpen((s) => (on ? new Set([...s, id]) : new Set([...s].filter((x) => x !== id))));
  if (!page.lessons.length) return <EmptyState compact icon="ph-book-open" title="敬請期待" body="這門課的教材還在準備" />;
  const show = look === "files" ? blocks.map((b) => ({ ...b, rows: b.rows.filter((l) => l.files.length) })).filter((b) => b.rows.length) : blocks;
  return (
    <View style={{ gap: sp(12) }}>
      {simple && !files ? null : (
        <SegmentTabs<Look>
          options={[
            { key: "list", label: "列表" },
            ...(simple ? [] : [{ key: "grid" as const, label: "縮圖" }]),
            { key: "files", label: "附件", count: files, off: files ? undefined : "這門課沒有附件" },
          ]}
          value={look}
          onChange={pick}
        />
      )}
      {show.map((b) => (
        <Block key={b.id} b={b} many={blocks.length > 1} open={open.has(b.id)} onOpen={(on) => flip(b.id, on)}>
          {look === "files" ? <FileList page={page} rows={b.rows} /> : look === "grid" ? <RowGrid page={page} rows={b.rows} {...rows} /> : <RowList page={page} rows={b.rows} {...rows} />}
        </Block>
      ))}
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
