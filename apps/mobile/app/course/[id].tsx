import { UploadSheet } from "@/features/uploads/add-fab";
import { Redirect, router, useLocalSearchParams } from "expo-router";
import { showUrlAlias } from "@/lib/url-alias";
import { blockOfLesson, useScrollToMark } from "@/features/courses/share-mark";
import { captureAnchor, restoreAnchor } from "@/features/courses/scroll-anchor";
import { useEffect, useRef, useState } from "react";
import { Platform, Pressable, StyleSheet, Text, View } from "react-native";
import { BlurredContain, StageFrame } from "@/ui/stage-frame";
import { api, HQ_UNIT, resolveUrl, type CourseDetail, type Lesson, type Order } from "@/api/client";
import { courseShareParts } from "@/lib/share";
import { CommentBoard, scrollToComments } from "@/features/comments/comment-board";
import { confirmAsk, confirmSheet , confirmDanger } from "@/features/confirm";
import { InviteJoin } from "@/features/courses/invite-join";
import { BroadcastZone } from "@/features/broadcast/broadcast-zone";
import { EdmStage } from "@/features/courses/edm-viewer";
import { useCoverStats } from "@/features/courses/cover-stats";
import { ChapterList, FullVersionList, type GridEdit } from "@/features/courses/lesson-list";
import { engine } from "@/features/player/engine";
import { usePlayer } from "@/features/player/use-player";
import { useLessonSession } from "@/features/player/use-lesson-session";
import { BlockEditList, BlockFootButtons, ThumbBlockTools, ThumbRowTools, BlockPhotosSheet, CoverSheet, EditLessonRows, LessonSheet, MoveToBlockSheet, DeleteBlockSheet, NewLessonSheet, NewMaterialSheet, PickMaterialsSheet, preloadCourseEditor, SectionList, SectionSheet, SectionTitleSheet, YoutubeLengthFix } from "@/features/admin-parts";
import type { SectionKey } from "@/features/course-edit/course-sections";
import { AddMaterialFab } from "@/features/course-edit/add-material-fab";
import { NewCourseSheet } from "@/features/admin-parts";
import { BroadcastComposer } from "@/features/broadcast/broadcast-composer";
import { canCreateCourse, isSuperAdmin } from "@/lib/roles";
import { Check } from "@/ui/check";
import { CollapseToggle } from "@/ui/collapse-toggle";
import { PageHeader } from "@/features/page-header";
import { centerTitle } from "@/features/format";
import { useSeriesSettings } from "@/features/courses/series-settings";
import { albumTotal } from "@/features/courses/block-album";
import { LessonStage } from "@/features/player/lesson-stage";
import { stopFile, useFileStageHost } from "@/features/file-play/store";
import { FileStagePlayer } from "@/features/file-play/file-stage-player";
import { flashText } from "@/ui/flash-notice";
import { setStayMini, useStayMini } from "@/features/player/stay-mini";
import { AMWAY_TAB, DOWNLOAD_TAB, DownloadList, hasAmwayTab, hasExtras, hasFileTab, isAmwayItem, isDownloadItem, isFileItem, VIEW_TAB_LABEL, withoutDownloads } from "@/features/courses/download-tab";
import { ElderCourse } from "@/features/elder/elder-course";
import { ElderBroadcastBox } from "@/features/elder/elder-broadcast";
import { useModeProfile } from "@/lib/app-mode";
import { useApi, useSession } from "@/state/session";
import { useLayout } from "@/theme/layout";
import { useTheme } from "@/theme/theme";
import { minTouch, radius, space } from "@/theme/tokens";
import { StageWidth } from "@/ui/stage-frame";
import { courseInvitePath, coursePath } from "@/lib/course-path";
import { AppText, Button, Card, LoginPrompt, ErrorView, ListRow, LoadingView, LockMask, NoticeBox, Screen, Section, SegmentTabs, TopBarButton, SpecialRulesBanner } from "@/ui";
import { courseSpecialRules } from "@/features/special-rules";

type Mode = "view" | "edit" | "preview";

const isWeb = Platform.OS === "web";

/**
 * 課程介紹頁：上方只有 EDM（可上下拖曳、點一下放大），下面不再放任何課程說明文字，
 * 只有報名按鈕（依狀態）與課程章節。標題在上方導覽列。
 * 點章節＝原地播放（杜杜龍 2026-11-16）：上方的 EDM 換成播放器（同一個位置），章節清單不動；網址的 ?lesson=章節編號 記住播放哪一堂，舊的 /learn/… 網址會轉到這裡。
 */
export default function CourseRoute() {
  const params = useLocalSearchParams<{ id: string; edit?: string; lesson?: string; block?: string; b?: string; mark?: string; album?: string }>();
  // /course/流水號（沒有系列／中心網址的課程，杜杜龍 2026-12-07）：先換成課程編號再顯示；原本的 /course/亂數編號照常開。
  if (/^\d{1,9}$/.test(params.id)) return <CourseByNo no={params.id} params={params} />;
  return <CourseDetailScreen id={params.id} edit={params.edit} lesson={params.lesson} block={params.block} blockNo={params.b} mark={params.mark} album={params.album} chapter={chapterFromParams(params)} />;
}

function CourseByNo({ no, params }: { no: string; params: { edit?: string; lesson?: string; block?: string; b?: string; mark?: string; album?: string } }) {
  const r = useApi<{ courseId: string }>(`/course-no/${no}`);
  if (r.loading && !r.data) return <LoadingView />;
  if (!r.data) return <ErrorView message="找不到這門課程" onRetry={r.reload} />;
  return <CourseDetailScreen id={r.data.courseId} edit={params.edit} lesson={params.lesson} block={params.block} blockNo={params.b} mark={params.mark} album={params.album} chapter={chapterFromParams(params)} />;
}

/** 課程介紹頁本體（/course/編號 與課程專屬網址 /系列或中心縮寫/編號 共用）。 */
/** 網址 ?2（只有數字、沒有值的參數）＝第 2 章；回傳章節編號。 */
export function chapterFromParams(params: Record<string, unknown>): number | undefined {
  const k = Object.keys(params).find((x) => /^\d{1,3}$/.test(x));
  return k ? Number(k) : undefined;
}

