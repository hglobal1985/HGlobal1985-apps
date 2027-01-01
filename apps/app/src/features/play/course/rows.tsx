/** 課程頁的教材三種看法：列表、縮圖、附件。按了影音就播，只有檔案的就打開檔案。 */
import { type ReactNode, useMemo } from "react";
import { View } from "react-native";
import type { LessonFile } from "@shared/content.ts";
import { sizeText } from "@shared/text.ts";
import { clock } from "@shared/time.ts";
import type { CoursePage, PageLesson, PagePerson } from "@shared/watch/course.ts";
import { canPlay, kindOf, noteOf, speakersOf, typeLabel } from "@shared/watch/steps.ts";
import { go } from "@kit/layers";
import { whyShut } from "@kit/session";
import { type RouteStep, SkinPart } from "@kit/skin";
import { useLayout, useTheme } from "@kit/theme";
import { Card, CourseCard, type FaceRingProps, type FileMark, fromPic, List, MaterialRow, Menu, type MenuItem, shareIcon } from "@kit/ui";
import { setLike, useLiked } from "@/features/social/like.ts";
import { fileIcon } from "@/features/files/icons.ts";
import { SaveKey } from "@/features/files/save-gate.tsx";
import { shareLesson } from "@/features/social/share.ts";
import { hasWords } from "@/features/speech/lesson-words.tsx";
import { addLesson } from "../listen/queue.ts";
import { walked } from "../player/progress.ts";
import { playing } from "../player/store.ts";
import { paintLike } from "./head.tsx";
import type { Filed } from "./file-stage.tsx";
import { isMedia, openFile, openOwn, saveFile, saveOwn } from "./open.ts";
import { denied } from "./denied.ts";
import { WhoLines } from "./who.tsx";

export type RowsProps = {
  page: CoursePage;
  rows: readonly PageLesson[];
  /** 現在這一筆。 */
  now: string | null;
  onPick: (l: PageLesson) => void;
  /** 選了一個附件：最上面那一格換成它的縮圖和大按鈕。 */
  onFile: (x: Filed) => void;
  /** 現在選的是哪一個附件（檔案編號，放在附件的影片是教材編號）。 */
  filed: string | null;
  onTalk: (l: PageLesson) => void;
  onAdd: (l: PageLesson) => void;
  onLikers: (l: PageLesson) => void;
  /** 看這一堂的逐字稿：只幫忙改稿、進不了編輯畫面的人才有。 */
  onWords?: (l: PageLesson) => void;
  /** 傳給站內聊天的好友；沒登入就沒有。 */
  onSend?: (l: PageLesson) => void;
};
/** 整門課都鎖著時原因已經寫在最上面，每一列只畫鎖頭；只鎖這一筆的才寫原因。 */
const lockOf = (page: CoursePage, l: PageLesson): string | boolean | null => (l.gate.open ? null : page.card.gate.open ? whyShut(l.gate) : true);
/** 附件有哪幾種：一種一個圖示，順序照附件；只有檔案的那一堂，第一種已經畫在圓圈裡就不重複。 */
const marksOf = (l: PageLesson, inRing: boolean): FileMark[] => [...new Set(l.files.map((f) => f.type))].slice(inRing ? 1 : 0).map((t) => ({ icon: fileIcon(t), label: typeLabel(t) }));
/** 左邊的圓圈放上台的人；沒有寫是誰的，才放三角形或檔案的圖示。 */
const facesOf = (l: PageLesson, names: ReadonlyMap<string, PagePerson>) => l.people.map((w) => ({ name: w.name, src: names.get(w.id)?.avatar ?? null }));
const useNames = (page: CoursePage) => useMemo(() => new Map(page.people.map((p) => [p.id, p])), [page.people]);

/** 正在播的是哪一堂。 */
const useGoing = (page: CoursePage): string | null => playing.use((n) => (n.on && n.phase === "playing" && n.track?.place === page.card.id ? (n.track.info?.lesson ?? null) : null));
/** 看到哪裡：正在看的那一堂跟著走。 */
const progressOf = (l: PageLesson, live: { lesson: string; pct: number } | null): number => Math.max(l.my?.pct ?? 0, live?.lesson === l.id ? live.pct : 0) / 100;
/** 這一列是哪一堂（seen.web.ts 用來量現在看到哪裡）。 */
const Mark = ({ id, children }: { id: string; children: ReactNode }) => <View {...({ dataSet: { lesson: id } } as object)}>{children}</View>;

export function RowList({ page, rows, now, onPick, ...more }: RowsProps) {
  const names = useNames(page);
  const live = walked.use();
  const going = useGoing(page);
  const steps = rows.map((l): RouteStep => {
    return {
      key: l.id, title: l.title, who: l.people.length ? <WhoLines list={l.people} names={names} /> : undefined, faces: facesOf(l, names), files: marksOf(l, !l.media && !l.people.length), sub: noteOf(l, { date: page.dates }), kind: kindOf(l), icon: iconOf(l), play: canPlay(l),
      progress: progressOf(l, live), done: !!l.my?.done, now: l.id === now, going: l.id === going, locked: lockOf(page, l),
      onPress: () => onPick(l), action: <Mark id={l.id}><RowMenu page={page} l={l} {...more} /></Mark>,
    };
  });
  return <SkinPart part="route" steps={steps} />;
}

export function RowGrid({ page, rows, now, onPick, ...more }: RowsProps) {
  const { sp } = useTheme();
  const { cardCols } = useLayout();
  const names = useNames(page);
  const live = walked.use();
  const going = useGoing(page);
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
          files={marksOf(l, !l.media && !l.people.length)}
          ring={{ people: facesOf(l, names), ...ringIcon(l), progress: progressOf(l, live), done: !!l.my?.done, going: l.id === going, locked: !l.gate.open, play: canPlay(l) }}
          tag={l.id === now ? { label: "現在這一堂", tone: "gold" } : undefined}
          locked={l.gate.open ? null : whyShut(l.gate)}
          onPress={() => onPick(l)}
          action={<Mark id={l.id}><RowMenu page={page} l={l} {...more} /></Mark>}
        />
      )}
    />
  );
}

