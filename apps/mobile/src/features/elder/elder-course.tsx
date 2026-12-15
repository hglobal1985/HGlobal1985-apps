import { FULL_ICON } from "@/features/courses/full-icon";
import { markBlockStyle, markRow } from "@/features/courses/share-mark";
import { DOWNLOAD_TAB, downloadItems, hasExtras, withoutDownloads } from "@/features/courses/download-tab";
import { ExtraIcons, ExtraSourceClip, openExtra } from "@/features/courses/extra-icons";
import { BrandIcon } from "@/ui/brand-icon";
import { TYPE_INFO } from "@/features/link-types";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useBorderW } from "@/lib/elder-mode";
import { useEffect, useState, type ReactNode } from "react";
import { Linking, Pressable, StyleSheet, View } from "react-native";
import type { CourseDetail, Lesson } from "@/api/client";
import { centerTitle, eventDays, minutesText, sizeText } from "@/features/format";
import { downloadMaterial, isDownloadUrl } from "@/lib/download-material";
import { trackFeature } from "@/lib/feature-track";
import { flashText } from "@/ui/flash-notice";
import { useTheme } from "@/theme/theme";
import { radius, space } from "@/theme/tokens";
import { UI_SCALE } from "@/theme/ui-scale";
import { BlockPhotos, blockPhotoCount, hasBlockPhotos } from "@/features/courses/block-photos";
import { AppText, NoticeBox, Screen } from "@/ui";
import { CommentBoard } from "@/features/comments/comment-board";
import { useFeature } from "@/lib/app-mode";
import { NowPlayingIcon } from "@/ui/now-playing-icon";
import { LeadIcon, SHARER_FACE_LEAD } from "@/features/courses/lead-face";
import { LeadMarks } from "@/ui/thumb-corner-mark";

/** 至尊模式課程頁要列的項目：有章節列章節；只有教材（清單卡）就列教材。分類標題、完整版不列。 */
export function elderItems(course: CourseDetail): Lesson[] {
  const chapters = course.lessons.filter((l) => !l.material && !l.section && !l.full);
  return chapters.length ? chapters : course.lessons.filter((l) => l.material && !l.section && !l.full);
}

/**
 * 有章節時，課程頁最後面另外列「其他教材」：其他教材（簡報、文件、外部連結、下載）。
 * 完整版影片不在這裡：和超派模式一樣併進章節清單的最後一列（杜杜龍 2026-12-08，見 elderFull）。
 * 超派模式的課程頁都有這一區，至尊模式原本漏掉（杜杜龍 2026-11-24 要求對照超派模式補齊）。分類標題不列。
 */
export function elderExtras(course: CourseDetail): Lesson[] {
  if (!course.lessons.some((l) => !l.material && !l.section && !l.full)) return [];
  return course.lessons.filter((l) => l.material && !l.section && !l.full);
}

/** 有章節時，完整版影片固定接在章節清單最後一列（不編號、不跟著「看完排後面」移動；杜杜龍 2026-12-08，與超派模式一致）。 */
export function elderFull(course: CourseDetail): Lesson[] {
  if (!course.lessons.some((l) => !l.material && !l.section && !l.full)) return [];
  return course.lessons.filter((l) => l.full && !l.section);
}

type BlockGroup = { head: Lesson; items: Lesson[] };
/** 切成：區塊前面沒歸區塊的教材＋各區塊（標題＋底下的教材）；沒內容（教材加照片是 0）的區塊不對外展示、直接隱藏（杜杜龍 2026-11-24，取代「淡化顯示」）。 */
function splitBlocks(course: CourseDetail, shown: (l: Lesson) => boolean): { lead: Lesson[]; blocks: BlockGroup[] } {
  const lead: Lesson[] = [];
  const blocks: BlockGroup[] = [];
  for (const l of course.lessons.filter((x) => x.material)) {
    if (l.full) continue;
    if (l.section) blocks.push({ head: l, items: [] });
    else if (blocks.length) blocks[blocks.length - 1]!.items.push(l);
    else lead.push(l);
  }
  return { lead: lead.filter(shown), blocks: blocks.map((b) => ({ ...b, items: b.items.filter(shown) })).filter((b) => b.items.length > 0 || hasBlockPhotos(b.head)) };
}

