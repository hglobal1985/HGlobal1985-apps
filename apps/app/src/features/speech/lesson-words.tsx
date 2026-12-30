/**
 * 一筆教材的字：影片講的話、附件每一頁的字；兩種都有的，上面多一排可以選。
 * 放在編輯畫面「這張卡的設定」的「逐字稿」（杜杜龍 2026-12-30 從課程頁搬過來），和只幫忙改稿的人從「⋮」打開的那一個面板。
 */
import { useState } from "react";
import { View } from "react-native";
import { useTheme } from "@kit/theme";
import { Chips, EmptyState, lazyPart } from "@kit/ui";
import { hasPages } from "@shared/docs.ts";
import { nameWithoutExt } from "@shared/links.ts";

const SpeechPanel = lazyPart(() => import("./panel"));
const DocPages = lazyPart(() => import("../docs/pages"));

type File = { id: string; name: string; kind: "file" | "link"; type: string };
export type LessonWordsProps = {
  lesson: { id: string; title: string; media: string | null; files: readonly File[] };
  /** 在哪一門課打開的（課程編號）、這一筆的網址。 */
  course: string;
  path: string;
  /** 一開始就看哪一份附件的第幾頁（搜尋「檔案裡寫到」帶過來的）。 */
  doc?: { file: string; page: number } | null;
  onOpenFile?: (id: string) => void;
};
const docsOf = (list: readonly File[]) => list.filter((f) => f.kind === "file" && hasPages(f.type));
/** 這一筆有沒有字可以看。 */
export const hasWords = (l: Pick<LessonWordsProps["lesson"], "media" | "files">): boolean => !!l.media || docsOf(l.files).length > 0;

export default function LessonWords({ lesson: l, course, path, doc, onOpenFile }: LessonWordsProps) {
  const { sp } = useTheme();
  const docs = docsOf(l.files);
  const options = [...(l.media ? [{ key: "", label: "影片" }] : []), ...docs.map((f) => ({ key: f.id, label: nameWithoutExt(f.name) || "檔案" }))];
  const [pick, setPick] = useState(() => (docs.some((f) => f.id === doc?.file) ? doc!.file : (options[0]?.key ?? "")));
  const f = docs.find((x) => x.id === pick);
  return (
    <View style={{ gap: sp(12) }}>
      {options.length > 1 ? <Chips scroll options={options} value={pick} onChange={setPick} /> : null}
      {f ? (
        <DocPages key={f.id} at={`/docs/lesson/${l.id}/${encodeURIComponent(f.id)}`} title={f.name} path={path} first={f.id === doc?.file ? doc.page : 1} onOpen={onOpenFile && (() => onOpenFile(f.id))} />
      ) : l.media ? (
        <SpeechPanel kind="lesson" id={l.id} on={course} title={l.title} />
      ) : (
        <EmptyState compact icon="ph-closed-captioning" title="這一筆沒有影片、聲音或文件" />
      )}
    </View>
  );
}