export function CourseDetailScreen({ id, edit, lesson, chapter, block: blockParam, blockNo, mark: markParam, album }: { id: string; edit?: string; lesson?: string; chapter?: number; block?: string; /** 網址 ?b=數字：區塊的永久編號（杜杜龍 2026-12-12）。 */ blockNo?: string; /** 我的上台：標成金色並捲到的那一堂（share-mark.tsx）。 */ mark?: string; album?: string }) {
  const { member, ready, invalidate } = useSession();
  // 留言附上的影片按「前往」（杜杜龍 2026-12-10）：不換頁，同一頁標記那一堂（金框高光）、展開它的區塊並捲過去；n＝第幾次跳（同一堂再按一次也會重新捲）。
  const [jump, setJump] = useState<{ id: string; block?: string; n: number } | null>(null);
  const mark = jump?.id ?? markParam;
  const { c } = useTheme();
  // 至尊模式（杜杜龍 2026-11-24）：沒有管理員編輯模式，版面改成 ElderCourse（上課／介紹兩頁）。
  const profile = useModeProfile();
  const elder = profile.coursePage === "twoTabs";
  const seriesSettings = useSeriesSettings();
  const lay = useLayout();
  const { data, error, loading, reload } = useApi<CourseDetail>(`/courses/${id}`);
  // 網址 ?b=數字＝永久編號那個區塊（排序改變不會變；杜杜龍 2026-12-12）；舊網址 ?block=區塊id 照樣有效。資料載入後才找得到。
  const block = blockParam ?? (blockNo && data ? data.lessons.find((l) => l.section && l.blockNo === Number(blockNo))?.id : undefined);
  useScrollToMark(mark, jump ? jump.block : block, jump?.n); // 我的上台點卡進來：捲到那一列（沒有 mark 時捲到區塊）
  // 剛儲存回來的最新資料（重新載入完成前先用它，避免下一次儲存誤判「別人剛改過」）。
  const [saved, setSaved] = useState<CourseDetail | null>(null);
  const base = saved && saved.id === data?.id && (saved.admin?.updatedAt ?? "") > (data?.admin?.updatedAt ?? "") ? saved : data;
  // 章節排序、複製要「瞬間」有反應（杜杜龍 2026-11-17）：先在畫面上直接改，伺服器在背景處理，處理完再用正式資料換回來。
  // 點閱（杜杜龍 2026-11-17）：每進入／重新整理一次課程頁就 +1，算進主辦中心與所屬系列的封面點閱（訪客也算）。
  // 封面的訂閱鈕與點閱次數只放在中心卡、清單卡、系列卡（杜杜龍 2026-11-19：課程卡不顯示）；課程頁載入仍照舊把點閱算進主辦中心與所屬系列。
  // 封面的訂閱鈕與點閱次數：統一用封面統計模組（進入頁面時點閱 +1，算進主辦中心、所屬系列與這門課自己的封面）。
  const stats = useCoverStats("course", data?.id ?? null, `/course/${id}`, data?.isList ? "清單" : "課程");
  // 教材區右上角「縮圖／詳細列表」切換：每次進入課程卡頁一律從「縮圖」開始（杜杜龍 2026-11-21，不再記住上次的選擇）；區塊預設全部收起。
  const openBlocks = useRef<string[]>(block ? [block] : []); // 目前展開的區塊（瀏覽／編輯切換時沿用）
  const blockSeen = useRef(blockParam);
  if (block && blockSeen.current !== block) {
    blockSeen.current = block; // ?b=數字 等資料載入後才知道是哪個區塊：那時再把它設成展開
    openBlocks.current = [block];
  }
  const foldTrack = useRef<Record<string, boolean>>({}); // 瀏覽「列表」各區塊目前展開／收起（切到編輯模式時照做）
  const foldInit = useRef<Record<string, boolean> | undefined>(undefined); // 從編輯模式切回來時，「列表」各區塊照編輯模式展開／收起
  const [listLayout, setListLayout] = useState<"thumb" | "detail" | "album" | "download" | "amway">(album ? "album" : "detail"); // 從搜尋的「場景」結果進來＝直接開相簿（杜杜龍 2026-11-24）
  const [albumOpen, setAlbumOpen] = useState<string | null>(album ?? null); // 相簿分頁自動展開的區塊（「瀏覽本區照片」跳過來，杜杜龍 2026-11-24）
  // 「列表」和「縮圖」的區塊展開／收起同步（杜杜龍 2026-12-10「列表 VS 縮圖的欄位展開或收起狀態，兩邊是同步的」）：
  // 列表→縮圖：縮圖展開列表裡第一個展開的區塊（縮圖一次只能展開一個）；列表全部收起＝縮圖也全部收起。
  // 縮圖→列表：列表只展開縮圖展開的那一個，其他收起；縮圖沒展開＝列表全部收起。縮圖裡沒動過＝列表照原本的樣子（例如原本展開好幾個）。
  const foldGen = useRef(0); // 切回「列表」時換一個新的清單，讓新的展開狀態生效
  const foldSynced = useRef(false); // 切換過分頁後，縮圖不再自動展開分享網址指定的區塊（照列表的狀態）
  const thumbEntry = useRef<{ id: string | null; detail: Record<string, boolean> } | null>(null);
  const pickLayout = (v: "thumb" | "detail" | "album" | "download" | "amway") => {
    const isHead = (id: string) => blockHeads.some((h) => h.id === id);
    // 「附件」分頁和「列表」一樣是綠色標題列，共用同一份展開狀態 foldTrack（杜杜龍 2026-12-11 回報：列表展開、附件卻收起）。
    const listLike = (x: string) => x === "detail" || x === "download" || x === "amway"; // 「安麗行動大學」分頁也是綠色標題列（杜杜龍 2026-12-11）
    if (listLike(listLayout) && listLike(v) && listLayout !== v) {
      foldInit.current = { ...foldTrack.current };
      foldGen.current++;
      foldSynced.current = true;
    } else if ((listLayout === "download" || listLayout === "amway") && v === "thumb") {
      const first = blockHeads.find((h) => foldTrack.current[h.id])?.id ?? null;
      openBlocks.current = first ? [first] : [];
      thumbEntry.current = { id: first, detail: { ...foldTrack.current } };
      foldSynced.current = true;
    } else if (listLayout === "thumb" && (v === "download" || v === "amway")) {
      const cur = openBlocks.current.find(isHead) ?? null;
      const e = thumbEntry.current;
      foldInit.current = e && e.id === cur ? { ...e.detail } : Object.fromEntries(blockHeads.map((h) => [h.id, h.id === cur]));
      foldTrack.current = { ...foldInit.current };
      foldGen.current++;
      foldSynced.current = true;
      thumbEntry.current = null;
    } else if (listLayout === "detail" && v === "thumb") {
      const first = blockHeads.find((h) => foldTrack.current[h.id])?.id ?? null;
      openBlocks.current = first ? [first] : [];
      thumbEntry.current = { id: first, detail: { ...foldTrack.current } };
      foldSynced.current = true;
    } else if (listLayout === "thumb" && v === "detail") {
      const cur = openBlocks.current.find(isHead) ?? null;
      const e = thumbEntry.current;
      foldInit.current = e && e.id === cur ? { ...e.detail } : Object.fromEntries(blockHeads.map((h) => [h.id, h.id === cur]));
      foldTrack.current = { ...foldInit.current };
      foldGen.current++;
      foldSynced.current = true;
      thumbEntry.current = null;
    }
    setListLayout(v);
    if (v !== "album") setAlbumOpen(null);
  };
  const [opt, setOpt] = useState<Lesson[] | null>(null);
  const pendingOps = useRef(0);
  const tmpIds = useRef<Record<string, string>>({}); // 剛複製的教材先用暫時編號顯示；伺服器建好後換成真正編號，排在後面的「移動」請求才找得到它
  const opQueue = useRef<Promise<unknown>>(Promise.resolve());
  const course = base && opt ? { ...base, lessons: opt } : base;
  useEffect(() => {
    if (!pendingOps.current) setOpt(null);
  }, [data]);
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<{ tone: "danger" | "success"; text: string } | null>(null);
  // 原地編輯：有權限的人在工具列按「編輯」進入；可「預覽」切回學員看到的樣子。
  const manages = profile.features.adminEdit && !!(course?.can?.edit || course?.can?.remove || course?.can?.restore);
  const [mode, setMode] = useState<Mode>("view");
  useEffect(() => {
    if (edit === "1" && manages) setMode("edit");
  }, [edit, manages]);
  const editing = manages && mode === "edit";
  // 網址列＝分享選單給的規則網址（杜杜龍 2026-11-17）：有專屬網址的課程，網頁版把瀏覽器網址換成「/中心縮寫/英譯主講人-1」（重新整理仍回到這一頁）。
  const shortPath = course ? coursePath(course).slice(1) : null; // 網址列＝這堂課唯一的網址（系列/編號、中心/編號、course/流水號）
  useEffect(() => {
    if (Platform.OS !== "web" || !shortPath || typeof window === "undefined") return;
    const t = setTimeout(() => {
      if (window.location.pathname !== `/${shortPath}`) showUrlAlias(`/${shortPath}${window.location.search}`); // 不可直接 replaceState：導覽套件會在「上一頁」事件後重設紀錄（lib/url-alias.ts）
    }, 60);
    return () => clearTimeout(t);
  }, [shortPath, lesson, id]);
  const hasBlocks = course?.lessons.some((l) => l.section) ?? false; // 已有區塊就隱藏最上方的「新增教材」，改從各區塊裡新增（杜杜龍 2026-12-04）
  const [sheet, setSheet] = useState<SectionKey | "art" | "newLesson" | "newMaterial" | "newSection" | null>(null);
  const [moveTarget, setMoveTarget] = useState<Lesson | null>(null); // 要移到其他區塊的教材
  const [delBlock, setDelBlock] = useState<Lesson | null>(null); // 要刪除、裡面還有教材的區塊（先選怎麼處理教材）
  const [settingsOpen, setSettingsOpen] = useState(false); // 編輯模式的「設定」預設收起
  useEffect(() => {
    if (!editing) setSettingsOpen(false);
  }, [editing]);
  const [pickBlock, setPickBlock] = useState<string | null>(null); // 「移動教材」要移進哪個區塊
  const [photoBlock, setPhotoBlock] = useState<Lesson | null>(null); // 「新增照片」的區塊（杜杜龍 2026-11-24）
  const [newCardOpen, setNewCardOpen] = useState(false);
  const [coverUpOpen, setCoverUpOpen] = useState(false);
  const [composeOpen, setComposeOpen] = useState(false);
  const [materialBlock, setMaterialBlock] = useState<string | undefined>(undefined); // 新增教材要加到哪個區塊
  const [lessonSheet, setLessonSheet] = useState<Lesson | null>(null);
  // 剛按「複製」時畫面先放一個暫時複本（編號 tmp-…），伺服器還沒建好；這時打開編輯，影片預覽與儲存都會找不到它（杜杜龍 2026-12-04 回報）。
  const editLesson = (l: Lesson) => (l.id.startsWith("tmp-") ? flashText("正在複製中，請幾秒後再編輯") : setLessonSheet(l));
  const [lessonBusy, setLessonBusy] = useState(false);
  // 有管理權限的人：先在背景下載編輯工具，按「編輯」時立刻出現（一般學員不下載，見 features/admin-parts.tsx）。
  useEffect(() => {
    if (manages) preloadCourseEditor();
  }, [manages]);
  // 原地播放：正在播放哪一堂（編輯模式不播放）。播放邏輯（授權、進度回報、自動完成…）都在 useLessonSession。
  const [playingId, setPlayingId] = useState<string | null>(lesson ?? null);
  // 附件的影片／音檔（杜杜龍 2026-12-12，features/file-play）：在上方封面處原地播放；離開這頁自動停止。
  const filePlay = useFileStageHost();
  // 封面右下角的留言數（杜杜龍 2026-12-10）：由留言板讀到留言後回報，點了捲到留言區；換課程先清掉。
  const [commentCount, setCommentCount] = useState<number | null>(null);
  useEffect(() => setCommentCount(null), [id]);
  useEffect(() => {
    if (lesson) setPlayingId(lesson);
  }, [lesson]);
  // 網址 ?N：播放永久編號 N 的教材（shareNo，排序改變不會變；杜杜龍 2026-12-11）；這門課還沒配號才照畫面序號找。資料載入後才找得到。
  const chapterLesson = chapter && course ? (course.lessons.some((l) => l.shareNo) ? course.lessons.find((l) => !l.section && l.shareNo === chapter) : course.lessons.find((l) => !l.full && !l.section && l.position === chapter))?.id : undefined;
  useEffect(() => {
    if (chapterLesson) setPlayingId(chapterLesson);
  }, [chapterLesson]);
  // 區塊分享網址（?b=數字、?block=區塊id）打開：上方播放器換成這個區塊的第一支影片（杜杜龍 2026-12-12「播放片段不正確，不是我給的網址」：原本照舊播整門課第一支）。
  // 網址同時指定了教材（?N、?lesson=、mark）就照教材，不改。
  const blockLesson = (() => {
    if (!block || !course || lesson || chapter || markParam) return undefined;
    const i = course.lessons.findIndex((l) => l.id === block);
    if (i < 0) return undefined;
    for (let j = i + 1; j < course.lessons.length; j++) {
      const l = course.lessons[j]!;
      if (l.section) break;
      if (!l.full && !isFileItem(l)) return l.id;
    }
    return undefined;
  })();
  useEffect(() => {
    if (blockLesson) setPlayingId(blockLesson);
  }, [blockLesson]);
  // 分享網址指到的教材已經刪除（永久編號不會再給別的教材）：提示一句，停在課程頁（杜杜龍 2026-12-11）。
  const goneNo = !!chapter && !!course && !chapterLesson && course.lessons.some((l) => l.shareNo);
  useEffect(() => {
    if (goneNo) flashText("這個教材已經刪除或移除，請看看這門課的其他教材");
  }, [goneNo]);
  const session = useLessonSession(course, editing ? null : playingId, reload);
  // 換章節的空檔（新的播放授權還沒回來）繼續顯示上一個播放器，避免畫面閃回 EDM。
  const lastStage = useRef<{ key: string; audio: boolean } | null>(null);
  if (session.pinned && session.track) lastStage.current = { key: session.track.key, audio: session.track.mode === "audio" };
  if (!playingId || editing) lastStage.current = null;
  // 連結／檔案教材（開新視窗）不進播放器（杜杜龍 2026-12-11：示範影片已永久移除，這類教材不能播放）。
  const playLesson = playingId && !editing ? course?.lessons.find((l) => l.id === playingId && !isFileItem(l)) : undefined;
  const audioArt = playLesson?.media?.type === "audio" ? playLesson.posterUrl || (playLesson.coverUrl && (!playLesson.coverAuto || playLesson.sharerCover) ? playLesson.coverUrl : null) : null;
  const stayMini = useStayMini(); // 迷你播放器／小圓圖正在播時點別的影片：就在迷你播放器播，不長出整頁播放器（杜杜龍 2026-11-25）
  const stage = playLesson && !stayMini ? (session.pinned && session.track ? { key: session.track.key, audio: session.track.mode === "audio" } : lastStage.current) : null;
  const playLegacy = !!playLesson && session.legacyYoutube && !!session.playback;
  // 可以學習的教材（不含區塊標題、完整版影片、只有附件或連結的教材）：判斷「是不是最後一堂」用。
  const playChapters = course ? course.lessons.filter((l) => !l.section && !l.full && !isFileItem(l)) : [];
  const playNext = playLesson ? playChapters[playChapters.findIndex((l) => l.id === playLesson.id) + 1] : undefined;
  // 進入課程頁就是「播放器版面」（杜杜龍 2026-11-17）：還沒按播放時，舞台是 EDM 加大播放鈕、下方是待機的控制列；按下去才開始載入並播放第一堂。
  const firstPlayable = course && !editing ? course.lessons.find((l) => !l.locked && !l.full && !l.section && (course.isList || !isFileItem(l))) : undefined;
  const playLesson_ = (lid: string) => {
    stopFile(); // 改播課程影片：附件影音收起
    const sn = engine.getSnapshot();
    if (sn.track && sn.collapsed) engine.keepMiniOnce();
    // 迷你狀態＝影片浮在畫面上（沒有佔用這一頁）、或是小圓圖。
    const stay = !!sn.track && (sn.slotKey !== sn.track.key || sn.collapsed);
    setStayMini(stay);
    engine.expectSwitch(stay);
    setPlayingId(lid);
  };

  // 從別的頁面點某一堂進來、而且迷你播放器／小圓圖正在播別支影片：沿用迷你播放器，不整頁播放。
  useEffect(() => {
    if (!lesson) return;
    const sn = engine.getSnapshot();
    if (!sn.track || sn.track.lessonId === lesson || sn.slotKey === sn.track.key) return;
    if (sn.collapsed) engine.keepMiniOnce();
    setStayMini(true);
  }, [lesson]);
  const playerTrack = usePlayer().track;
  // 列表上「播放中」的標示：離開再回來時頁面自己的記憶已清空，改用全站播放器正在播的這一堂（杜杜龍 2026-12-04）。
  const nowPlayingId = editing ? null : playingId ?? (playerTrack && playerTrack.courseId === course?.id ? playerTrack.lessonId : null);
  // 只有「正在播放的這一門課」的頁面隱藏封面與時間軸；切到別的課程頁，那一頁自己的封面照常顯示（杜杜龍 2026-11-25）。
  const hideTop = stayMini && (!!playLesson || playerTrack?.courseId === course?.id);
  // 迷你播放器被關掉：下次回到整頁播放；同時清掉「正在播哪一堂」的記憶，否則再按同一堂的播放鈕＝選了已經選的、完全沒反應（杜杜龍 2026-12-04 回報）。
  // 只在「播放器曾經載入過、後來消失」時清（剛按播放、還在載入的空檔不能清）。
  const hadTrack = useRef(false);
  useEffect(() => {
    if (playerTrack) hadTrack.current = true;
    else if (hadTrack.current) {
      hadTrack.current = false;
      setStayMini(false);
      setPlayingId(null);
    }
  }, [playerTrack]);
  useEffect(() => () => setStayMini(false), []);
  // 分享網址標的是附件教材（mark）：附件只在「附件」分頁，一進來就切到那裡才標得到、捲得到（杜杜龍 2026-12-12）。
  const markOpened = useRef(false);
  useEffect(() => {
    if (markOpened.current || !course || !mark || editing) return;
    markOpened.current = true;
    const t = course.lessons.find((l) => l.id === mark);
    if (t && isDownloadItem(t)) setListLayout("download");
  }, [course, mark, editing]);
  // 整張卡的教材全是附件（列表、縮圖會是空的）：一進來直接開「附件」分頁（杜杜龍 2026-12-12）。
  const allFilesOpened = useRef(false);
  useEffect(() => {
    if (allFilesOpened.current || !course || editing || album) return;
    allFilesOpened.current = true;
    const mats = course.lessons.filter((l) => l.material && !l.section);
    if (mats.length && mats.every(isDownloadItem) && !course.lessons.some((l) => !l.material)) setListLayout((v) => (v === "detail" ? "download" : v));
  }, [course, editing, album]);
  // 留言板：正在播放（或暫停）的這一堂，留言時自動附上（杜杜龍 2026-12-10）。
  const nowLesson = nowPlayingId ? course?.lessons.find((l) => l.id === nowPlayingId) : undefined;
  // 留言附上的影片按「前往」：切回「列表」（相簿、附件分頁沒有那一列）、展開它所在的區塊，重畫教材清單讓展開狀態照新的來，再捲過去高光。
  const jumpToLesson = (lid: string) => {
    if (!course) return;
    const target = course.lessons.find((l) => l.id === lid);
    if (!target) return void flashText("這一堂已刪除，無法前往");
    // 學員看不到還沒有內容的教材（lesson-list.tsx 的 shown；章節則照樣列出「敬請期待」）：清單裡沒有那一列，給一句話，不要按了沒反應。
    if (target.material && !target.ready && !course.can?.edit) return void flashText("這一堂還沒開放，無法前往");
    const b = blockOfLesson(course.lessons, lid);
    if (b) {
      openBlocks.current = [b];
      foldTrack.current = { ...foldTrack.current, [b]: true };
      if (foldInit.current) foldInit.current = { ...foldInit.current, [b]: true };
    }
    // 附件教材只在「附件」分頁（杜杜龍 2026-12-12）：要前往的是附件就切到「附件」，其他切回「列表」。
    const toFile = !editing && isDownloadItem(target);
    if (toFile) listLayout !== "download" && pickLayout("download");
    else if (listLayout === "album" || listLayout === "download" || listLayout === "amway") pickLayout("detail");
    setJump((j) => ({ id: lid, block: b, n: (j?.n ?? 0) + 1 }));
  };
  // 課程介紹頁需登入：未登入導向登入，完成後回到這一頁。「完全公開」的課程例外，訪客直接看得到。
  if (ready && !member && !course && !loading) return <Redirect href={{ pathname: "/me", params: { next: `/course/${id}` } }} />;
  if (!course)
    return (
      <Screen header={false}>
        {loading || !ready ? <LoadingView /> : <ErrorView message={error ?? "找不到這門課程"} onRetry={reload} />}
      </Screen>
    );

  /** 報名：免費立即開通；付費建立待審核的報名並前往報名明細。 */
  const register = async (inviteCode?: string) => {
    setBusy("course");
    setMessage(null);
    try {
      const [order] = await api<Order[]>("POST", "/orders", { items: [{ courseId: course.id }], ...(inviteCode ? { inviteCode } : {}) });
      invalidate();
      reload();
      // 留在這一頁：按鈕會變成「審核中」（付費）或課程直接開通（免費），不跳到別的頁面。
      setMessage(order.status === "opened" ? { tone: "success", text: order.joinMethod === "invite" ? "邀請碼正確，已加入課程！請從下方章節開始上課。" : "報名成功！課程已開通，請從下方章節開始上課。" } : { tone: "success", text: "報名已送出，等待審核。繳費與審核進度可以點下方「付款審核中」查看。" });
    } catch (e) {
      setMessage({ tone: "danger", text: (e as Error).message });
    } finally {
      setBusy(null);
    }
  };

  /** 反悔取消報名（只有「審核中」可以；已開通的不提供）。要先從下方彈出確認面板確認。 */
  const cancel = async () => {
    if (!(await confirmSheet({ title: "取消報名", message: "確定要取消這筆報名嗎？取消後可以重新報名。", confirmLabel: "確定取消", cancelLabel: "先不要", danger: true }))) return;
    setBusy("cancel-course");
    setMessage(null);
    try {
      await api("POST", `/courses/${course.id}/cancel-registration`, {});
      invalidate();
      setMessage({ tone: "success", text: "已取消報名。" });
    } catch (e) {
      setMessage({ tone: "danger", text: (e as Error).message });
    } finally {
      setBusy(null);
    }
  };

  // 報名鈕（杜杜龍 2026-12-12）：全部紅色系（variant="register"）；免費課程寫「免費報名」；費用與報名資格直接寫在按鈕第二行。
  const isFree = course.free || course.diamondFreeNow;
  const feeText = isFree ? "免費" : course.earlyBird?.active && course.earlyBird.priceTwd ? `早鳥 NT$${course.earlyBird.priceTwd.toLocaleString()}` : course.priceTwd ? `費用 NT$${course.priceTwd.toLocaleString()}` : "付費課程";
  const rankText = course.inviteOnly ? "邀請制" : course.minRank.code !== "none" ? `限${course.minRank.name}以上${course.allowPresident ? "或會長" : ""}` : "所有會員可報名";
  const regSub = `${feeText}・${rankText}`;
  const registerButton = (free: boolean, key: string) => {
    if (course.priceTba) return <NoticeBox tone="warning" text="這門課程的費用尚未公布，公布後才開放報名。" />;
    if (!member) return <Button variant="register" label={free ? "登入後免費報名" : "登入後報名"} sub={regSub} icon="log-in-outline" onPress={() => router.push({ pathname: "/me", params: { next: `/course/${course.id}` } })} fullWidth />;
    if (!course.eligible) return <NoticeBox tone="warning" text={`這門課程限 ${course.minRank.name} 以上獎銜${course.allowPresident ? "或會長" : ""}報名。`} />;
    // 指定邀請制：按下去原地變成輸入邀請碼（有「無邀請碼」改走人工審核）；不看獎銜。
    if (course.inviteOnly) return <InviteJoin label={free ? "免費報名" : "報名課程"} sub={regSub} hasCode={course.inviteHasCode} busy={busy === key} error={message?.tone === "danger" ? message.text : null} onSubmit={(code) => void register(code)} />;
    if (free) return <Button variant="register" label="免費報名" sub={`${regSub}・有更新會通知你`} icon="gift-outline" loading={busy === key} disabled={!!busy} onPress={() => register()} fullWidth />;
    // iOS/Android：依商店規範不顯示付費報名方式，只說明尚未開通。
    if (!isWeb) return <NoticeBox text="這門課程尚未為你開通。開通後即可在這裡觀看。" />;
    return <Button variant="register" label="報名課程＋審核繳費" sub={regSub} icon="create-outline" loading={busy === key} disabled={!!busy} onPress={() => register()} fullWidth />;
  };

  /** 審核中：同一列兩顆按鈕——「付款審核中（點擊查看）」與「取消」。 */
  const pendingRow = () => {
    const orderId = course.pendingOrderId;
    return (
    <View style={styles.pending}>
      <View style={{ flex: 1 }}>
        {/* 審核中＝紅色細框；「（點擊查看）」放第二行小字，按鈕高度不變；右邊「取消報名」用一般按鈕（杜杜龍 2026-12-12）。 */}
        <Button variant="alertOutline" label={course.inviteOnly && course.free ? "報名審核中" : "付款審核中"} sub="（點擊查看）" icon="time-outline" onPress={() => router.push((orderId ? `/orders/${orderId}` : { pathname: "/learning", params: { tab: "orders" } }) as never)} fullWidth />
      </View>
      <Button variant="secondary" label="取消報名" loading={busy === "cancel-course"} disabled={!!busy} onPress={() => cancel()} />
    </View>
    );
  };

  // 還不能看（尚未報名、不符資格…）：整個章節區蓋一層灰色遮罩加大鎖頭，章節完全不能點。
  const noAccess = course.lessons.length === 0 ? course.enrollment !== "opened" && !(course.isPublic && course.isList) && !(course.admin && course.isList) : course.lessons.every((l) => l.locked);
  const allLocked = noAccess;
  // 清單／素材類沒有報名：符合獎銜就能直接使用，不符合＝鎖頭（杜杜龍 2026-11-18）。
  // 課程的灰色遮罩文字一律統一（杜杜龍 2026-12-12：不論報名條件都顯示一樣的兩行）；清單／素材類維持原本說明。
  const lockedText = course.isList ? (member ? "獎銜不符，目前無法使用" : "登入並符合獎銜才能使用") : "報名後才能觀看";
  // 報名／審核中的操作固定在頁面下方（底部選單上方），往下看章節、留言時仍然按得到；只是說明文字的（費用未公布、獎銜不符…）留在內容區。
  // 課程類一律手動報名（即使免費或完全公開，登入後都有報名鈕；報名＝訂閱，有更新會通知）；清單／素材類永遠沒有報名鈕（杜杜龍 2026-11-18）。
  const canRegister = course.enrollment === null && !course.isList; // 訪客也顯示（按下去先登入）；課程類即使免費、完全公開都要先報名（杜杜龍 2026-11-22）
  const registerNode = canRegister ? registerButton(course.free, "course") : null;
  const registerIsAction = !!registerNode && ((registerNode as { type?: unknown }).type === Button || (registerNode as { type?: unknown }).type === InviteJoin);
  const stickyAction = course.enrollment === "pending" ? pendingRow() : registerIsAction ? registerNode : null;
  const stickyNotice = registerNode && !registerIsAction ? registerNode : null;
  const needRank = !course.isList ? "請按下方報名按鈕" : !course.eligible && course.minRank.code !== "none" ? `限${course.minRank.name}獎銜以上${course.isList ? "使用" : "報名"}${course.allowPresident ? `（會長也可${course.isList ? "使用" : "報名"}）` : ""}` : null; // 不符合的原因（遮罩上顯示；訪客也看得到門檻，杜杜龍 2026-11-24）

  // 套裝課程（杜杜龍 2026-11-19）：第一個區塊之前的章節仍在「課程章節」；從第一個區塊起（含放進區塊的章節）都歸區塊管理。
  const nonFull = course.lessons.filter((l) => !l.full);
  const firstSec = !course.isList ? nonFull.findIndex((l) => l.section) : -1;
  const pkgBlocks = firstSec >= 0;
  const lessons = pkgBlocks ? nonFull.slice(0, firstSec).filter((l) => !l.material) : course.lessons.filter((l) => !l.material);
  const materials = pkgBlocks ? [...nonFull.slice(0, firstSec).filter((l) => l.material), ...nonFull.slice(firstSec), ...course.lessons.filter((l) => l.full)] : course.lessons.filter((l) => l.material);
  /** 區塊移動時的整組項目（套裝課程含章節，才能把章節拉進區塊）。 */
  const blockGroup = pkgBlocks ? nonFull : materials.filter((l) => !l.full);
  // 學員看的版面：區塊裡的章節要顯示在區塊格子裡（當成教材列），課程章節清單只剩區塊前面的章節。
  const inBlockChapters = new Set(pkgBlocks ? nonFull.slice(firstSec).filter((l) => !l.material).map((l) => l.id) : []);
  const blockView: CourseDetail = pkgBlocks ? { ...course, lessons: course.lessons.filter((l) => l.material || inBlockChapters.has(l.id)).map((l) => (inBlockChapters.has(l.id) ? { ...l, material: true } : l)) } : course;
  // 有章節清單時，「完整版影片」併進章節那一塊的最後一列，不再單獨一塊（杜杜龍 2026-12-08）。
  // 瀏覽時有沒有章節清單（編輯模式的縮圖分頁照瀏覽時的樣子排，杜杜龍 2026-12-10）。
  const viewChapters = !(course.isList || (pkgBlocks && !lessons.length) || (!course.lessons.some((l) => !l.material) && course.lessons.some((l) => l.material && !l.section)));
  const showChapters = !(editing && !!course.can?.edit) && viewChapters;
  const fullLessons = course.lessons.filter((l) => l.full);
  const mergeFull = showChapters && fullLessons.length > 0;
  const matView: CourseDetail = mergeFull ? { ...blockView, lessons: blockView.lessons.filter((l) => !l.full) } : blockView;
  const materialItems = matView.lessons.filter((l) => l.material && !l.section);
  // 附件只會顯示在「附件」分類頁（杜杜龍 2026-12-12，取消 12-10 的原地顯示）：瀏覽時「列表」「縮圖」拿掉附件教材；編輯模式照常全部顯示。
  const listView = editing ? matView : withoutDownloads(matView);
  // 「附件」分頁的範圍：區塊裡的教材，加上套裝課程第一個區塊前面的章節（章節的附件也要列進來）。
  const fileView: CourseDetail = pkgBlocks && lessons.length ? { ...blockView, lessons: [...lessons, ...blockView.lessons] } : blockView;
  const hasDownload = hasFileTab(fileView); // 有影片以外的檔案／連結，或有教材帶了附件，才顯示「附件」標籤
  const hasAmway = hasAmwayTab(fileView); // 有安麗行動大學的連結才顯示「安麗行動大學」標籤（杜杜龍 2026-12-11）
  const curLayout = listLayout;
  // 沒有教材列、只有區塊照片的課程（成交百寶箱）：改看區塊本身有沒有被鎖（杜杜龍 2026-11-24 回報相簿沒出現鎖頭遮罩）。
  const blockHeads = blockView.lessons.filter((l) => l.material && l.section);
  const materialsLocked = materialItems.length > 0 ? materialItems.every((l) => l.locked) : blockHeads.length > 0 && blockHeads.every((l) => l.locked);
  const chapterView: CourseDetail = { ...course, lessons: [...(pkgBlocks ? lessons : course.lessons.filter((l) => !l.material)), ...(mergeFull ? fullLessons.map((l) => ({ ...l, material: false })) : [])] };
  // 「列表／縮圖」分類標籤所有教材卡、清單卡永遠固定顯示（杜杜龍 2026-12-08 再次確認，見 course-edit.md）。
  const showTabs = !(editing && !!course.can?.edit);
  // 分類標籤：瀏覽與編輯共用同一組（杜杜龍 2026-12-10）；編輯模式「附件」永遠顯示（瀏覽時沒內容才隱藏）。
  const viewTabs = [{ key: "detail" as const, label: VIEW_TAB_LABEL.list }, { key: "thumb" as const, label: VIEW_TAB_LABEL.thumb }, ...(hasDownload || editing ? [DOWNLOAD_TAB] : []), ...(hasAmway ? [AMWAY_TAB] : []), ...(albumTotal(course) ? [{ key: "album" as const, label: "相簿" }] : [])];
  // 有章節的課程切到「縮圖」：章節（含併進來的完整版影片）也改成縮圖列，和教材同一套（ChapterList 只負責列表樣式）。
  const chapterThumb = showTabs && showChapters && curLayout === "thumb";
  const thumbView: CourseDetail = { ...listView, lessons: [...chapterView.lessons.filter((l) => !l.full).map((l) => ({ ...l, material: true })), ...(editing ? blockView : withoutDownloads(blockView)).lessons.filter((l) => l.material)] };
  // 切換瀏覽／編輯／預覽（杜杜龍 2026-12-07）：畫面停在原本看的那一列（scroll-anchor.ts），瀏覽時展開的區塊到編輯模式照樣展開（反過來也一樣）。
  const switchMode = (next: Mode) => {
    if (next === mode) return;
    const anchor = captureAnchor();
    const rows = materials.filter((l) => !l.full);
    const leadId = rows[0] && !rows[0].section ? [rows[0].id] : [];
    const heads = rows.filter((l) => l.section).map((l) => l.id);
    // 編輯頁和展示頁切換時，區塊的展開／收起保持一致（杜杜龍 2026-12-10）：
    // 「列表」「附件」＝照瀏覽時每個區塊目前的狀態（同一份 foldTrack）；「縮圖」＝瀏覽時點開的那一個（openBlocks）；其他分頁沒有區塊可對照＝全部展開。
    if (next === "edit" && (curLayout === "detail" || curLayout === "download" || curLayout === "amway")) openBlocks.current = [...leadId, ...heads.filter((id) => foldTrack.current[id] !== false)];
    else if (next === "edit" && curLayout !== "thumb") openBlocks.current = [...leadId, ...heads];
    if (mode === "edit") {
      foldInit.current = Object.fromEntries(heads.map((id) => [id, openBlocks.current.includes(id)]));
      foldTrack.current = { ...foldInit.current }; // 回到瀏覽後切「列表」「附件」也照編輯模式的狀態
      if ((listLayout === "download" && !hasDownload) || (listLayout === "amway" && !hasAmway)) setListLayout("detail"); // 編輯模式停在「附件」、瀏覽時沒有「附件」分頁：回到列表
    }
    setMode(next);
    restoreAnchor(anchor);
  };
  /** 重新編號：章節、教材各自從 1 開始（完整版影片不編號）。 */
  const renumber = (list: Lesson[]): Lesson[] => {
    const n = { chapter: 0, material: 0 };
    return list.map((l) => (l.full || l.section ? l : { ...l, position: ++n[l.material ? "material" : "chapter"] }));
  };
  /** 畫面先改、請求排隊在背景送：連續按很多下也照順序處理；全部完成才重新載入，失敗就還原並提示。 */
  const optimistic = (next: Lesson[], send: () => Promise<unknown>) => {
    setOpt(next);
    pendingOps.current += 1;
    opQueue.current = opQueue.current.then(async () => {
      try {
        await send();
      } catch (e) {
        setMessage({ tone: "danger", text: (e as Error).message });
        pendingOps.current = 0;
        setOpt(null);
        invalidate();
        return;
      }
      pendingOps.current -= 1;
      if (pendingOps.current === 0) invalidate();
    });
  };
  /** 把一組項目依新順序放回它們原本佔的位置（畫面先改、背景存檔）。 */
  const applyOrder = (group: Lesson[], next: Lesson[]) => {
    const groupIds = new Set(group.map((l) => l.id));
    // 這一組在整份清單裡原本佔的位置，依新順序放回去。
    const all = course!.lessons;
    const slots = all.map((l, i) => (groupIds.has(l.id) && !l.full ? i : -1)).filter((i) => i >= 0);
    const merged = [...all];
    slots.forEach((slot, k) => (merged[slot] = next[k]!));
    // 套裝課程有區塊時，章節與教材混在一起排，一律送整份順序。
    // 伺服器要整組（章節組或教材組）的完整順序：教材組含區塊標題與所有區塊的教材，只改某一個區塊時也要送整組。
    const ids = (pkgBlocks ? merged.filter((l) => !l.full) : group.some((l) => l.material) ? merged.filter((l) => !l.full && l.material) : next).map((l) => l.id);
    optimistic(renumber(merged), () => api("POST", `/admin/courses/${course!.id}/lessons/order?lite=1`, { ids: ids.map((i) => tmpIds.current[i] ?? i) }));
  };
  const moveLesson = async (group: Lesson[], from: number, to: number) => {
    const movable = group.filter((l) => !l.full); // 「完整版影片」固定在最後，不參與排序
    const next = [...movable];
    const [x] = next.splice(from, 1);
    next.splice(to, 0, x!);
    applyOrder(group, next);
  };
  /** 把教材移到另一個區塊的最後面。 */
  const moveToBlock = (lesson: Lesson, blockId: string) => {
    const group = blockGroup;
    const rest = group.filter((l) => l.id !== lesson.id);
    const at = rest.findIndex((l) => l.id === blockId);
    if (at < 0) return;
    let end = at + 1;
    while (end < rest.length && !rest[end]!.section) end++;
    applyOrder(group, [...rest.slice(0, end), lesson, ...rest.slice(end)]);
  };
  /** 勾選的多個教材一起移到某區塊的最後面（保持它們原本的先後順序）。 */
  const moveManyToBlock = (ids: string[], blockId: string) => {
    const group = blockGroup;
    const pick = new Set(ids);
    const moved = group.filter((l) => pick.has(l.id));
    const rest = group.filter((l) => !pick.has(l.id));
    const at = rest.findIndex((l) => l.id === blockId);
    if (at < 0 || !moved.length) return;
    let end = at + 1;
    while (end < rest.length && !rest[end]!.section) end++;
    applyOrder(group, [...rest.slice(0, end), ...moved, ...rest.slice(end)]);
  };
  /** 清單的區塊整塊移動（區塊標題連同底下的教材一起）。 */
  const moveBlock = (groups: Lesson[][], from: number, to: number) => {
    const next = [...groups];
    const [x] = next.splice(from, 1);
    next.splice(to, 0, x!);
    applyOrder(materials.filter((l) => !l.full), next.flat());
  };
  const duplicateLesson = async (l: Lesson) => {
    const all = course!.lessons;
    const at = all.findIndex((x) => x.id === l.id);
    const copy: Lesson = { ...l, id: `tmp-${Date.now()}`, title: `${l.title}（複製）`.slice(0, 120), completed: false };
    optimistic(renumber([...all.slice(0, at + 1), copy, ...all.slice(at + 1)]), async () => {
      const r = (await api("POST", `/admin/lessons/${tmpIds.current[l.id] ?? l.id}/duplicate?lite=1`)) as { id?: string };
      if (r?.id) tmpIds.current[copy.id] = r.id;
    });
  };
  const deleteLesson = async (l: Lesson) => {
    const what = l.section ? "區塊" : l.material ? "教材" : "章節";
    // 區塊裡已經有內容（教材、照片）→ 要打字輸入 ok 才能刪（杜杜龍 2026-12-04）。
    const idx = course!.lessons.findIndex((x) => x.id === l.id);
    // 區塊裡的教材＝後面到下一個區塊之前（完整版影片不屬於區塊）；刪區塊時一起刪（杜杜龍 2026-12-11）。
    const gone = new Set([l.id]);
    if (l.section) for (let i = idx + 1; i < course!.lessons.length && !course!.lessons[i]!.section; i++) if (!course!.lessons[i]!.full) gone.add(course!.lessons[i]!.id);
    const inside = gone.size - 1;
    if (l.section && inside > 0) return setDelBlock(l); // 有教材：先選「一起刪除」或「移到別的區塊」（杜杜龍 2026-12-11）
    if (l.section && l.photoKey) {
      if (!(await confirmSheet({ title: "刪除區塊", message: `「${l.title || "（沒有標題的區塊）"}」裡已經有${inside ? ` ${inside} 份教材` : "照片"}，刪除後裡面的內容會一併刪除，無法復原。`, confirmLabel: "永久刪除", cancelLabel: "先不要", danger: true, typeOk: true }))) return;
    } else if (l.section) {
      if (!(await confirmDanger(`刪除${what}`, `確定刪除「${l.title}」？`, "刪除"))) return;
    } else {
      // danger-ok: 杜杜龍 2026-12-04 指定：單一教材／章節只要再按一次確認，不必輸入 ok
      if (!(await confirmAsk(`刪除${what}`, `確定刪除「${l.title}」？這一${l.material ? "份" : "堂"}的音檔與附件會一併刪除。`, "刪除"))) return;
    }
    optimistic(renumber(course!.lessons.filter((x) => !gone.has(x.id))), () => api("DELETE", `/admin/lessons/${tmpIds.current[l.id] ?? l.id}`));
  };
  /** 刪除區塊並把裡面的教材移到另一個區塊的最後面（blockId＝null：移到最上方的未歸區塊）；先排好順序，區塊變空的再刪（杜杜龍 2026-12-11）。 */
  const deleteBlockKeep = (head: Lesson, blockId: string | null) => {
    const group = blockGroup;
    const at = group.findIndex((x) => x.id === head.id);
    if (at < 0) return;
    let end = at + 1;
    while (end < group.length && !group[end]!.section) end++;
    const moved = group.slice(at + 1, end);
    const rest = [...group.slice(0, at), ...group.slice(end)];
    let to = blockId ? rest.findIndex((x) => x.id === blockId) + 1 : 0;
    if (blockId && to <= 0) return;
    while (to < rest.length && !rest[to]!.section) to++;
    const ordered = [...rest.slice(0, to), ...moved, ...rest.slice(to)];
    // 送到伺服器的順序：被刪的區塊先放在最後面（已經是空的），再刪掉它。
    const groupIds = new Set(group.map((x) => x.id));
    const all = course!.lessons;
    const slots = all.map((x, i) => (groupIds.has(x.id) && !x.full ? i : -1)).filter((i) => i >= 0);
    const withHead = [...ordered, head];
    const merged = [...all];
    slots.forEach((slot, k) => (merged[slot] = withHead[k]!));
    const ids = (pkgBlocks ? merged.filter((x) => !x.full) : merged.filter((x) => !x.full && x.material)).map((x) => tmpIds.current[x.id] ?? x.id);
    optimistic(renumber(merged.filter((x) => x.id !== head.id)), async () => {
      await api("POST", `/admin/courses/${course!.id}/lessons/order?lite=1`, { ids });
      await api("DELETE", `/admin/lessons/${tmpIds.current[head.id] ?? head.id}`);
    });
  };
  /** 刪除區塊並連同裡面的教材（要打字輸入 ok）。 */
  const deleteBlockAll = async (head: Lesson, count: number) => {
    if (!(await confirmSheet({ title: "刪除區塊與教材", message: `會刪除「${head.title.trim() || "沒有名稱的區塊"}」和裡面的 ${count} 份教材（含音檔與附件），無法復原。`, confirmLabel: "永久刪除", cancelLabel: "先不要", danger: true, typeOk: true }))) return;
    const idx = course!.lessons.findIndex((x) => x.id === head.id);
    const gone = new Set([head.id]);
    for (let i = idx + 1; i < course!.lessons.length && !course!.lessons[i]!.section; i++) if (!course!.lessons[i]!.full) gone.add(course!.lessons[i]!.id);
    optimistic(renumber(course!.lessons.filter((x) => !gone.has(x.id))), () => api("DELETE", `/admin/lessons/${tmpIds.current[head.id] ?? head.id}`));
  };
  // 「未歸區塊」整組刪除（杜杜龍 2026-12-04）：一次刪掉沒歸區塊的所有教材，要打字輸入 ok。
  const deleteUngrouped = async (items: Lesson[]) => {
    if (!items.length) return;
    if (!(await confirmSheet({ title: "刪除未歸區塊的全部教材", message: `會一次刪除 ${items.length} 份教材（含音檔與附件），無法復原。`, confirmLabel: "永久刪除", cancelLabel: "先不要", danger: true, typeOk: true }))) return;
    const ids = new Set(items.map((x) => x.id));
    optimistic(renumber(course!.lessons.filter((x) => !ids.has(x.id))), async () => {
      for (const x of items) await api("DELETE", `/admin/lessons/${x.id}`);
    });
  };
  const fullRow = materials.find((l) => l.full);
  const toggleFull = async (on: boolean) => {
    if (!on && fullRow) return deleteFull(fullRow);
    setLessonBusy(true);
    try {
      await api("POST", `/admin/courses/${course.id}/full-version`);
      invalidate();
    } catch (e) {
      setMessage({ tone: "danger", text: (e as Error).message });
    } finally {
      setLessonBusy(false);
    }
  };
  const deleteFull = async (l: Lesson) => {
    if (!(await confirmAsk("取消完整版影片", "確定移除「完整版影片」這一列？已設定的影片來源與秒數會一併清除。", "移除"))) return;
    setLessonBusy(true);
    try {
      await api("DELETE", `/admin/lessons/${l.id}`);
      invalidate();
    } catch (e) {
      setMessage({ tone: "danger", text: (e as Error).message });
    } finally {
      setLessonBusy(false);
    }
  };
  const statusText = course.status === "published" ? "上架中" : course.status === "archived" ? "已下架封存" : "未上架";
  const canEditContent = !!course.can?.edit;
  // 縮圖分頁的編輯狀態（杜杜龍 2026-12-10）：畫面和瀏覽時一樣（FullVersionList 縮圖版面），編輯鈕放在格子名稱下方、每列文字下方。
  // 分組方式和列表編輯（BlockEditList）一樣：最前面沒歸區塊的教材一組，之後每個區塊一組。
  const editGroups: Lesson[][] = [];
  for (const l of materials.filter((x) => !x.full)) {
    if (l.section || !editGroups.length) editGroups.push([l]);
    else editGroups[editGroups.length - 1]!.push(l);
  }
  const editBlocks = editGroups.filter((g) => g[0]!.section);
  const realLesson = (l: Lesson) => course.lessons.find((x) => x.id === l.id) ?? l;
  const gridEdit: GridEdit | undefined =
    editing && canEditContent && listLayout === "thumb"
      ? {
          onRowPress: (l) => editLesson(realLesson(l)),
          rowTools: (l) => {
            // 章節（瀏覽時排在格子上方的那幾列）：在章節之間上下移；套裝課程可以移進區塊。
            if (lessons.some((x) => x.id === l.id)) {
              return <ThumbRowTools lesson={realLesson(l)} index={lessons.findIndex((y) => y.id === l.id)} count={lessons.length} busy={lessonBusy} onMove={(i, j) => moveLesson(lessons, i, j)} onCopy={duplicateLesson} onEdit={editLesson} onDelete={deleteLesson} onMoveTo={pkgBlocks ? setMoveTarget : undefined} />;
            }
            const g = editGroups.find((x) => x.some((y) => y.id === l.id));
            const body = g ? (g[0]!.section ? g.slice(1) : g) : [];
            const inBlock = !!g?.[0]!.section;
            return <ThumbRowTools lesson={realLesson(l)} index={body.findIndex((y) => y.id === l.id)} count={body.length} busy={lessonBusy} onMove={(i, j) => moveLesson(body, i, j)} onCopy={duplicateLesson} onEdit={editLesson} onDelete={deleteLesson} onMoveTo={editBlocks.length > 1 || (!inBlock && editBlocks.length >= 1) ? setMoveTarget : undefined} />;
          },
          cellTools: (head) => {
            const gi = editGroups.findIndex((g) => g[0]!.id === head.id);
            const bi = editBlocks.findIndex((g) => g[0]!.id === head.id);
            return <ThumbBlockTools head={realLesson(head)} canBack={bi > 0} canForward={bi >= 0 && bi < editBlocks.length - 1} onBack={() => moveBlock(editGroups, gi, gi - 1)} onForward={() => moveBlock(editGroups, gi, gi + 1)} onEdit={editLesson} onDelete={deleteLesson} busy={lessonBusy} />;
          },
          // 區塊外的那一組：只有「沒歸區塊的教材」或整門課還沒有區塊時才放「新增教材」（章節那一組不放，和列表編輯一樣）。
          panelFoot: (head) => (!head && hasBlocks && !(editGroups.length && !editGroups[0]![0]!.section) ? null : <BlockFootButtons head={head ? realLesson(head) : null} onAddMaterial={(blockId) => (setMaterialBlock(blockId), setSheet("newMaterial"))} onAddPhotos={setPhotoBlock} onPickMove={head && ((lessons.length > 0 && pkgBlocks) || materials.some((l) => !l.section && !l.full)) ? setPickBlock : undefined} />),
          after: <Button variant="secondary" label="新增區塊" icon="folder-open-outline" onPress={() => setSheet("newSection")} fullWidth />,
        }
      : undefined;
  const onSaved = (d: CourseDetail) => setSaved(d);

  if (elder) {
    const player = stage || (playLegacy && session.playback) ? <LessonStage stage={stage} legacy={playLegacy ? session.playback : null} onLegacyEnd={session.onLegacyEnd} /> : null;
    return (
      <View style={{ flex: 1 }}>
        <PageHeader
          title={course.title}
          path={courseInvitePath(course)}
          permPath={course.no ? `/course/${course.no}` : undefined}
          shareParts={courseShareParts(course)}
          // 沒有上一頁時返回的「上一層」：清單卡回卡片清單；課程一律回寰宇大學（杜杜龍 2026-12-05：不再回主辦中心頁）。
          backTo={course.isList ? (course.series ? `/series/${encodeURIComponent(course.series)}` : `/courses?focus=${encodeURIComponent(`c:${course.id}`)}`) : "/courses"}
        />
        {/* 課程頁封面只留點閱數、不放訂閱鈕（杜杜龍 2026-11-24：報名＝自動訂閱）。 */}
        <ElderCourse
          course={course}
          player={player}
          cover={<EdmStage course={course} stats={{ ...stats, subscribe: undefined }} />}
          announce={course.guidanceUnit === HQ_UNIT ? undefined : <ElderBroadcastBox center={course.hostCenter || undefined} series={course.series || undefined} label={course.hostCenter ? centerTitle(course.hostCenter) : course.series ? seriesSettings.titleOf(course.series) : undefined} />}
          playingId={playLesson ? playLesson.id : null}
          onPlay={playLesson_}
          action={stickyAction}
          notice={stickyNotice}
          message={
            <>
              {message ? <NoticeBox tone={message.tone} text={message.text} /> : null}
              {session.playError ? <NoticeBox tone="danger" text={session.playError} /> : null}
              {playLesson && session.engineError ? <NoticeBox tone="danger" text={session.engineError} /> : null}
              {!member ? <LoginPrompt /> : null}
            </>
          }
          locked={allLocked}
          lockedLines={[lockedText, ...(needRank ? [needRank] : [])]}
          albumFocus={album}
          openBlock={block}
          markLesson={mark}
          hideCover={hideTop}
        />
      </View>
    );
  }

  // 影片／封面舞台（杜杜龍 2026-12-06 永久：跟著頁面一起上下捲動，不縮小、不釘住；手機與直式放在 Screen 的 lead，大螢幕左右分欄時放左欄）。
  const stageNode = (
    <>
        {/* 迷你播放器／小圓圖播放中：上方不放封面與時間軸（杜杜龍 2026-11-25）。 */}
        {filePlay ? (
          <FileStagePlayer key={filePlay.key} item={filePlay} cover={course.coverUrl || course.edmUrl ? resolveUrl((course.coverUrl || course.edmUrl)!) : undefined} />
        ) : hideTop ? null : (
        <LessonStage
          stage={stage}
          legacy={playLegacy ? session.playback : null}
          onLegacyEnd={session.onLegacyEnd}
          idle={
            stage?.audio && audioArt ? (
              // 純音檔的封面優先順序（杜杜龍 2026-12-05）：這堂的人物封面照 > 課程封面圖 > 文字封面圖
              <StageFrame>
                <BlurredContain uri={resolveUrl(playLesson?.photoUrl || audioArt)} label="音檔封面" />
              </StageFrame>
            ) : (
              <EdmStage course={course} stats={course.isList ? stats : undefined} comments={!editing && commentCount !== null ? { count: commentCount, onPress: scrollToComments } : undefined} onEditCover={editing && canEditContent ? () => setSheet("art") : undefined} />
            )
          }
          idleBar={firstPlayable || playLesson ? { minutes: (playLesson ?? firstPlayable)!.minutes, loading: !!playLesson, onPlay: () => firstPlayable && !playLesson && playLesson_(firstPlayable.id) } : null}
        />
        )}
    </>
  );

  return (
    <View style={{ flex: 1 }}>
      {editing && Platform.OS === "web" ? <YoutubeLengthFix course={course} enabled /> : null}
      <PageHeader
        title={course.title}
        addToList={{ kind: "course", ref: course.id }}
        path={courseInvitePath(course)}
        permPath={course.no ? `/course/${course.no}` : undefined}
        shareParts={courseShareParts(course)}
        // 直接從分享網址進來時，返回鍵回到「上一層」：課程一律＝寰宇大學（杜杜龍 2026-12-05：不再回主辦中心頁，原 2026-11-17 規則作廢）。
        backTo={course.isList ? (course.series ? `/series/${encodeURIComponent(course.series)}` : `/courses?focus=${encodeURIComponent(`c:${course.id}`)}`) : "/courses"}
        // 返回＝真正的「上一頁」（杜杜龍 2026-12-05：不再強制跳去固定頁，否則會跑到別的中心頁）；沒有上一頁（直接開網址）才用 backTo：清單卡＝所屬系列頁。
        // 「編輯」按了不消失，原地變成「✓ 完成」（杜杜龍 2026-12-10，和中心頁、系列頁的編輯鈕同一種做法）。
        // 編輯模式（杜杜龍 2026-12-13 全站統一）：不顯示「清單」「邀請」；報名名單／訂閱名單改成工具列按鈕，只在編輯模式出現（不能編輯、但有名單權限的審核者照舊在瀏覽時看得到這顆鈕）。
        editing={editing}
        extra={
          <>
          {course.canRoster && (editing || !manages) ? (
            <TopBarButton label={course.rosterKind === "subscribe" ? "訂閱名單" : "報名名單"} accessibilityLabel={course.rosterKind === "subscribe" ? "查看訂閱名單" : "查看報名名單"} iconName={course.rosterKind === "subscribe" ? "notifications-outline" : "list-outline"} onPress={() => setSheet("roster")} />
          ) : null}
          {manages ? (
            mode === "view" ? (
              <TopBarButton label="編輯" accessibilityLabel="編輯這門課程" iconName="create-outline" onPress={() => switchMode("edit")} />
            ) : (
              <TopBarButton label="完成" accessibilityLabel="完成編輯" iconName="checkmark-circle-outline" onPress={() => switchMode("view")} />
            )
          ) : null}
          </>
        }
      />
      {manages && mode !== "view" ? (
        <View style={[styles.banner, { backgroundColor: mode === "edit" ? c.accent : c.warning }]} accessibilityRole="summary">
          <Text style={styles.bannerText} numberOfLines={1}>
            {mode === "edit" ? `編輯模式中・${statusText}` : "預覽中：學員看到的樣子"}
          </Text>
          {mode === "edit" ? (
            <>
              {/* 「完成」改在上方工具列原地（原本的「編輯」位置），這裡不再重複一顆（杜杜龍 2026-12-10）。 */}
              <BannerButton label="預覽" strong onPress={() => switchMode("preview")} />
            </>
          ) : (
            <BannerButton label="回到編輯" strong onPress={() => switchMode("edit")} />
          )}
        </View>
      ) : null}
      {/* 大螢幕橫向（平板橫放、電腦）：左欄＝舞台＋控制列，右欄＝章節與其他內容（杜杜龍 2026-11-18）；手機、平板直式維持上下排列。 */}
      <View style={lay.split ? styles.split : styles.stack}>
      {lay.split ? (
        <StageWidth.Provider value={null}>
          <View style={[styles.splitLeft, { width: Math.round(lay.width * 0.56) }]}>{stageNode}</View>
        </StageWidth.Provider>
      ) : null}
      <View style={lay.split ? [styles.splitRight, { borderLeftColor: c.border }] : styles.stack}>
      <Screen header={false} gutter={lay.split ? space.lg : undefined} footer={editing ? undefined : stickyAction} lead={lay.split ? undefined : <StageWidth.Provider value={undefined}>{stageNode}</StageWidth.Provider>}>
        {/* 這個中心與所屬系列的公告：和中心頁、系列頁同一條，位置在封面（播放器）正下方（杜杜龍 2026-11-21）。 */}
        {course.guidanceUnit === HQ_UNIT ? null : <BroadcastZone center={course.hostCenter || undefined} series={course.series || undefined} title="公告" gutter={lay.split ? space.lg : undefined} />}
        {message ? <NoticeBox tone={message.tone} text={message.text} /> : null}
        {session.playError ? <NoticeBox tone="danger" text={session.playError} /> : null}
        {playLesson && session.engineError ? <NoticeBox tone="danger" text={session.engineError} /> : null}
        {!editing && !member ? <LoginPrompt /> : null}
        {playLesson?.completed && !playNext && !course.isList && !playLesson.full && playChapters.some((l) => l.id === playLesson.id) ? (
          <NoticeBox tone="success" text="恭喜！你已完成這門課程的最後一堂。" />
        ) : null}
        {!editing ? stickyNotice : null}
        {/* 作業入口（杜杜龍 2026-11-25）：已開通的學員與老師才看得到 */}
        {/* 報名名單／訂閱名單改到上方工具列（杜杜龍 2026-12-13），頁面裡不再放這張卡。 */}
        {manages && mode === "view" && course.status !== "published" ? <NoticeBox tone="warning" text={course.status === "archived" ? "這門課已下架封存：學員在全部課程看不到，已報名的人照常上課。" : "這門課尚未上架：只有管理者看得到。按右上「編輯」可以上架。"} /> : null}
        {editing ? (
          // 編輯模式的「設定」預設收起，按右側「展開」才看到（杜杜龍 2026-11-18，全站一致）。
          <View style={{ gap: space.sm }}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: space.sm }}>
              <AppText variant="title" accessibilityRole="header" style={{ flex: 1 }}>
                設定
              </AppText>
              <CollapseToggle open={settingsOpen} onPress={() => setSettingsOpen((v) => !v)} label="設定" />
            </View>
            {/* 設定的第一行：本卡特殊規則（杜杜龍 2026-12-09，有特殊才顯示、只能看，設定收起時也看得到） */}
            <SpecialRulesBanner rules={courseSpecialRules(course)} />
            {settingsOpen ? (
              <>
                {/* 「顯示完整版影片」從教材列表上方搬進設定（杜杜龍 2026-12-11 同意），列表直接接在分頁標籤下面。 */}
                {canEditContent ? <Card><Check label="顯示完整版影片" value={!!fullRow} onChange={toggleFull} disabled={lessonBusy} /></Card> : null}
                {canEditContent ? <SectionList course={course} onOpen={setSheet} /> : (
                  <Card style={{ paddingVertical: 0 }}>
                    <ListRow icon="eye-outline" title="上架與刪除" subtitle={statusText} onPress={() => setSheet("status")} />
                  </Card>
                )}
              </>
            ) : null}
          </View>
        ) : null}

        {editing && canEditContent ? (
          <>
            {/* 編輯模式的分類標籤和瀏覽時完全一樣（杜杜龍 2026-12-10 更正：不隱藏「縮圖」），切換模式時停在同一個分頁。
                列表／縮圖／相簿＝區塊編輯；附件＝同一款區塊編輯，但每個區塊只列「非影片」教材（isFileItem）與帶了附件的教材，一樣有新增教材、移動教材。 */}
            <SegmentTabs options={viewTabs} value={listLayout} onChange={pickLayout} />
            <Section title="">
              {gridEdit ? (
                <FullVersionList course={viewChapters ? thumbView : listView} layout="thumb" edit={gridEdit} openBlock={openBlocks.current.find((x) => blockHeads.some((h) => h.id === x))} onOpenBlock={(id) => (openBlocks.current = id ? [id] : [])} onBrowsePhotos={(id) => (setAlbumOpen(id), setListLayout("album"))} onPhotosChanged={reload} playingId={nowPlayingId} onPlay={playLesson_} />
              ) : (
              <BlockEditList course={course} key={listLayout === "download" ? "file" : listLayout === "amway" ? "amway" : "all"} only={listLayout === "download" ? (l) => (isFileItem(l) && !isAmwayItem(l)) || hasExtras(l) : listLayout === "amway" ? isAmwayItem : undefined} initialOpen={openBlocks.current} onOpenChange={(ids) => (openBlocks.current = ids)} extraMovable={lessons.length > 0 && pkgBlocks} items={materials} onEdit={editLesson} onMoveItem={moveLesson} onMoveBlock={moveBlock} onCopy={duplicateLesson} onDelete={deleteLesson} onDeleteGroup={deleteUngrouped} onAddMaterial={(blockId) => (setMaterialBlock(blockId), setSheet("newMaterial"))} onAddBlock={() => setSheet("newSection")} onMoveTo={setMoveTarget} onPickMove={setPickBlock} onAddPhotos={setPhotoBlock} busy={lessonBusy} />
              )}
            </Section>
            {listLayout !== "download" && listLayout !== "amway" && !(gridEdit && viewChapters) && (lessons.length || !hasBlocks) ? ( // 縮圖分頁：章節已照瀏覽時排在格子上方
              <Section title="未歸區塊的章節">
                <EditLessonRows course={course} group={lessons} onMoveTo={pkgBlocks ? setMoveTarget : undefined} onEdit={editLesson} onMove={(i, j) => moveLesson(lessons, i, j)} onCopy={duplicateLesson} onDelete={deleteLesson} busy={lessonBusy} />
                {hasBlocks ? null : <Button variant="secondary" label="新增教材" icon="add" onPress={() => (setMaterialBlock(undefined), setSheet("newMaterial"))} fullWidth />}
                <NoticeBox text="同一支影片可以切成多堂：每堂選同一支影片，再填各自的「開始／結束」時間，學員點選教材就會跳到該段。" />
              </Section>
            ) : null}
          </>
        ) : null}
        {/* 分類標籤（杜杜龍 2026-12-08 全站改名）：列表、縮圖（所有課程都有）、附件（有勾「開新視窗下載」的檔案或連結、或有教材帶了附件才有，共用模組 download-tab.tsx；2026-12-10「檔案」改名「附件」）、相簿。
            一律放在最上方（報名名單下方、章節之前，杜杜龍 2026-12-08）。 */}
        {showTabs ? (
          <SegmentTabs
            options={viewTabs}
            value={(curLayout === "download" && !hasDownload) || (curLayout === "amway" && !hasAmway) ? "detail" : curLayout}
            onChange={pickLayout}
          />
        ) : null}
        {!showChapters || chapterThumb || (curLayout === "download" && hasDownload) || (curLayout === "amway" && hasAmway) ? null : ( // 沒有章節、只有教材時不再顯示「敬請期待」，全部都叫教材（杜杜龍 2026-11-20）；「附件」分頁只列附件，章節的附件已在裡面（杜杜龍 2026-12-10）
          <View>
          <ChapterList course={chapterView} style={allLocked ? { minHeight: 230 } : undefined} playingId={nowPlayingId} onPlay={playLesson_} markLesson={mark} />
          {allLocked ? (
            <LockMask lines={[lockedText, ...(needRank ? [needRank] : [])]} />
          ) : null}
          </View>
        )}
        {/* 列表／縮圖沒有東西可顯示就不留一塊空白的鎖頭區（杜杜龍 2026-12-08）。 */}
        {showTabs && (chapterThumb || curLayout === "download" || curLayout === "amway" || curLayout === "album" || hasDownload || listView.lessons.some((l) => l.material)) ? (
          <Section title="">
            <View style={!editing && (chapterThumb ? allLocked || materialsLocked : materialsLocked) ? { minHeight: 230 } : undefined}>
              {curLayout === "amway" && hasAmway ? (
                <DownloadList key={`am${foldGen.current}`} amway course={fileView} markLesson={mark} foldInit={foldInit.current} foldTrack={foldTrack} />
              ) : curLayout === "download" && hasDownload ? (
                <DownloadList key={`dl${foldGen.current}`} course={fileView} markLesson={mark} foldInit={foldInit.current} foldTrack={foldTrack} />
              ) : (
              <FullVersionList key={`fv${jump?.n ?? 0}-${foldGen.current}`} foldInit={foldInit.current} foldTrack={foldTrack} course={chapterThumb ? thumbView : listView} openBlock={openBlocks.current.find((x) => blockHeads.some((h) => h.id === x)) ?? (foldSynced.current ? undefined : block)} onOpenBlock={(id) => (openBlocks.current = id ? [id] : [])} markLesson={mark} markBlock={mark ? undefined : block} layout={curLayout === "download" || curLayout === "amway" ? "thumb" : curLayout} albumOpen={albumOpen} onBrowsePhotos={(id) => (setAlbumOpen(id), setListLayout("album"))} onPhotosChanged={reload} playingId={nowPlayingId} onPlay={playLesson_} />
              )}
              {/* 沒有權限時，其他教材也蓋上同一個大鎖頭（杜杜龍 2026-11-20）。 */}
              {!editing && (chapterThumb ? allLocked || materialsLocked : materialsLocked) ? (
                <LockMask lines={[lockedText, ...(needRank ? [needRank] : [])]} />
              ) : null}
            </View>
          </Section>
        ) : null}
        {/* 留言板訪客也看得到、也能留言（杜杜龍 2026-12-10）。 */}
        {course.status !== "draft" ? <CommentBoard courseId={course.id} onCount={setCommentCount} playing={nowLesson ? { id: nowLesson.id, title: nowLesson.title } : null} onJump={jumpToLesson} /> : null}
      </Screen>
      </View>
      </View>
      {sheet === "art" ? (
        <CoverSheet kind="course" course={course} onChanged={invalidate} onClose={() => setSheet(null)} />
      ) : sheet === "newLesson" || sheet === "newMaterial" || sheet === "newSection" ? (
        sheet === "newMaterial" ? <NewMaterialSheet course={course} afterBlock={materialBlock} onClose={() => setSheet(null)} /> : sheet === "newSection" ? <SectionTitleSheet course={course} onClose={() => setSheet(null)} /> : <NewLessonSheet course={course} onClose={() => setSheet(null)} />
      ) : sheet ? (
        <SectionSheet section={sheet} course={course} onClose={() => setSheet(null)} onSaved={onSaved} />
      ) : null}
      {photoBlock ? <BlockPhotosSheet head={photoBlock} onClose={() => setPhotoBlock(null)} onChanged={reload} /> : null}
      {pickBlock ? <PickMaterialsSheet items={blockGroup} blockId={pickBlock} onMove={(ids) => (moveManyToBlock(ids, pickBlock), setPickBlock(null))} onClose={() => setPickBlock(null)} /> : null}
      {delBlock ? (() => {
        const idx = course.lessons.findIndex((x) => x.id === delBlock.id);
        let n = 0;
        for (let i = idx + 1; i < course.lessons.length && !course.lessons[i]!.section; i++) if (!course.lessons[i]!.full) n++;
        return <DeleteBlockSheet items={blockGroup} head={delBlock} count={n} onClose={() => setDelBlock(null)} onDeleteAll={() => (setDelBlock(null), void deleteBlockAll(delBlock, n))} onMoveTo={(id) => (setDelBlock(null), deleteBlockKeep(delBlock, id))} />;
      })() : null}
      {moveTarget ? <MoveToBlockSheet items={blockGroup} lesson={moveTarget} onPick={(id) => (moveToBlock(moveTarget, id), setMoveTarget(null))} onClose={() => setMoveTarget(null)} /> : null}
      {/* 右下角「＋新增教材」（杜杜龍 2026-11-23：每張卡的頁面都要有新增鈕）；杜杜龍 2026-12-10 改：預設隱藏，按上方「編輯」進入編輯模式才出現。 */}
      {canEditContent && !sheet && !lessonSheet && !newCardOpen && !composeOpen && editing ? <AddMaterialFab kinds={["material", "cover", ...(canCreateCourse(member) ? (["course"] as const) : []), ...(isSuperAdmin(member) ? (["announce"] as const) : [])]} onPick={(k) => (k === "material" ? (setMaterialBlock(undefined), setSheet("newMaterial")) : k === "announce" ? setComposeOpen(true) : k === "cover" ? setCoverUpOpen(true) : setNewCardOpen(true))} /> : null}
      {/* 上傳封面照片（杜杜龍 2026-12-09：上傳一律走右下角＋，共用 UploadSheet；原本在「封面相簿」面板裡的長條按鈕移到這裡）。 */}
      {coverUpOpen ? <UploadSheet title="上傳封面照片" hint="放進這張教材卡的封面輪播相簿（也會出現在相簿頁的課程資料夾）。" kind="course" ownerKey={course.id} onClose={() => setCoverUpOpen(false)} onDone={() => undefined} /> : null}
      {newCardOpen ? <NewCourseSheet onClose={() => setNewCardOpen(false)} defaultSeries={course.series || undefined} /> : null}
      {composeOpen ? <BroadcastComposer targets={[...(course.series ? [{ scope: "series" as const, name: course.series, label: `${course.series}系列公告` }] : []), { scope: "home" as const, label: "首頁公告" }]} onClose={() => setComposeOpen(false)} onDone={() => undefined} /> : null}
      {lessonSheet ? <LessonSheet course={course} lesson={course.lessons.find((l) => l.id === lessonSheet.id) ?? lessonSheet} onClose={() => setLessonSheet(null)} /> : null}
    </View>
  );
}