/** 區塊標題大列（標題＋副標＋展開箭頭）：課程頁的區塊、中心頁的四個分類共用（杜杜龍 2026-11-24）。active＝綠底。 */
export function ElderBlockHeader({ title, sub, on, active, onPress, tone, badge, subOneLine, titleFit }: { title: string; sub?: string; on: boolean; active?: boolean; onPress: () => void; /** yellow＝公告（與超派公告同一組黃色，杜杜龍 2026-11-24）。 */ tone?: "yellow"; /** 未讀數：大於 0 時用紅色數字氣球暫時取代右邊的箭頭，看過就恢復箭頭。 */ badge?: number; /** 副標只顯示一行，太長用「…」（公告預覽）。 */ subOneLine?: boolean; /** 標題強制一行、太長自動縮小字體（公告標題帶中心／系列名稱）。 */ titleFit?: boolean }) {
  const { c, scheme } = useTheme();
  const hot = on || !!active;
  const yellow = tone === "yellow" ? YELLOW[scheme] : null;
  const bg = yellow ? (hot ? yellow.hotBg : yellow.bg) : hot ? c.accent : c.accentSoft;
  const fg = yellow ? (hot ? yellow.hotFg : yellow.fg) : hot ? c.textOnAccent : c.accentText;
  const n = badge ?? 0;
  return (
    <Pressable accessibilityRole="button" accessibilityState={{ expanded: on }} accessibilityLabel={`${title}${n > 0 ? `，${n} 則未讀` : ""}${sub ? `，${sub}` : ""}，${on ? "點一下收起" : "點一下展開"}`} onPress={onPress} style={[styles.block, { backgroundColor: bg }]}>
      <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
        <AppText variant="headline" numberOfLines={titleFit ? 1 : undefined} adjustsFontSizeToFit={titleFit} minimumFontScale={titleFit ? 0.5 : undefined} style={{ color: fg, fontWeight: "800" }}>
          {title}
        </AppText>
        {sub ? (
          <AppText variant="callout" numberOfLines={subOneLine ? 1 : undefined} ellipsizeMode="tail" style={{ color: fg }}>
            {sub}
          </AppText>
        ) : null}
      </View>
      {n > 0 ? (
        <View style={[styles.badge, { backgroundColor: "#E0382E" }]}>
          <AppText variant="headline" style={{ color: "#FFFFFF", fontWeight: "900" }}>
            {n > 99 ? "99+" : String(n)}
          </AppText>
        </View>
      ) : (
        <Ionicons name={on ? "chevron-up" : "chevron-down"} size={26} color={fg} />
      )}
    </Pressable>
  );
}

/** 公告黃色（與超派公告橫條 broadcast-band.tsx 同一組顏色）；展開時加深。 */
const YELLOW = {
  light: { bg: "#FFD43B", fg: "#5A3B00", hotBg: "#E0A800", hotFg: "#2A1D00" },
  dark: { bg: "#F5C518", fg: "#2A1D00", hotBg: "#C99A00", hotFg: "#1A1200" },
} as const;

const ALBUM = "__album";

/** 連結區塊的來源課程對你鎖住（杜杜龍 2026-11-24）：大鎖頭＋原因（至尊模式版，粗框、大字，不是照抄超派的半透明遮罩）。 */
function ElderLock({ lines }: { lines?: string[] }) {
  const { c } = useTheme();
  return (
    <View accessibilityRole="alert" style={{ flexDirection: "row", alignItems: "center", gap: space.md, padding: space.lg, borderRadius: radius.lg, borderWidth: 4, borderColor: c.border, backgroundColor: c.surfaceMuted }}>
      <Ionicons name="lock-closed" size={40} color={c.textMuted} />
      <View style={{ flex: 1, gap: 4 }}>
        {(lines?.length ? lines : ["目前無法使用"]).map((t, i) => (
          <AppText key={i} variant={i === 0 ? "headline" : "callout"} style={{ fontWeight: i === 0 ? "800" : "600" }}>
            {t}
          </AppText>
        ))}
      </View>
    </View>
  );
}

