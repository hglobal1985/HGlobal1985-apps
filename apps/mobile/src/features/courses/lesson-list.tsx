import { useApi } from "@/state/session";
import { useAutoFold } from "./auto-fold";
import { useThumb } from "@/lib/thumb";
import { BLOCK_BEHAVIOR } from "@/features/courses/block-module";
import { router } from "expo-router";
import Ionicons from "@expo/vector-icons/Ionicons";
import type { ReactNode } from "react";
import { Pressable, View, type ViewStyle } from "react-native";
import { SafeImage as Image } from "@/ui/safe-image";
import { resolveUrl, type CourseDetail, type Lesson } from "@/api/client";
import { minutesText } from "@/features/format";
import { uniqueMinutes } from "./unique-minutes";
import { engine } from "@/features/player/engine";
import { lessonHref, lessonShareHref } from "@/lib/lesson-href";
import { courseShareParts, shareLesson } from "@/lib/share";
import { useTheme } from "@/theme/theme";
import { radius, space } from "@/theme/tokens";
import { CourseCover } from "@/ui/course-cover";
import { AppText, BrandCover, Card, ListRow, LockMask, ThumbDuration } from "@/ui";
import { fadedStyle } from "@/ui/fade-style";
import { lessonMarks } from "@/ui/thumb-corner-mark";
import { LEAD_FACE, LessonLead } from "./lead-face";
import { ExpandGrid } from "./expand-grid";
import { LessonMetaLine } from "./lesson-meta";
import { CompactRow, LIST_CARD, ListSection } from "./compact-row";
import { NowPlayingIcon } from "@/ui/now-playing-icon";
import { UI_SCALE } from "@/theme/ui-scale";
import { MaterialRow, RowActions, RowShare, SectionActions } from "./material-rows";
import { LikePill } from "@/features/likes/like-pill";
import { ExtraIcons } from "./extra-icons";
import { BlockPhotos, blockPhotoCount, hasBlockPhotos } from "./block-photos";
import { BlockAlbum, BrowsePhotosRow } from "./block-album";
import { markBlockStyle, markRow } from "./share-mark";
export { RowShare } from "./material-rows";

/**
 * 章節清單（學員看到的樣子）：課程介紹頁與中心頁「點課程彈出的選單」共用同一個元件，
 * 格式永遠一致；要改章節的呈現只改這裡。
 * 課程有兩堂以上章節時，每一列最右側有「分享」鈕（分享這一堂；姓名、職稱、主題取章節自己的設定，文字範本在「設定 > 分享預設值」）。
 * 課程介紹頁傳 onPlay／playingId＝點章節原地播放、正在播放那列顯示動畫三角形；沒傳（中心頁選單）＝進該課程頁並開始播放。
 */
export type LessonPlayProps = { playingId?: string | null; onPlay?: (lessonId: string) => void };

/**
 * 課程頁的編輯狀態（杜杜龍 2026-12-13 永久：展示頁和編輯頁是**同一組版面**，編輯模式只多出功能按鈕）：
 * 列表、縮圖、附件三個分頁和章節清單都用瀏覽時的同一個元件（ChapterList、FullVersionList、DownloadList），傳 `edit` 就多出編輯鈕；
 * 不可以再另外寫一份編輯專用的清單。編輯鈕與動作由課程頁提供（編輯元件放在用到才下載的 admin-parts，這裡不放編輯程式）。
 */
