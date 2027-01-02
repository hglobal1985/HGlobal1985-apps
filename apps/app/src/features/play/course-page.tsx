/**
 * 課程頁：打開 → 播 → 記時數 → 留言 → 報名，會員每天走最多的一頁。
 * 手機：封面（選了哪一堂就是影片）固定在最上面，內容從下面捲過；平板橫的和電腦：左邊影片和留言、右邊教材清單，各自捲。
 */
import { type ReactNode, useEffect, useMemo, useRef, useState } from "react";
import { ScrollView, type ScrollViewInstance, View } from "react-native";
import { shareNoOf } from "@shared/share.ts";
import type { CoursePage as Page, PageLesson } from "@shared/watch/course.ts";
import { blocksOf, onlyFiles } from "@shared/watch/steps.ts";
import { api, refresh, useApi } from "@kit/data";
import { go } from "@kit/layers";
import { useSession } from "@kit/session";
import { BoxWidth, useLayout, useTheme } from "@kit/theme";
import { BottomSheet, ErrorView, lazyPart, Lightbox, Screen, Section, SkeletonRows, Stick } from "@kit/ui";
import { AddSheet } from "@/features/lists/add.tsx";
import { scrollTo } from "@/features/social/talk/scroll-to";
import { lessonPath, lessonWords } from "@/features/social/share.ts";
import { LikersSheet } from "@/features/social/talk/likers.tsx";
import { TalkSheet } from "@/features/social/talk/sheet.tsx";
import { Talk } from "@/features/social/talk/talk.tsx";
import { goOn } from "@/shell/go-on.ts";
import type { ShortProps } from "@/shell/short.tsx";
import { useSearch } from "@/shell/search.ts";
import { Info, Photos } from "./course/about.tsx";
import { denied } from "./course/denied.ts";
import { Acts, Head, talksOf } from "./course/head.tsx";
import { JoinMask } from "./course/join.tsx";
import { type Filed, FileStage } from "./course/file-stage.tsx";
import { isMedia, openFile } from "./course/open.ts";
import { About, People } from "./course/people.tsx";
import { paintCount, secondNow, seekTo, spotFor, talkShut } from "./course/talk.ts";
import { type DocAsk, useTabs } from "./course/tabs.tsx";
import { player, playing } from "./player/store.ts";
import { PlayerSlot } from "./player/slot.tsx";

const LessonWords = lazyPart(() => import("@/features/speech/lesson-words"), <SkeletonRows count={4} />);

export default function CoursePage({ id, path }: ShortProps) {
  const { data, fail, reload } = useApi<Page>(`/courses/${id}`);
  const search = useSearch();
  if (data) return <Course key={id} page={data} search={search} />;
  return (
    <Screen title="課程" up="/find">
      {fail ? <ErrorView fail={fail} onRetry={() => void reload()} /> : <SkeletonRows count={5} />}
      <View aria-hidden id={path} />
    </Screen>
  );
}