/** 區塊清單：每個區塊一張大列（標題＋教材數＋展開箭頭），預設全部收起、同一時間只展開一個（與超派模式 BLOCK_BEHAVIOR 一致）。 */
function BlockList({ lead, blocks, playingId, renderRow, albumFocus, openBlock, markBlock }: { albumFocus?: string; /** 從上拉選單點區塊進來：區塊標題加金框高光（杜杜龍 2026-12-08）。 */ markBlock?: string; /** 我的上台點卡進來：這個區塊預設展開（捲動與金色標記在那一列：share-mark.tsx，杜杜龍 2026-12-05）。 */ openBlock?: string; lead: Lesson[]; blocks: BlockGroup[]; playingId: string | null; renderRow: (l: Lesson) => ReactNode }) {
  const { c } = useTheme();
  const [open, setOpen] = useState<string | null>(albumFocus ? ALBUM : openBlock ?? null);
  useEffect(() => {
    if (openBlock) setOpen((o) => o ?? openBlock);
  }, [openBlock]);
  const [albumOpen, setAlbumOpen] = useState<string | null>(albumFocus ?? null); // 相簿裡展開的區塊（杜杜龍 2026-11-24）
  const albumGroups = blocks.filter((b) => !!b.head.photoKey && blockPhotoCount(b.head) > 0);
  const albumTotal = albumGroups.reduce((n, b) => n + blockPhotoCount(b.head), 0);
  useEffect(() => {
    if (open !== ALBUM || !albumOpen || typeof document === "undefined") return;
    const t = setTimeout(() => document.getElementById(`alb-${albumOpen}`)?.scrollIntoView({ behavior: "smooth", block: "start" }), 250);
    return () => clearTimeout(t);
  }, [open, albumOpen]);
  return (
    <>
      {lead.map(renderRow)}
      {blocks.map((b) => {
        const on = open === b.head.id;
        const hasPlaying = b.items.some((l) => l.id === playingId);
        return (
          <View key={b.head.id} nativeID={`blk-${b.head.id}`} style={{ gap: space.sm }}>
            <View style={[markBlockStyle(b.head.id, markBlock), markBlockStyle(b.head.id, markBlock) && { borderRadius: 16, overflow: "hidden" }]}>
              <ElderBlockHeader title={b.head.title} sub={`${b.items.length + blockPhotoCount(b.head)} 項教材`} on={on} active={on || hasPlaying} onPress={() => setOpen(on ? null : b.head.id)} />
            </View>
            {on && b.head.blockLocked ? <ElderLock lines={b.head.lockLines} /> : null}
            {on && hasBlockPhotos(b.head) ? (
              <Pressable accessibilityRole="button" accessibilityLabel={`瀏覽本區照片，共 ${blockPhotoCount(b.head)} 張`} onPress={() => (setAlbumOpen(b.head.id), setOpen(ALBUM))} style={[styles.block, { backgroundColor: c.surfaceMuted, borderWidth: 2, borderColor: c.accent }]}>
                <Ionicons name="images" size={26} color={c.accentText} />
                <AppText variant="headline" style={{ flex: 1, color: c.accentText, fontWeight: "800" }}>
                  瀏覽本區照片
                </AppText>
                <AppText variant="callout" style={{ color: c.accentText }}>{`${blockPhotoCount(b.head)} 張`}</AppText>
              </Pressable>
            ) : null}
            {on && !b.head.blockLocked ? b.items.map(renderRow) : null}
          </View>
        );
      })}
      {albumGroups.length ? (
        <View style={{ gap: space.sm }}>
          <ElderBlockHeader title="相簿" sub={`${albumTotal} 張照片`} on={open === ALBUM} onPress={() => (open === ALBUM ? setOpen(null) : setOpen(ALBUM))} />
          {open === ALBUM
            ? albumGroups.map((g) => (
                <View key={g.head.id} nativeID={`alb-${g.head.id}`} style={{ gap: space.sm }}>
                  <ElderBlockHeader title={g.head.title} sub={`${blockPhotoCount(g.head)} 張`} on={albumOpen === g.head.id} onPress={() => setAlbumOpen(albumOpen === g.head.id ? null : g.head.id)} />
                  {albumOpen === g.head.id ? (
                    g.head.blockLocked ? (
                      // 沒有權限：預覽縮圖淡化顯示，上面一張大鎖頭＋原因（至尊版）。
                      <View style={{ gap: space.sm }}>
                        <ElderLock lines={g.head.lockLines} />
                        <View pointerEvents="none" style={{ opacity: 0.45 }}>
                          <BlockPhotos head={g.head} />
                        </View>
                      </View>
                    ) : (
                      <BlockPhotos head={g.head} />
                    )
                  ) : null}
                </View>
              ))
            : null}
        </View>
      ) : null}
    </>
  );
}