export type GridEdit = {
  /** 點教材列＝打開編輯面板。 */
  onRowPress: (l: Lesson) => void;
  /** 教材列的編輯鈕：side＝放在列的右側（列表、附件；取代「加入清單、分享」），否則放文字下方（縮圖）；noMove＝不能上下移（附件分頁依日期排序）。 */
  rowTools: (l: Lesson, side?: boolean, noMove?: boolean) => ReactNode;
  /** 區塊格子名稱下方的編輯鈕（縮圖）。 */
  cellTools: (head: Lesson) => ReactNode;
  /** 列表／附件的綠色標題列右側的編輯鈕（取代「加入清單、分享」）。 */
  headTools?: (head: Lesson) => ReactNode;
  /** 區塊展開後最下面（新增教材、移動教材…）；files＝在「附件」分頁（不放「全部刪除」，免得刪到沒列出來的教材）。 */
  panelFoot: (head: Lesson | null, files?: boolean) => ReactNode;
  /** 全部區塊的最下面（新增區塊）。 */
  after?: ReactNode;
};
export function ChapterList({ course, style, playingId, onPlay, onBlockedPress, markLesson, edit }: { course: CourseDetail; /** 課程頁編輯模式：版面不變，右側換成編輯鈕、點一列＝編輯（杜杜龍 2026-12-13）。 */ edit?: GridEdit; style?: ViewStyle; /** 沒有權限（鎖住、準備中）的章節點下去的動作 */ onBlockedPress?: () => void; /** 我的上台：標成金色的那一堂（share-mark.tsx）。 */ markLesson?: string } & LessonPlayProps) {
  const chapters = course.lessons.filter((l) => !l.material);
  const anyReady = chapters.some((l) => l.ready) || (!!edit && chapters.length > 0);
  return (
    <Card style={chapters.length === 0 || !anyReady ? { paddingVertical: 0, paddingHorizontal: space.sm, ...style } : { ...LIST_CARD, ...style }}>
      {chapters.length === 0 || !anyReady ? (
        <ListRow icon="hourglass-outline" title="敬請期待" subtitle="課程內容準備中" />
      ) : (
        // 章節列＝全站清單列 CompactRow（杜杜龍 2026-11-22：課程頁章節清單與「清單」頁同一套）：縮圖／圖示、第一行標題、第二行日期膠囊＋分鐘數＋主講人、右側分享鈕。
        chapters.map((lesson) => {
          const soon = !lesson.ready;
          const playing = playingId === lesson.id;
          // 左側一律是播放鈕／音符；主題、總結、安麗、短片、完整版影片、看完，統一用右下角小徽章（杜杜龍 2026-12-08；2026-12-09 完整版箱子與看完勾勾也改成小徽章，不再換掉播放三角形、不再用小樹苗）。
          const done = lesson.completed && !lesson.locked; // 沒解鎖就不算看完（杜杜龍 2026-12-08）
          const text = soon ? "敬請期待" : ""; // 時間長度改放在左側圖示底下的淡色小字（LeadCaption，杜杜龍 2026-12-09），和其他教材列一致 // 看完只用右下角綠勾勾表示，不再寫「已完成」小字（杜杜龍 2026-12-09）
          return markRow(lesson.id, markLesson,
            <CompactRow
              key={lesson.id}
              anchor={`anc-${lesson.id}`}
              leading={
                <View style={{ width: Math.round(42 * UI_SCALE), alignItems: "center" }}>
                  {/* 全站教材列左側圖示唯一模組（LessonLead）：大頭照或播放三角形＋右下角徽章＋底下淡色時間；準備中＝沙漏 */}
                  {playing ? <NowPlayingIcon lessonId={lesson.id} size={LEAD_FACE} face={!(lesson.sharerFace || lesson.sharerFaceUrls?.length) ? undefined : <LessonLead lesson={lesson} soon={soon} marks={lessonMarks(lesson, course)} done={done} locked={lesson.locked} caption={minutesText(lesson.minutes)} />} /> : <LessonLead lesson={lesson} soon={soon} marks={lessonMarks(lesson, course)} done={done} locked={lesson.locked} caption={minutesText(lesson.minutes)} />}
                </View>
              }
              highlight={playing}
              title={lesson.full ? lesson.title : `${lesson.position}. ${lesson.title}`}
              titleLines={2} // 和其他教材列同一個模板：標題最多 2 行（杜杜龍 2026-12-10） // 併進來的「完整版影片」不編號（杜杜龍 2026-12-08）
              meta={
                <>
                  <LessonMetaLine lesson={soon ? {} : lesson} showDate={course.showLessonDates} text={text} />
                  <ExtraIcons lesson={lesson} />
                </>
              }
              corner={edit || soon ? undefined : <LikePill lesson={lesson} />}
              actions={edit ? edit.rowTools(lesson, true) : soon ? undefined : <RowActions course={course} lesson={lesson}>{chapters.length >= 2 ? <ChapterShare course={course} lesson={lesson} /> : null}</RowActions>}
              onPress={edit ? () => edit.onRowPress(lesson) : lesson.locked || soon ? onBlockedPress : playing ? () => engine.toggle() : () => (onPlay ? onPlay(lesson.id) : router.push(lessonHref(course.id, lesson.id) as never))} // 正在播放的這一列再點一下＝暫停／繼續
            />,
          );
        })
      )}
    </Card>
  );
}