/** 只有檔案的那一堂：第一個檔案是哪一種。有影片、聲音的照原本。 */
const iconOf = (l: PageLesson) => (l.media || canPlay(l) || !l.files[0] ? undefined : fileIcon(l.files[0].type));

/** 縮圖的圓圈沒有人可以放的時候畫什麼。 */
function ringIcon(l: PageLesson): Pick<FaceRingProps, "icon" | "tint"> {
  const own = iconOf(l);
  return own ? { icon: own[0], tint: own[1] } : { icon: kindOf(l) === "sound" ? "headset-outline" : "play" };
}
/** 附件：每一個檔案一列；放在附件的影片自己也是一列。左邊是縮圖，按了最上面換成它的大縮圖和大按鈕（file-stage.tsx；杜杜龍 2027-01-01，照 LINE 雲頻道）。 */
export function FileList({ page, rows, now, filed, onFile }: Pick<RowsProps, "page" | "rows" | "now" | "filed" | "onFile">) {
  const { sp } = useTheme();
  const files = rows.flatMap((l): { l: PageLesson; f: LessonFile | null }[] => [...(l.asFile && l.media ? [{ l, f: null }] : []), ...l.files.map((f) => ({ l, f }))]);
  return (
    <Card gap={0} style={{ padding: sp(6) }}>
      <List
        items={files}
        keyOf={({ l, f }) => f?.id ?? l.id}
        rowHeight={76}
        render={({ l, f }) => f ? (
          <MaterialRow
            title={f.name || typeLabel(f.type)}
            sub={[l.title === f.name ? "" : l.title, isMedia(f) ? "" : sizeText(f.size)].filter(Boolean).join("・")}
            kind={f.type === "image" ? "image" : isMedia(f) ? (f.type === "audio" ? "sound" : "play") : "file"}
            icon={fileIcon(f.type)}
            locked={lockOf(page, l) ?? (f.look?.title || null)}
            pic={f.pic}
            now={filed === f.id}
            onPress={() => onFile({ l, f })}
            action={f.kind === "file" ? <SaveKey name={f.name || typeLabel(f.type)} gate={f.save} onPress={() => void saveFile(page, l, f)} /> : <Menu label={`${f.name}的選項`} items={fileItems(page, l, f)} />}
          />
        ) : (
          <MaterialRow
            title={l.title}
            sub={[l.id === now ? "現在這一支" : "", noteOf(l, { date: page.dates })].filter(Boolean).join("・")}
            kind={kindOf(l) === "sound" ? "sound" : "play"}
            icon={fileIcon(kindOf(l) === "sound" ? "audio" : "video")}
            locked={lockOf(page, l)}
            pic={l.pic?.src}
            now={filed === l.id || (!filed && l.id === now)}
            onPress={() => onFile({ l, f: null })}
            action={<Menu label={`${l.title}的選項`} items={[...ownItems(page, l), { label: "分享這一支", icon: shareIcon(), onPress: () => void shareLesson(l, page.card) }]} />}
          />
        )}
      />
    </Card>
  );
}
/** 放在附件的影片：打開原始影片的連結，或下載原始檔。 */
function ownItems(page: CoursePage, l: PageLesson): MenuItem[] {
  if (!l.own) return [];
  const sub = l.own.gate?.title;
  return [l.own.kind === "open" ? { label: "開啟影片連結", sub, icon: "open-outline", onPress: () => void openOwn(l) } : { label: "下載", sub, icon: "download-outline", onPress: () => void saveOwn(page, l) }];
}
function fileItems(page: CoursePage, l: PageLesson, f: LessonFile): MenuItem[] {
  const why = l.gate.open ? undefined : whyShut(l.gate);
  return [
    { label: f.kind === "link" ? "打開連結" : isMedia(f) ? "播放" : "打開來看", icon: fileIcon(f.type)[0], why, onPress: () => void openFile(page, l, f) },
    ...(f.kind === "file" ? [{ label: "下載", sub: sizeText(f.size), icon: "download-outline" as const, why, onPress: () => void saveFile(page, l, f) }] : []),
    { label: "分享這一堂", icon: shareIcon(), onPress: () => void shareLesson(l, page.card) },
  ];
}
function RowMenu({ page, l, onTalk, onAdd, onLikers, onSend, onWords }: { page: CoursePage; l: PageLesson } & Pick<RowsProps, "onTalk" | "onAdd" | "onLikers" | "onSend" | "onWords">) {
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
        { label: "收藏", icon: "ph-bookmark-simple", onPress: () => onAdd(l) },
        l.media ? { label: "加到聽課清單", sub: "只聽聲音，可以關掉螢幕", icon: "headset-outline", why: l.gate.open ? undefined : whyShut(l.gate), onPress: () => void addLesson(l.id, page.card.id, l.title) } : null,
        { label: "分享這一堂", icon: shareIcon(), onPress: () => void shareLesson(l, page.card) },
        onSend && !simple ? { label: "傳給聊天的好友", icon: "ph-chat-circle-dots", onPress: () => onSend(l) } : null,
        onWords && hasWords(l) ? { label: "逐字稿", sub: "找一句話、幫忙改錯字", icon: "ph-closed-captioning", why: l.gate.open ? undefined : whyShut(l.gate), onPress: () => onWords(l) } : null,
        ...known,
        ...files,
      ]}
    />
  );
}