/** 其他教材若是外部連結／下載檔案，點下去開連結或下載（和超派模式的教材列一樣），不是播放。 */
function openMaterial(l: Lesson): boolean {
  if (!l.linkType || l.full || !l.linkUrl) return false;
  trackFeature("open_material");
  if (isDownloadUrl(l.linkUrl)) void downloadMaterial(l.linkUrl);
  else void Linking.openURL(l.linkUrl).catch(() => flashText("無法開啟連結"));
  return true;
}

/**
 * 至尊模式的課程頁（杜杜龍 2026-11-24，B 方案；課程頁採方案 2）：上方兩個大分頁「上課／介紹」。
 * 上課＝下一課排第一、最顯眼（正在播放的那一課優先），接著其他還沒上的，已上完的放最後（淡色）；整列都能點。
 * 介紹＝封面（EDM）、課程名稱、主講人、堂數與時間、費用、報名按鈕。沒有「唸給我聽」（教材本身都是影音）。
 * 播放中：播放器固定在分頁上方，兩頁都看得到。沒有編輯、留言板、加入我的最愛。
 */
export function ElderCourse({
  course,
  player,
  hideCover,
  cover,
  announce,
  playingId,
  onPlay,
  action,
  notice,
  message,
  locked,
  lockedLines,
  albumFocus,
  openBlock,
  markLesson,
}: {
  /** 我的上台：標成金色的那一堂（share-mark.tsx，杜杜龍 2026-12-05 只標那一列）。 */
  markLesson?: string;
  /** 從搜尋的「場景」結果進來：直接展開相簿的這個區塊（杜杜龍 2026-11-24）。 */
  albumFocus?: string;
  openBlock?: string;
  course: CourseDetail;
  /** 播放器（還沒播放為 null）。 */
  player: ReactNode;
  /** 迷你播放器／小圓圖播放中：不顯示封面與封面圓球（杜杜龍 2026-11-25）。 */
  hideCover?: boolean;
  /** 介紹頁的封面（EDM）。 */
  cover: ReactNode;
  /** 主辦中心與所屬系列的公告（介紹頁最上面；和超派模式課程頁同一條）。 */
  announce?: ReactNode;
  playingId: string | null;
  onPlay: (id: string) => void;
  /** 報名／審核中按鈕（沒有為 null）。 */
  action: ReactNode;
  /** 不能報名時的說明（費用未公布、獎銜不符…）。 */
  notice: ReactNode;
  /** 報名結果、播放錯誤等訊息。 */
  message: ReactNode;
  locked: boolean;
  lockedLines: string[];
}) {
  const { c } = useTheme();
  const bw = useBorderW(2);
  const [tab, setTab] = useState<"learn" | "intro" | "download" | "comments">(locked ? "intro" : "learn");
  // 留言（杜杜龍 2026-12-15 至尊同步）：和超派課程頁同一個留言板，放在自己的大分頁裡；草稿課程沒有留言板。
  const hasComments = useFeature("comments") && course.status !== "draft";
  const viewCourse = withoutDownloads(course); // 附件只放在「附件」標籤，「上課」不列（杜杜龍 2026-12-12，取消 12-10 的原地顯示）
  const items = elderItems(viewCourse);
  const can = (l: Lesson) => !l.locked && (l.ready || !!l.linkUrl);
  const current = items.find((l) => l.id === playingId);
  const next = current ?? items.find((l) => can(l) && !l.completed) ?? null;
  const rest = items.filter((l) => l !== next);

  const fullRows = elderFull(viewCourse);
  const downloads = downloadItems(course); // 「附件」標籤（杜杜龍 2026-11-26，與超派模式共用 download-tab.tsx 的規則）：影片以外的檔案／連結
  const extraRows = course.lessons.filter(hasExtras).flatMap((l) => l.extras!.map((x) => ({ l, x }))); // 教材的附件（杜杜龍 2026-12-10）
  const hasFiles = downloads.length > 0 || extraRows.length > 0;
  // 區塊（清單卡的「區塊 > 教材」，杜杜龍 2026-11-24：至尊模式也要顯示、預設收起）：區塊底下的教材＝排在它後面、下一個區塊之前；超派模式 `lesson-list.tsx` 同一規則。
  // 套裝課程（區塊裡放的是「章節」而不是教材，例如系統複製：第一堂～第六堂）：和超派模式課程頁同一規則（[id].tsx 的 pkgBlocks），
  // 從第一個區塊起，放進區塊的章節當成教材列；否則區塊清單是空的、整頁一片空白（杜杜龍 2026-12-06 回報至尊模式看不到內容）。
  const nonFull = viewCourse.lessons.filter((l) => !l.full);
  const firstSec = !course.isList ? nonFull.findIndex((l) => l.section) : -1;
  const inBlockChapters = new Set(firstSec >= 0 ? nonFull.slice(firstSec).filter((l) => !l.material).map((l) => l.id) : []);
  const blockCourse: CourseDetail = firstSec >= 0 ? { ...viewCourse, lessons: viewCourse.lessons.filter((l) => l.material || inBlockChapters.has(l.id)).map((l) => (inBlockChapters.has(l.id) ? { ...l, material: true } : l)) } : viewCourse;
  const blockMode = blockCourse.lessons.some((l) => l.section);
  // 有區塊時教材已經都列在區塊清單裡（區塊前面的教材＋各區塊），不再另列「其他教材」，避免同一個教材出現兩次（杜杜龍 2026-12-10）。
  const extras = blockMode ? [] : elderExtras(viewCourse);
  const blocks = splitBlocks(blockCourse, (l) => l.ready || !!l.linkUrl);
  const ordered = [...(next ? [next] : []), ...rest.filter((l) => !l.completed), ...rest.filter((l) => l.completed)];
  const word = items.some((l) => !l.material) ? "課" : "部";
  const fee = course.isList ? null : course.priceTba ? "費用尚未公布" : course.free || course.freeNow || course.watchFree ? "免費" : course.priceTwd ? `免費報名（原價 ${course.priceTwd.toLocaleString()} 元，要審核）` : "免費報名（要審核）";
  const date = course.eventStart ? (course.eventEnd && course.eventEnd !== course.eventStart ? `${course.eventStart} ～ ${course.eventEnd}` : course.eventStart) : null;
  const teacher = [course.speakerTitle, course.speaker].filter(Boolean).join(" "); // 第一個有填主講人的教材（課程卡已沒有自己的主講人欄位）
  return (
    <View style={{ flex: 1 }}>
      {/* 播放器／封面跟著頁面一起上下捲動，不縮小、不釘住（杜杜龍 2026-12-06 永久）。 */}
      <Screen header={false} footer={tab === "intro" ? action : null} lead={player ?? (hideCover ? undefined : cover)}>
        {/* 課程卡首頁（杜杜龍 2026-11-24：與中心卡統一）：最上面封面（含訂閱鈕、點閱數；正在播放時上方已是播放器，不再放封面）→ 公告黃色區塊 → 上課／介紹。 */}
        {announce}
        <View style={[styles.tabs, { backgroundColor: c.surfaceMuted }]} accessibilityRole="tablist">
          {(
            [
              { key: "learn", label: "上課", icon: "play" },
              ...(hasFiles ? ([{ key: "download", label: DOWNLOAD_TAB.label, icon: "download" }] as const) : []),
              { key: "intro", label: "介紹", icon: "book" },
              ...(hasComments ? ([{ key: "comments", label: "留言", icon: "chatbubble" }] as const) : []),
            ] as const
          ).map((t, _i, all) => {
            const on = tab === t.key;
            return (
              <Pressable key={t.key} accessibilityRole="tab" accessibilityState={{ selected: on }} onPress={() => setTab(t.key)} style={[styles.tab, all.length >= 4 ? styles.tabStack : null, on && { backgroundColor: c.accent }]}>
                <Ionicons name={t.icon} size={22} color={on ? c.textOnAccent : c.textMuted} />
                <AppText variant="headline" style={{ color: on ? c.textOnAccent : c.textMuted }}>
                  {t.label}
                </AppText>
              </Pressable>
            );
          })}
        </View>
        {message}
        {tab === "comments" && hasComments ? (
          <CommentBoard courseId={course.id} playing={current ? { id: current.id, title: current.title } : null} />
        ) : tab === "download" && hasFiles ? (
          <>
            {downloads.map((l) => <LessonRow key={l.id} showDate={course.showLessonDates} lesson={l} highlight={false} playing={false} hideExtras onPress={() => (l.locked ? setTab("intro") : can(l) ? (openMaterial(l) ? undefined : onPlay(l.id)) : undefined)} />)}
            {extraRows.map(({ l, x }) => <ElderExtraRow key={x.id} lessonTitle={l.title} extra={x} />)}
          </>
        ) : tab === "learn" || tab === "download" ? (
          <>
            {!items.length && !blocks.lead.length && !blocks.blocks.length ? <NoticeBox text="課程內容準備中，敬請期待。" /> : null}
            {locked ? (
              <Pressable accessibilityRole="button" onPress={() => setTab("intro")} style={[styles.lockBox, { backgroundColor: c.warningSoft, borderColor: c.warning, borderWidth: bw }]}>
                <Ionicons name="lock-closed" size={28} color={c.warning} />
                <View style={{ flex: 1 }}>
                  {lockedLines.map((t) => (
                    <AppText key={t} variant="headline" style={{ color: c.warning }}>
                      {t}
                    </AppText>
                  ))}
                  <AppText tone="muted">按這裡看介紹與報名</AppText>
                </View>
              </Pressable>
            ) : null}
            {blockMode ? (
              <BlockList
                albumFocus={albumFocus}
                openBlock={openBlock}
                markBlock={markLesson ? undefined : openBlock}
                lead={blocks.lead}
                blocks={blocks.blocks}
                playingId={playingId}
                renderRow={(l) => markRow(l.id, markLesson, <LessonRow key={l.id} showDate={course.showLessonDates} lesson={l} highlight={false} playing={l.id === playingId} onPress={() => (can(l) ? (openMaterial(l) ? undefined : onPlay(l.id)) : l.locked ? setTab("intro") : undefined)} />)}
              />
            ) : null}
            {(blockMode ? ordered.filter((l) => !inBlockChapters.has(l.id) && !l.material) : ordered).map((l) => (
              markRow(l.id, markLesson, <LessonRow key={l.id} showDate={course.showLessonDates} lesson={l} highlight={l === next} playing={l.id === playingId} onPress={() => (can(l) ? (openMaterial(l) ? undefined : onPlay(l.id)) : l.locked ? setTab("intro") : undefined)} />)
            ))}
            {fullRows.map((l) => (
              markRow(l.id, markLesson, <LessonRow key={l.id} showDate={course.showLessonDates} lesson={l} highlight={false} playing={l.id === playingId} onPress={() => (l.locked ? setTab("intro") : can(l) ? onPlay(l.id) : undefined)} />)
            ))}
            {extras.length ? (
              <>
                <AppText variant="title" accessibilityRole="header" style={{ marginTop: space.md }}>
                  其他教材
                </AppText>
                {extras.map((l) => (
                  markRow(l.id, markLesson, <LessonRow key={l.id} showDate={course.showLessonDates} lesson={l} highlight={false} playing={l.id === playingId} onPress={() => (l.locked ? setTab("intro") : can(l) ? (openMaterial(l) ? undefined : onPlay(l.id)) : undefined)} />)
                ))}
              </>
            ) : null}
          </>
        ) : (
          <>
            {/* 完整的教材卡名稱（杜杜龍 2026-11-25：上方標題列會被截成「逸新 atmosp…」，介紹頁要顯示完整名稱；不限行數、不縮略） */}
            <AppText variant="title" accessibilityRole="header">{course.title}</AppText>
            <View style={[styles.info, { backgroundColor: c.surface, borderColor: c.border, borderWidth: bw }]}>
              {teacher ? <InfoLine icon="person" text={`主講：${teacher}`} /> : null}
              {items.length ? <InfoLine icon="list" text={`${items.length} ${word}${course.totalMinutes ? `・約 ${minutesText(Math.round(course.totalMinutes))}` : ""}`} /> : null}
              {date ? <InfoLine icon="calendar" text={date} /> : null}
              {!course.isList && !course.locationNone && (course.isOnline || course.location) ? <InfoLine icon="location" text={course.isOnline ? "線上課程" : course.location} /> : null}
              {course.hostCenter ? <InfoLine icon="business" text={centerTitle(course.hostCenter)} /> : null}
              {fee ? <InfoLine icon="pricetag" text={`費用：${fee}`} /> : null}
              {course.enrollment === "opened" ? <InfoLine icon="checkmark-circle" text="你已報名，可以上課了" strong /> : null}
            </View>
            {notice}
            {course.enrollment === "opened" && items.some(can) ? (
              <Pressable accessibilityRole="button" onPress={() => setTab("learn")} style={[styles.go, { backgroundColor: c.accent }]}>
                <Ionicons name="play" size={26} color={c.textOnAccent} />
                <AppText variant="title" style={{ color: c.textOnAccent }}>
                  去上課
                </AppText>
              </Pressable>
            ) : null}
          </>
        )}
      </Screen>
    </View>
  );
}

