/** 課程頁的教材三種看法：列表、縮圖、附件。按了影音就播，只有檔案的就打開檔案。 */
import { type ReactNode, useMemo } from "react";
import { View } from "react-native";
import type { LessonFile } from "@shared/content.ts";
import { sizeText } from "@shared/text.ts";
import { clock } from "@shared/time.ts";
import type { CoursePage, PageLesson } from "@shared/watch/course.ts";
import { kindOf, noteOf, speakersOf, typeLabel } from "@shared/watch/steps.ts";
import { go } from "@kit/layers";
import { whyShut } from "@kit/session";
import { type RouteStep, SkinPart } from "@kit/skin";
import { useLayout, useTheme } from "@kit/theme";
import { Card, CourseCard, fromPic, type IconName, List, MaterialRow, Menu, type MenuItem, shareIcon } from "@kit/ui";
import { setLike, useLiked } from "@/features/social/like.ts";
import { shareLesson } from "@/features/social/share.ts";
import { addLesson } from "../listen/queue.ts";
import { walked } from "../player/progress.ts";
import { playing } from "../player/store.ts";
import { paintLike } from "./head.tsx";
import { askFile, isMedia, openFile } from "./open.ts";
import { denied } from "./denied.ts";
import { WhoLine } from "./who.tsx";

export type RowsProps = {
  page: CoursePage;
  rows: readonly PageLesson[];
  /** 現在這一筆。 */
  now: string | null;
  onPick: (l: PageLesson) => void;
  onTalk: (l: PageLesson) => void;
  onAdd: (l: PageLesson) => void;
  onLikers: (l: PageLesson) => void;
  /** 傳給站內聊天的好友；沒登入就沒有。 */
  onSend?: (l: PageLesson) => void;
};
/** 整門課都鎖著時原因已經寫在最上面，每一列只畫鎖頭；只鎖這一筆的才寫原因。 */
const lockOf = (page: CoursePage, l: PageLesson): string | boolean | null => (l.gate.open ? null : page.card.gate.open ? whyShut(l.gate) : true);
const useNames = (page: CoursePage) => useMemo(() => new Map(page.people.map((p) => [p.id, p])), [page.people]);

/** 這一列是哪一堂（seen.web.ts 用來量現在看到哪裡）。 */
const Mark = ({ id, children }: { id: string; children: ReactNode }) => <View {...({ dataSet: { lesson: id } } as object)}>{children}</View>;

export function RowList({ page, rows, now, onPick, ...more }: RowsProps) {
  const names = useNames(page);
  const live = walked.use();
  const going = playing.use((n) => (n.on && n.phase === "playing" && n.track?.place === page.card.id ? (n.track.info?.lesson ?? null) : null));
  const steps = rows.map((l): RouteStep => {
    const pct = live && live.lesson === l.id ? live.pct : null;
    return {
      key: l.id, title: l.title, who: l.people.length ? <WhoLine list={l.people} names={names} /> : undefined, sub: noteOf(l, { pct, date: page.dates }), kind: kindOf(l),
      progress: Math.max(l.my?.pct ?? 0, pct ?? 0) / 100, done: !!l.my?.done, now: l.id === now, going: l.id === going, locked: lockOf(page, l),
      onPress: () => onPick(l), action: <Mark id={l.id}><RowMenu page={page} l={l} {...more} /></Mark>,
    };
  });
  return <SkinPart part="route" steps={steps} />;
}

export function RowGrid({ page, rows, now, onPick, ...more }: RowsProps) {
  const { sp } = useTheme();
  const { cardCols } = useLayout();
  const names = useNames(page);
  return (
    <List
      items={rows}
      keyOf={(l) => l.id}
      columns={cardCols}
      gap={sp(12)}
      rowHeight={190}
      render={(l) => (
        <CourseCard
          title={l.title}
          cover={fromPic(l.pic ?? page.card.pic).src}
          sub={speakersOf(l.people, names)}
          meta={noteOf(l, { date: page.dates })}
          time={l.seconds ? clock(l.seconds) : undefined}
          progress={(l.my?.pct ?? 0) / 100}
          tag={l.id === now ? { label: "現在這一堂", tone: "gold" } : undefined}
          locked={l.gate.open ? null : whyShut(l.gate)}
          onPress={() => onPick(l)}
          action={<Mark id={l.id}><RowMenu page={page} l={l} {...more} /></Mark>}
        />
      )}
    />
  );
}