/** 傳給站內聊天的好友。 */
const Forward = lazyPart(() => import("@/features/chat/forward"));
const Viewer = lazyPart(() => import("@/features/albums/viewer.tsx"));
type Sheet = { kind: "add" | "talk" | "likers" | "send" | "words"; lesson: PageLesson | null };
function Course({ page, search }: { page: Page; search: string }) {
  const { card } = page;
  const { fs, sp, simple } = useTheme();
  const l = useLayout();
  const member = useSession().state === "member";
  const box = useRef<ScrollViewInstance>(null);
  const ask = useMemo(() => new URLSearchParams(search), [search]);
  /** 搜尋「檔案裡寫到」帶過來的：哪一份附件、第幾頁。 */
  const doc = useMemo(() => (ask.get("d") ? { file: ask.get("d")!, page: Number(ask.get("p")) || 1 } : null), [ask]);
  // 看得到字的人直接翻到那一頁；其他人停在「附件」。
  const [sheet, setSheet] = useState<Sheet | null>(() => {
    const hit = doc && page.can.words ? page.lessons.find((x) => x.gate.open && x.files.some((f) => f.id === doc.file)) : null;
    return hit ? { kind: "words", lesson: hit } : null;
  });
  const [picked, setPicked] = useState<string | null>(null);
  /** 選了哪一個附件：記編號，內容背後更新時跟著換。網址指定的附件一進來就選好。 */
  const [filed, setFiled] = useState<{ l: string; f: string | null } | null>(() => filedFrom(page, ask));
  const asked = useAsked(page, ask);
  const live = playing.use((n) => (n.on && n.track?.place === card.id ? (n.track.info?.lesson ?? null) : null));
  const by = useMemo(() => new Map(page.lessons.map((x) => [x.id, x])), [page.lessons]);
  const now = by.get(live ?? picked ?? asked ?? page.now ?? "") ?? page.lessons.find((x) => !onlyFiles(x)) ?? page.lessons[0] ?? null;
  /** 他自己選來看的那一堂；沒有＝上面放課程的封面。網址指定的只在清單上標出來，按了才播。 */
  const chosen = live || (picked && by.get(picked)?.media) ? now : null;
  const blocks = useMemo(() => blocksOf(page), [page]);
  useOpened(card.id);
  const from = useFrom(ask, asked);
  useReady(now, card.id, asked, from);

  const play = (x: PageLesson) => {
    if (!x.gate.open) return denied(page, x.gate);
    setFiled(null);
    if (x.id === live) return player.toggle(); // 正在播的那一列再按一次：暫停、繼續
    setPicked(x.id);
    const file = x.files.find(isMedia) ?? x.files[0];
    if (!x.media) return file ? void openFile(page, x, file) : undefined;
    const sec = x.id === asked && from.current !== null ? { sec: from.current, say: "從剛才那裡接著看" } : {};
    from.current = null;
    player.openLesson(x.id, { on: card.id, ...sec }).catch((e: unknown) => denied(page, e));
  };
  const looked = useRef(false);
  useEffect(() => {
    if (looked.current) return; // 只在剛打開的時候看一次
    looked.current = true;
    if (now && now.id === asked && now.gate.open && now.media && from.current !== null && goOn.take()) play(now);
  });
  const allTalk = () => go(`/course/${card.id}/comments`);
  /** 簡單畫面：還沒有人留言就不放空的那一塊，按「留言」直接到留言頁。 */
  const quiet = simple && !talksOf(page);
  const toTalk = () => (quiet ? allTalk() : scrollTo(`talk-of-${card.id}`, "top"));
  const can = chosen?.gate.open && chosen.media ? chosen : null;
  const [zoom, setZoom] = useState<number | null>(null);
  const big = card.edm ?? card.pic;
  const pickFile = ({ l, f }: Filed) => {
    if (!l.gate.open) return denied(page, l.gate);
    setFiled({ l: l.id, f: f?.id ?? null });
  };
  const at = filed && by.get(filed.l);
  const file = at && filed.f ? at.files.find((f) => f.id === filed.f) : null;
  const shown: Filed | null = at && at.gate.open && (file || !filed.f) ? { l: at, f: file ?? null } : null;
  const edit = page.can.edit || page.can.materials ? `/studio/${card.id}` : null;
  const slot = shown ? (
    <FileStage page={page} at={shown} up={page.up} edit={edit} onPlay={() => (shown.f || shown.l.id === live ? setFiled(null) : play(shown.l))} />
  ) : (
    <PlayerSlot
      course={card.id}
      title={chosen?.title ?? card.title}
      name={card.title}
      up={page.up}
      edit={edit}
      pic={(chosen ? chosen.pic : null) ?? card.pic}
      ratio={chosen?.pic?.ratio ?? null}
      zoom={!chosen && big ? { label: page.reel ? `海報 ${postersOf(page).length} 張` : card.edm ? "看海報" : "放大看", onPress: setZoom } : null}
      ready={can && { lesson: can.id, seconds: can.seconds, pct: can.my?.done ? 0 : (can.my?.pct ?? 0) }}
      onPlay={() => can && play(can)}
      reel={chosen ? null : page.reel}
      lock={card.gate.open ? null : <JoinMask page={page} />}
    />
  );
  const tabs = useTabs({
    page, blocks, now: now?.id ?? null, ask: { block: ask.get("b"), lesson: asked }, doc, onPick: play, onFile: pickFile, filed: shown ? (shown.f?.id ?? shown.l.id) : null,
    onTalk: (x) => setSheet({ kind: "talk", lesson: x }), onAdd: (x) => setSheet({ kind: "add", lesson: x }), onLikers: (x) => setSheet({ kind: "likers", lesson: x }), onWords: page.can.words && !page.can.edit && !page.can.materials ? (x) => setSheet({ kind: "words", lesson: x }) : undefined, onSend: member ? (x) => setSheet({ kind: "send", lesson: x }) : undefined,
  });
  const head = (
    <>
      <Head page={page} lesson={now} onAdd={() => setSheet({ kind: "add", lesson: null })} />
      <Acts page={page} lesson={now} started={!!live || !!picked || !!asked} onTalk={toTalk} />
    </>
  );
  const talk = quiet ? null : (
    <View id={`talk-of-${card.id}`} style={{ gap: sp(10) }}>
      <Section title="留言" icon="ph-chat-circle" look="plain">
        <Talk of={{ course: card.id }} to={card.gate.open ? spotFor(card, now) : null} why={talkShut(card)} when={() => (now ? secondNow(now.id) : null)} onSeek={seekTo(card.id)} first={simple ? 2 : 5} onAll={allTalk} onCount={paintCount(card.id)} />
      </Section>
    </View>
  );
  const more = (
    <>
      <About text={page.about} />
      <People page={page} />
      <Info page={page} onPoster={() => setZoom(0)} />
      <Photos list={page.photos} />
    </>
  );
  /** 分兩邊時右邊教材清單多寬。 */
  // 字放大時跟著寬一點（最多 45%），每一堂的名字和時間才不會一行只有三、四個字。
  const side = Math.round(Math.max(l.width >= 1240 ? 440 : 380, Math.min(fs(235), l.width * 0.45)));
  const sheets = (
    <>
      {sheet ? <Sheets page={page} sheet={sheet} doc={doc} onClose={() => setSheet(null)} /> : null}
      {zoom === null ? null : <Poster page={page} at={zoom} onClose={() => setZoom(null)} />}
    </>
  );
  if (l.split)
    return (
      <Screen title={card.title} bar={false} scroll={false} bare width="full">
        <View style={{ flex: 1, flexDirection: "row", minHeight: 0 }}>
          <Pane>
            {slot}
            <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: l.gutter, gap: sp(16), paddingBottom: sp(40) }}>
              {head}
              {more}
              {talk}
            </ScrollView>
          </Pane>
          <ScrollView style={{ width: side, flexGrow: 0, flexShrink: 0 }} contentContainerStyle={{ padding: sp(12), gap: sp(12), paddingBottom: sp(40) }}>
            <BoxWidth.Provider value={side}>
              {tabs.bar ? <Stick edge={sp(12)}>{tabs.bar}</Stick> : null}
              {tabs.body}
            </BoxWidth.Provider>
          </ScrollView>
        </View>
        {sheets}
      </Screen>
    );
  return (
    <Screen title={card.title} bar={slot} scrollRef={box} onRefresh={() => refresh(`/courses/${card.id}`, "/comments")}>
      {head}
      {tabs.bar ? <Stick edge={l.gutter}>{tabs.bar}</Stick> : null}
      {tabs.body}
      {more}
      {talk}
      {sheets}
    </Screen>
  );
}
/** 放大看得到的每一張：輪播裡的海報和照片；最前面那張橫式封面是從海報裁的，不用再放一次。 */
const postersOf = (page: Page) => page.reel?.shots.filter((x) => x.path) ?? [];
/** 放大：有海報就是整張海報（可以下載、分享，好幾張可以左右換），沒有就放大封面。at＝按了輪播的第幾張。 */
function Poster({ page, at, onClose }: { page: Page; at: number; onClose: () => void }) {
  const { card } = page;
  const id = `c-${card.id}-edm`;
  const list = postersOf(page);
  if (list.length) return <Viewer shots={list.map((x) => ({ id: x.id, src: x.pic.src, title: x.title, path: x.path }))} start={Math.max(0, list.findIndex((x) => x.id === page.reel!.shots[at]?.id))} onClose={onClose} />;
  return card.edm ? <Viewer shots={[{ id, src: card.edm.src, title: card.title, path: `/album/course/${card.id}/${id}` }]} onClose={onClose} /> : <Lightbox items={[{ url: card.pic!.src, w: 1200 }]} onClose={onClose} />;
}
/** 左邊那一塊：告訴裡面的元件自己只有這麼寬。 */
function Pane({ children }: { children: ReactNode }) {
  const [w, setW] = useState(0);
  return (
    <View style={{ flex: 1, minWidth: 0 }} onLayout={(e) => setW(e.nativeEvent.layout.width)}>
      {w ? <BoxWidth.Provider value={w}>{children}</BoxWidth.Provider> : null}
    </View>
  );
}