/**
 * 「其他教材」區塊的清單：外部連結教材（杜杜龍 2026-11-16）——最左側是連結類型的官方 Logo（取代播放鈕）、點一下開啟外部連結、
 * 最右側有「分享」鈕（系統分享選單；文字範本在「設定 > 分享預設值」）。沒有連結的列（完整版影片、尚未改版的舊教材）維持原本的播放樣子。
 */
/** 區塊名稱空白＝不顯示標題（杜杜龍 2026-12-11）。 */
export const untitled = (head: Lesson) => !head.title.trim();

/** 某一堂教材屬於哪個區塊（區塊標題列的編號）；不在區塊裡回 null。 */
function blockOf(course: CourseDetail, lessonId: string): string | null {
  let cur: string | null = null;
  for (const l of course.lessons) {
    if (l.section) cur = l.id;
    else if (l.id === lessonId) return cur;
  }
  return null;
}

export function FullVersionList({ course, playingId, onPlay, onBlockedPress, openBlock, onOpenBlock, markLesson, markBlock, layout = "thumb", onBrowsePhotos, albumOpen, onPhotosChanged, foldInit, foldTrack, edit }: { course: CourseDetail; /** 縮圖分頁的編輯狀態（課程頁編輯模式才傳）。 */ edit?: GridEdit; /** 列表版面各區塊一開始的展開狀態（從編輯模式切回來時照編輯模式，杜杜龍 2026-12-10）。 */ foldInit?: Record<string, boolean>; /** 列表版面各區塊目前的展開狀態（課程頁切到編輯模式時照這個展開）。 */ foldTrack?: { current: Record<string, boolean> }; /** 從上拉選單點區塊進來：這個區塊加金框高光（share-mark.tsx，杜杜龍 2026-12-08）。 */ markBlock?: string; /** 縮圖版面展開／收起區塊時通知課程頁（切到編輯模式時同一個區塊照樣展開，杜杜龍 2026-12-07）。 */ onOpenBlock?: (id: string | null) => void; /** 從上拉選單點某個區塊進來：該區塊展開並捲到它，其他區塊維持收起。 */ openBlock?: string; /** 我的上台：只把這一列標成金色（share-mark.tsx；捲動由課程頁的 useScrollToMark 處理）。 */ markLesson?: string; /** 清單卡頁右上角的切換（杜杜龍 2026-11-19）：縮圖＝區塊封面格；詳細列表＝全部教材一列一列（區塊名稱＋數量當分隔）。 */ layout?: "thumb" | "detail" | "album"; /** 區塊照片（杜杜龍 2026-11-24）：「瀏覽本區照片」跳到相簿分頁（要展開的區塊編號）。 */ onBrowsePhotos?: (blockId: string) => void; /** 鎖住的教材被點下去（課程頁：一句話提示怎麼解鎖，杜杜龍 2026-12-09 拿掉大鎖頭遮罩後用）。 */ onBlockedPress?: () => void; /** 相簿分頁要自動展開的區塊。 */ albumOpen?: string | null; onPhotosChanged?: () => void } & LessonPlayProps) {
  const thumb = useThumb();
  const { c } = useTheme();
  const isBlocks = course.lessons.some((l) => l.section);
  // 詳細列表的綠色標題列：一頁放得下全部展開、放不下全部收起；分享網址指定的區塊、要標金色那一堂所在的區塊一定展開（杜杜龍 2026-12-09，見 auto-fold.ts）。
  const fold = useAutoFold((id) => id === openBlock || id === markBlock || (!!markLesson && blockOf(course, markLesson) === id), foldInit);
  // 清單的區塊：預設全部收起（杜杜龍 2026-11-18）；點一張區塊卡才在下方展開教材，只展開一個；從上拉選單指定的那個一進來就展開。
  // 捲到指定的區塊／那一列：課程頁的 useScrollToMark（share-mark.tsx）。
  const canEdit = !!course.can?.edit;
  const all = course.lessons.filter((l) => l.material);
  // 學員只看得到「有內容的項目」。沒有內容的區塊平常一律不顯示（管理者也一樣），按「編輯」才會出現（杜杜龍 2026-12-22，見 empty-rule.ts）。
  const shown = (l: Lesson) => l.ready || canEdit;
  const muxThumbs = useApi<{ urls: Record<string, string> }>(layout === "thumb" ? `/courses/${course.id}/mux-thumbs` : null);
  const itemRow = (lesson: Lesson) => markRow(lesson.id, markLesson, <MaterialRow key={lesson.id} course={course} lesson={lesson} thumbLead={layout === "thumb"} thumbUrl={lesson.locked ? undefined : muxThumbs.data?.urls[lesson.id]} playingId={playingId} onPlay={onPlay} onBlockedPress={lesson.locked ? onBlockedPress : undefined} edit={edit ? { onPress: () => edit.onRowPress(lesson), tools: edit.rowTools(lesson, layout === "detail"), side: layout === "detail" } : undefined} />); // 「縮圖」分頁：左側換成縮圖
  if (isBlocks) {
    // 切成：區塊前面沒歸區塊的項目＋各區塊（標題＋底下的項目）。
    const lead: Lesson[] = [];
    const blocks: { head: Lesson; items: Lesson[] }[] = [];
    for (const l of all) {
      if (l.full) continue;
      if (l.section) blocks.push({ head: l, items: [] });
      else if (blocks.length) blocks[blocks.length - 1]!.items.push(l);
      else lead.push(l);
    }
    if (layout === "album") return <BlockAlbum course={course} openId={albumOpen} onChanged={onPhotosChanged} />;
    const full = all.filter((l) => l.full && shown(l));
    const visibleBlocks = blocks.filter((b) => !!edit || b.items.some(shown) || hasBlockPhotos(b.head));
    const leadShown = lead.filter(shown);
    if (!visibleBlocks.length && !leadShown.length && !full.length) return edit?.after ? <>{edit.after}</> : null;
    // 欄數隨螢幕寬度自動變：手機 2 欄，越寬越多，最多 5 欄（杜杜龍 2026-11-18）。
    const GAP = space.sm;
    if (layout === "detail") {
      if (foldTrack) foldTrack.current = Object.fromEntries(visibleBlocks.map((b) => [b.head.id, fold.isOpen(b.head.id)]));
      return (
        <View ref={fold.ref} onLayout={fold.onLayout} style={[{ gap: space.sm }, fold.style]}>
          {leadShown.length ? <Card style={LIST_CARD}>{leadShown.map(itemRow)}{edit ? edit.panelFoot(null) : null}</Card> : null}
          {visibleBlocks.map((b) => (
            // nativeID＝讓「我的上台」點卡後能捲到這一堂（杜杜龍 2026-12-06；清單分頁原本沒有）；金色只標那一列（2026-12-05），不框整個區塊。
            <View key={b.head.id} nativeID={`blk-${b.head.id}`} style={[{ scrollMarginTop: 72 } as ViewStyle, markBlockStyle(b.head.id, markBlock) && { ...markBlockStyle(b.head.id, markBlock), borderRadius: radius.md + 4 }]}>
            <Card style={{ paddingVertical: 0, paddingHorizontal: space.sm, ...(b.head.blockLocked ? { position: "relative", minHeight: 230, overflow: "hidden" } : {}) }}>
              {/* 區塊名稱空白＝不顯示標題列，教材一直展開（杜杜龍 2026-12-11）。 */}
              {/* 編輯模式：沒名稱的區塊也要有標題列才能移動、編輯（標題寫「無標題，前台不顯示」）。 */}
              {untitled(b.head) && !edit?.headTools ? null : <ListSection title={untitled(b.head) ? "（無標題，前台不顯示）" : b.head.title} count={b.items.filter(shown).length + blockPhotoCount(b.head)} open={fold.isOpen(b.head.id)} onToggle={() => fold.toggle(b.head.id)} actions={edit?.headTools ? edit.headTools(b.head) : <SectionActions courseId={course.id} blockId={b.head.id} blockNo={b.head.blockNo} title={b.head.title} path={course.pagePath} parts={[...courseShareParts(course), b.head.title]} />} />}
              {(untitled(b.head) && !edit?.headTools) || fold.isOpen(b.head.id) ? <>
              {onBrowsePhotos ? <BrowsePhotosRow head={b.head} onPress={() => onBrowsePhotos(b.head.id)} /> : <BlockPhotos head={b.head} />}
              {b.items.filter(shown).length ? b.items.filter(shown).map(itemRow) : hasBlockPhotos(b.head) ? null : <AppText tone="muted" style={{ padding: space.md }}>這個區塊還沒有教材</AppText>}
              {edit ? edit.panelFoot(b.head) : null}
              </> : null}
              {b.head.blockLocked && !edit ? <LockMask lines={b.head.lockLines ?? ["目前無法使用"]} /> : null}
            </Card>
            </View>
          ))}
          {full.length ? <Card style={LIST_CARD}>{full.map(itemRow)}</Card> : null}
          {edit?.after}
        </View>
      );
    }
    return (
      <View style={{ gap: space.sm }}>
        {leadShown.length ? <Card style={LIST_CARD}>{leadShown.map(itemRow)}{edit ? edit.panelFoot(null) : null}</Card> : null}
        <ExpandGrid
          items={visibleBlocks}
          keyOf={(b) => b.head.id}
          cols={BLOCK_BEHAVIOR.columns}
          gap={GAP}
          defaultOpenId={openBlock}
          onOpenChange={onOpenBlock}
          renderCell={(b, { on, dimmed, toggle, width: cell }) => (
            <Pressable nativeID={`blk-${b.head.id}`} accessibilityRole="button" accessibilityState={{ expanded: on }} accessibilityLabel={`${b.head.title || "區塊"}，${on ? "點一下收合" : "點一下展開"}`} onPress={toggle} style={({ pressed }) => [{ width: cell, scrollMarginTop: 72 } as ViewStyle, dimmed || (!b.items.some(shown) && !hasBlockPhotos(b.head)) ? fadedStyle : null, pressed && { opacity: 0.75 }]}>
              <View style={{ width: cell, aspectRatio: 16 / 9, borderRadius: radius.md, overflow: "hidden", backgroundColor: "#fff", borderWidth: on ? 3 : 1, borderColor: on ? c.accent : c.border, ...markBlockStyle(b.head.id, markBlock) }}>
                {b.head.coverUrl ? (
                  <Image source={{ uri: thumb(resolveUrl(b.head.coverUrl), 240) }} style={{ width: "100%", height: "100%" }} resizeMode="cover" accessibilityIgnoresInvertColors />
                ) : b.head.brand ? (
                  <BrandCover brand={b.head.brand} fill />
                ) : (
                  // 沒有封面圖：直接用文字當封面（杜杜龍 2026-11-18）
                  <CourseCover theme="" label="" title={b.head.coverTitle ?? b.head.title} fill />
                )}
                {/* 區塊總長度：白字壓在封面左下角，和搜尋結果的單元縮圖一致（杜杜龍 2026-12-05）；同一支影片重疊的時間只算一次（杜杜龍 2026-12-10） */}
                <ThumbDuration minutes={uniqueMinutes(b.items.filter((x) => shown(x) && !x.full && !x.linkType))} left reserveRight={56} />
                {/* 素材數＋展開／收起箭頭膠囊（杜杜龍 2026-11-18 款式 5） */}
                <View style={{ position: "absolute", right: 6, bottom: 6, flexDirection: "row", alignItems: "center", gap: 3, backgroundColor: "rgba(255,255,255,0.92)", borderWidth: 1, borderColor: c.accent, borderRadius: 999, paddingHorizontal: 9, paddingVertical: 3 }} accessibilityLabel={`${b.items.filter(shown).length}個教材，${on ? "已展開" : "已收起"}`}>
                  <AppText variant="caption" style={{ color: c.accentText, fontWeight: "800" }} {...({ dataSet: { noScale: "" } } as object)}>
                    {b.items.filter(shown).length + blockPhotoCount(b.head)}
                  </AppText>
                  <Ionicons name={on ? "chevron-up" : "chevron-down"} size={12} color={c.accentText} />
                </View>
              </View>
              {untitled(b.head) ? null : (
                <AppText variant="headline" numberOfLines={2} style={{ marginTop: 6, fontWeight: "800", color: on ? c.accentText : c.text }}>
                  {b.head.title}
                </AppText>
              )}
              {edit ? edit.cellTools(b.head) : null}
            </Pressable>
          )}
          renderPanel={(b) => (
            <Card style={[LIST_CARD, b.head.blockLocked ? { position: "relative", minHeight: 230, overflow: "hidden" } : null]}>
              {onBrowsePhotos ? <BrowsePhotosRow head={b.head} onPress={() => onBrowsePhotos(b.head.id)} /> : <BlockPhotos head={b.head} />}
              {b.items.filter(shown).length ? b.items.filter(shown).map(itemRow) : hasBlockPhotos(b.head) ? null : <AppText tone="muted" style={{ padding: space.md }}>這個區塊還沒有教材</AppText>}
              {edit ? edit.panelFoot(b.head) : null}
              {b.head.blockLocked && !edit ? <LockMask lines={b.head.lockLines ?? ["目前無法使用"]} /> : null}
            </Card>
          )}
        />
        {full.length ? <Card style={LIST_CARD}>{full.map(itemRow)}</Card> : null}
        {edit?.after}
      </View>
    );
  }
  const rows: Lesson[] = all.filter(shown);
  if (edit) return (
    <View style={{ gap: space.sm }}>
      {rows.length ? <Card style={LIST_CARD}>{rows.map(itemRow)}{edit.panelFoot(null)}</Card> : edit.panelFoot(null)}
      {edit.after}
    </View>
  );
  if (!rows.length) return null;
  return <Card style={LIST_CARD}>{rows.map(itemRow)}</Card>;
}

/** 章節最右側的「分享」鈕：分享這一堂（網址帶 ?lesson=，點開直接停在這一堂）；分享者姓名、職稱、章節名稱一律取這一堂章節自己的設定，不用課程的。 */
function ChapterShare({ course, lesson }: { course: CourseDetail; lesson: Lesson }) {
  return (
    <RowShare
      label={`分享章節：${lesson.title}`}
      onShare={() => shareLesson(course.title, lesson, lessonShareHref(course, lesson))}
    />
  );
}