function BannerButton({ label, onPress, strong }: { label: string; onPress: () => void; strong?: boolean }) {
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={[styles.bannerBtn, strong && { backgroundColor: "#fff" }]}>
      <Text style={{ color: strong ? "#123" : "#fff", fontWeight: "700", fontSize: 15 }}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  layoutToggle: { alignSelf: "flex-end", flexDirection: "row", borderWidth: 1, borderRadius: radius.md, overflow: "hidden", height: minTouch, marginBottom: space.sm },
  layoutBtn: { width: 48, height: "100%", alignItems: "center", justifyContent: "center" },
  stack: { flex: 1 },
  split: { flex: 1, flexDirection: "row" },
  splitLeft: { alignSelf: "flex-start" },
  splitRight: { flex: 1, minWidth: 0, borderLeftWidth: StyleSheet.hairlineWidth },
  banner: { flexDirection: "row", alignItems: "center", gap: space.sm, paddingHorizontal: space.md, paddingVertical: space.xs, minHeight: minTouch },
  bannerText: { flex: 1, color: "#fff", fontWeight: "700", fontSize: 15 },
  bannerBtn: { minHeight: 36, minWidth: 64, paddingHorizontal: space.md, borderRadius: radius.pill, borderWidth: 1.5, borderColor: "#fff", alignItems: "center", justifyContent: "center" },
  lessonRow: { flexDirection: "row", alignItems: "center", gap: space.xs, paddingVertical: space.sm, borderBottomWidth: StyleSheet.hairlineWidth },
  lessonMain: { flex: 1, minHeight: minTouch, justifyContent: "center", paddingLeft: space.sm },
  pending: { flexDirection: "row", alignItems: "center", gap: space.sm },
  row: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: space.sm },
});