function InfoLine({ icon, text, strong }: { icon: "person" | "list" | "calendar" | "location" | "business" | "pricetag" | "checkmark-circle"; text: string; strong?: boolean }) {
  const { c } = useTheme();
  return (
    <View style={styles.infoLine}>
      <Ionicons name={icon} size={22} color={c.accent} />
      <AppText style={[{ flex: 1 }, strong && { color: c.accentText, fontWeight: "700" }]}>{text}</AppText>
    </View>
  );
}

/**
 * 一課一列（杜杜龍 2026-11-25：不再是圓角矩形卡，改成跟首頁搜尋結果一樣的清單列——底線分隔）：
 * 正在播放的整列換成綠底白字、右側播放圖示有動畫（NowPlayingIcon）；下一課淡綠底；已上完的淡色打勾；鎖住的顯示鎖頭。
 * 第二行：時間長度，右邊接日期（同一種文字格式，杜杜龍 2026-11-25）。
 */
/** 至尊模式「附件」標籤的一個附件（杜杜龍 2026-12-10）：大圖示＋附件名稱＋屬於哪個教材，按一下下載或開新視窗。 */
function ElderExtraRow({ lessonTitle, extra }: { lessonTitle: string; extra: NonNullable<Lesson["extras"]>[number] }) {
  const { c } = useTheme();
  const circle = Math.round(44 * UI_SCALE);
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={`附件：${extra.name}，${extra.kind === "file" ? "按一下下載" : "按一下開啟"}`} onPress={() => openExtra(extra)} style={({ pressed }) => [styles.row, { borderBottomColor: c.border }, pressed && { opacity: 0.8 }]}>
      <View style={{ width: circle, height: circle, alignItems: "center", justifyContent: "center" }}>
        <BrandIcon type={extra.type} fallback={TYPE_INFO[extra.type].icon as never} size={36} official />
      </View>
      <View style={{ flex: 1, gap: 2 }}>
        <AppText variant="headline">{extra.name}</AppText>
        {/* 來源前面加迴紋針、不加「」、強制一行（杜杜龍 2026-12-10）。 */}
        <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
          <ExtraSourceClip size={18} />
          <AppText variant="callout" tone="muted" numberOfLines={1} style={{ flexShrink: 1 }}>{lessonTitle}</AppText>
        </View>
      </View>
    </Pressable>
  );
}