const FILE_ICON: Record<string, IconName> = { pdf: "ph-file-pdf", ppt: "ph-file-ppt", google_slides: "ph-file-ppt", canva: "ph-file-ppt", word: "ph-file-doc", google_docs: "ph-file-doc", excel: "ph-file-xls", google_sheets: "ph-file-xls", image: "image-outline", audio: "headset-outline", video: "film-outline", youtube: "logo-youtube" };
export const fileIcon = (f: Pick<LessonFile, "type" | "kind">): IconName => FILE_ICON[f.type] ?? (f.kind === "link" ? "link-outline" : "document-text-outline");

export function FileList({ page, rows }: { page: CoursePage; rows: readonly PageLesson[] }) {
  const { sp } = useTheme();
  const files = rows.flatMap((l) => l.files.map((f) => ({ l, f })));
  return (
    <Card gap={0} style={{ padding: sp(6) }}>
      <List
        items={files}
        keyOf={({ f }) => f.id}
        rowHeight={76}
        render={({ l, f }) => (
          <MaterialRow
            title={f.name || typeLabel(f.type)}
            sub={[l.title === f.name ? "" : l.title, typeLabel(f.type), isMedia(f) ? "" : sizeText(f.size)].filter(Boolean).join("・")}
            kind={f.type === "image" ? "image" : isMedia(f) ? (f.type === "audio" ? "sound" : "play") : "file"}
            locked={lockOf(page, l)}
            onPress={() => void openFile(page, l, f)}
            action={<Menu label={`${f.name}的選項`} items={fileItems(page, l, f)} />}
          />
        )}
      />
    </Card>
  );
}
function fileItems(page: CoursePage, l: PageLesson, f: LessonFile): MenuItem[] {
  const why = l.gate.open ? undefined : whyShut(l.gate);
  return [
    { label: f.kind === "link" ? "打開連結" : isMedia(f) ? "播放" : "打開來看", icon: fileIcon(f), why, onPress: () => void openFile(page, l, f) },
    ...(f.kind === "file" ? [{ label: "下載", sub: sizeText(f.size), icon: "download-outline" as const, why, onPress: () => void saveFile(page, f) }] : []),
    { label: "分享這一堂", icon: shareIcon(), onPress: () => void shareLesson(l, page.card) },
  ];
}
/** 下載原始檔：先在這一下按的時候開好位置，手機才不會擋。 */
async function saveFile(page: CoursePage, f: LessonFile): Promise<void> {
  try {
    const { saveUrl } = await import("@/features/files/save");
    await saveUrl(await askFile(f.id, false));
  } catch (e) {
    denied(page, e);
  }
}

function RowMenu({ page, l, onTalk, onAdd, onLikers, onSend }: { page: CoursePage; l: PageLesson } & Pick<RowsProps, "onTalk" | "onAdd" | "onLikers" | "onSend">) {
  const on = useLiked("play", l.play, l.liked, l.id);
  const { simple } = useTheme();
  const files = l.files.flatMap((f) => fileItems(page, l, f).slice(0, -1).map((x) => ({ ...x, label: l.files.length > 1 || l.media ? `${x.label}：${f.name || typeLabel(f.type)}` : x.label })));
  const known = l.people.flatMap((w) => {
    const p = page.people.find((x) => x.id === w.id);
    return p ? [{ label: `認識${p.name}`, icon: "person-outline" as const, onPress: () => go(p.href) }] : [];
  });
  return (
    <Menu
      label={`${l.title}的選項`}
      items={[
        { label: on ? "收回讚" : "說讚", sub: l.likes ? `${l.likes} 個讚` : undefined, icon: on ? "ph-thumbs-up-fill" : "ph-thumbs-up", onPress: () => void setLike("play", l.play, !on, (yes, n) => paintLike(page.card.id, l.play, yes, n)) },
        l.likes && !simple ? { label: "誰說讚", icon: "people-outline", onPress: () => onLikers(l) } : null,
        { label: l.comments ? `看 ${l.comments} 則留言` : "留言", icon: "ph-chat-circle", why: l.gate.open ? undefined : whyShut(l.gate), onPress: () => onTalk(l) },
        { label: "加入清單", icon: "ph-list-plus", onPress: () => onAdd(l) },
        l.media ? { label: "加到聽課清單", sub: "只聽聲音，可以關掉螢幕", icon: "headset-outline", why: l.gate.open ? undefined : whyShut(l.gate), onPress: () => void addLesson(l.id, page.card.id, l.title) } : null,
        { label: "分享這一堂", icon: shareIcon(), onPress: () => void shareLesson(l, page.card) },
        onSend && !simple ? { label: "傳給聊天的好友", icon: "ph-chat-circle-dots", onPress: () => onSend(l) } : null,
        ...known,
        ...files,
      ]}
    />
  );
}