function Sheets({ page, sheet: { kind, lesson }, doc, onClose }: { page: Page; sheet: Sheet; doc: DocAsk; onClose: () => void }) {
  const { card } = page;
  if (kind === "add") return <AddSheet what={lesson ? { kind: "lesson", id: lesson.id, on: card.id } : { kind: "course", id: card.id }} title={lesson?.title ?? card.title} onClose={onClose} />;
  if (!lesson) return null;
  if (kind === "words")
    return (
      <BottomSheet title="逐字稿" subtitle={lesson.title} tall onClose={onClose}>
        <LessonWords lesson={lesson} course={card.id} path={lessonPath(lesson, card)} doc={doc} onOpenFile={(id) => void openFile(page, lesson, lesson.files.find((f) => f.id === id)!)} />
      </BottomSheet>
    );
  if (kind === "send") return <Forward items={[{ text: lessonWords(lesson, card) }]} onClose={onClose} />;
  if (kind === "likers") return <LikersSheet kind="play" id={lesson.play} onClose={onClose} />;
  const at = { kind: "play" as const, id: lesson.play, lesson: lesson.id };
  return <TalkSheet of={at} to={lesson.gate.open ? at : null} subtitle={lesson.title} when={() => secondNow(lesson.id)} onSeek={seekTo(card.id)} onCount={paintCount(card.id)} onClose={onClose} />;
}