function LessonRow({ lesson: l, showDate, highlight, playing, onPress, hideExtras }: { showDate?: boolean; lesson: Lesson; highlight: boolean; playing: boolean; onPress: () => void; /** 不顯示附件小圖示（「附件」標籤裡附件已各自一列）。 */ hideExtras?: boolean }) {
  const { c } = useTheme();
  const circle = Math.round(44 * UI_SCALE);
  const link = !!l.linkType && !l.full && !!l.linkUrl;
  const status = !l.ready && !link ? "敬請期待" : l.locked ? "報名後才能看" : link ? (isDownloadUrl(l.linkUrl!) ? ["按一下下載", sizeText(l.fileBytes)].filter(Boolean).join("・") : "按一下開啟") : playing ? "播放中" : l.minutes ? `${Math.max(1, Math.round(l.minutes))} 分鐘` : null;
  const date = showDate && l.eventDate ? eventDays(l.eventDate, null) : null;
  const on = playing; // 正在播放＝整列變色
  // 分享者：只顯示姓名（不帶獎銜、職稱），多位用 & 連起來，太長自動換行完整顯示（杜杜龍 2026-12-07）。
  const names = [l.sharer, ...(l.extraSharers ?? []).map((x) => x.name)].map((x) => (x ?? "").trim()).filter(Boolean).join("&");
  const fg = on ? c.textOnAccent : c.text;
  const sub = on ? c.textOnAccent : c.textMuted;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${l.full ? "" : `第 ${l.position} ${l.material ? "部" : "課"}：`}${l.title}${[l.sharer, ...(l.extraSharers ?? []).map((x) => x.name)].filter(Boolean).join("&") ? `，${[l.sharer, ...(l.extraSharers ?? []).map((x) => x.name)].filter(Boolean).join("&")}` : ""}${l.completed && !l.locked ? "，已上完" : ""}${status ? `，${status}` : ""}${date ? `，${date}` : ""}`}
      onPress={onPress}
      style={({ pressed }) => [
        styles.row,
        { borderBottomColor: c.border },
        on ? { backgroundColor: c.accent } : highlight ? { backgroundColor: c.accentSoft } : null,
        l.completed && !l.locked && !on && { opacity: 0.6 },
        pressed && { opacity: 0.8 },
      ]}
    >
      {SHARER_FACE_LEAD && l.sharerFace ? (
        // 有分享者大頭照（杜杜龍 2026-12-09：至尊模式也套同一個頭像模組 LeadIcon／PersonAvatar，多張自動輪播）：右下角小徽章＝看完綠勾勾、完整版小箱子。
        <View style={{ width: circle, height: circle, alignItems: "center", justifyContent: "center" }}>
          <LeadIcon lesson={l} color={c.accent} faceSize={circle} />
          <LeadMarks kinds={l.full || l.fullMark ? ["full"] : []} color={c.accent} done={!!l.completed && !l.locked} />
        </View>
      ) : (
      <View style={[styles.num, { width: circle, height: circle, backgroundColor: on ? c.textOnAccent : c.accentSoft }]}>
        {l.completed && !l.locked /* 沒解鎖就不算看完（杜杜龍 2026-12-08） */ ? <Ionicons name="checkmark" size={24} color={c.accent} /> : l.full ? <Ionicons name={FULL_ICON} size={22} color={c.accent} /> : <AppText variant="headline" style={{ color: c.accent }}>{String(l.position)}</AppText>}
      </View>
      )}
      <View style={{ flex: 1, gap: 2 }}>
        <AppText variant="headline" style={{ color: fg }}>
          {l.title}
          {names ? <AppText variant="headline" style={{ color: sub, fontWeight: "400" }}>{` ${names}`}</AppText> : null}
        </AppText>
        {status || date ? (
          <View style={{ flexDirection: "row", flexWrap: "wrap", columnGap: space.md }}>
            {status ? <AppText variant="callout" style={{ color: sub }}>{status}</AppText> : null}
            {date ? <AppText variant="callout" style={{ color: sub }}>{date}</AppText> : null}
          </View>
        ) : null}
        {hideExtras ? null : <ExtraIcons lesson={l} />}
      </View>
      {l.locked ? (
        <Ionicons name="lock-closed" size={26} color={on ? c.textOnAccent : c.textMuted} />
      ) : on ? (
        <NowPlayingIcon size={38} lessonId={l.id} color={c.textOnAccent} />
      ) : l.ready || link ? (
        <Ionicons name={link ? (isDownloadUrl(l.linkUrl!) ? "download-outline" : "open-outline") : "play"} size={26} color={c.accent} />
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  tabs: { flexDirection: "row", borderRadius: radius.lg + 4, padding: 6, gap: 6 },
  // 四個分頁（有附件又有留言）時圖示放在字的上面，字放大後才不會擠在一起。
  tabStack: { flexDirection: "column", gap: 2, minHeight: 76, paddingVertical: 6 },
  tab: { flex: 1, minHeight: 60, borderRadius: radius.lg, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8 },
  row: { flexDirection: "row", alignItems: "center", gap: space.md, borderBottomWidth: 1, paddingHorizontal: space.sm, paddingVertical: space.md, minHeight: 76 },
  num: { borderRadius: 999, alignItems: "center", justifyContent: "center" },
  badge: { minWidth: 40, height: 40, borderRadius: 20, paddingHorizontal: 8, marginRight: 6, alignItems: "center", justifyContent: "center" },
  block: { flexDirection: "row", alignItems: "center", gap: 2, borderRadius: radius.lg + 4, paddingLeft: space.md, paddingRight: space.xs, paddingVertical: space.md, minHeight: 76 },
  lockBox: { flexDirection: "row", alignItems: "center", gap: space.md, borderWidth: 2, borderRadius: radius.lg, padding: space.md },
  info: { borderWidth: 2, borderRadius: radius.lg + 4, padding: space.md, gap: space.sm },
  infoLine: { flexDirection: "row", alignItems: "flex-start", gap: space.sm },
  go: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: space.sm, minHeight: 76, borderRadius: radius.lg + 4 },
});