/** 網址指定的附件（?d=附件），或指定的那一筆是只放在附件的影片：最上面直接放它的縮圖和大按鈕。 */
function filedFrom(page: Page, ask: URLSearchParams): { l: string; f: string | null } | null {
  const [d, no, id] = [ask.get("d"), shareNoOf(ask), ask.get("lesson")];
  const hit = d ? page.lessons.find((x) => x.files.some((f) => f.id === d)) : page.lessons.find((x) => x.asFile && ((no !== null && x.no === no) || x.id === id));
  return hit?.gate.open ? { l: hit.id, f: d } : null;
}
/** 網址指定的那一筆（?3、?lesson=編號）；已經搬到別門課的直接換過去。 */
function useAsked(page: Page, ask: URLSearchParams): string | null {
  const no = shareNoOf(ask);
  const id = ask.get("lesson");
  const to = no === null ? undefined : page.moved[no];
  useEffect(() => {
    if (to) go(to, "replace");
  }, [to]);
  return page.lessons.find((x) => (no !== null && x.no === no) || x.id === id)?.id ?? null;
}
/** 網址後面的 at＝從影片的第幾秒開始（短影音的「看完整版」帶過來的，影片原始的秒數）；用過一次就照平常接著上次的地方。 */
function useFrom(ask: URLSearchParams, asked: string | null): { current: number | null } {
  const at = Number.parseInt(ask.get("at") ?? "", 10);
  return useRef(asked && at >= 0 ? at : null);
}
/** 打開過這門課：記點閱、「學習中」的順序。 */
function useOpened(id: string): void {
  useEffect(() => {
    const t = setTimeout(() => void api("POST", `/courses/${id}/open`).catch(() => undefined), 1500);
    return () => clearTimeout(t);
  }, [id]);
}
/** 先把現在這一筆準備好，按下去馬上能播（省流量模式不做）。 */
function useReady(l: PageLesson | null, course: string, asked: string | null, from: { current: number | null }): void {
  const id = l?.media && l.gate.open ? l.id : null;
  useEffect(() => {
    const net = (globalThis.navigator as { connection?: { saveData?: boolean } } | undefined)?.connection;
    if (!id || net?.saveData) return;
    const t = setTimeout(() => void player.ready(id, course, (id === asked && from.current) || undefined), 1200);
    return () => clearTimeout(t);
  }, [id, course, asked, from]);
}
