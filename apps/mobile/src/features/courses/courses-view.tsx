import { trackFeature } from "@/lib/feature-track";
import { leavePage } from "@/lib/nav-trail";
import { useArtGate } from "@/features/courses/art-gate";
import { shownUrl } from "@/lib/url-alias";
import { router, useFocusEffect } from "expo-router";
import { clearCoursesReset, consumeCoursesReset, onCoursesReset, setCoursesHome } from "@/lib/courses-reset";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { Fragment, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { overlayPopRecent } from "@/lib/back-close";
import { sheetPopRecent } from "@/lib/sheet-back";
import { BackHandler, Linking, Platform, Pressable, StyleSheet, View } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { api, FM_NAME, ZONES, type AlbumsResponse, type RecipesResponse, type CenterArt, type CourseSummary, type PersonCard, type Zone } from "@/api/client";
import { AddMaterialFab, type AddKind } from "@/features/course-edit/add-material-fab";
import { CenterAddFab, useCenterAddKinds } from "@/features/uploads/add-fab";
import { CenterEditSheet, NewCourseSheet } from "@/features/admin-parts";
import { centerKeyOf, centerTitle } from "@/features/format";
import { CenterAlbumLink } from "./center-album-link";
import { ALBUM_ZONE_NAME, RECIPE_ZONE_NAME } from "@/lib/album-open";
import { canCreateCourse, canManageCourses, isSuperAdmin } from "@/lib/roles";
import { flashText } from "@/ui/flash-notice";
import { LinkInvite } from "@/features/invite-button";
import { HeaderAddToList } from "@/features/my-lists/add-to-list";
import { useCenterNames } from "@/state/center-names";
import { SeriesTile } from "./series-tile";
import { CenterMaterialsCard, centerListIds, useHasAmway, useHasFiles, withAmwayTab } from "./center-list";
import { cardInCenter, isCenterOwnCard, isHqCard, isHqCenter } from "./center-list-ids";
import { useSeriesSettings } from "./series-settings";
import { useCoverStats } from "./cover-stats";
import { CategorySheet, NONE, courseCats as cats, lessonsOf, matchesCats } from "./category-sheet";
import { CenterAddress, CenterHero } from "./center-hero";
import { SearchableAlbum } from "@/features/courses/album-search";
import { canEditCenterArt } from "./center-rights";
import { useCoverMedia } from "./cover-media";
import { BroadcastZone } from "@/features/broadcast/broadcast-zone";
import { SuccessPath } from "./success-path";
import { CrownIcon } from "@/ui/crown-icon";
import { AmwayIcon, ESpringIcon } from "@/ui/brand-icons";
import { BroadcastComposer, type BroadcastTarget } from "@/features/broadcast/broadcast-composer";
import { ScheduleCard, TrafficBox, useCenterSchedules } from "./center-schedule";
import { CenterTile } from "./center-tile";
import { lessonPickMatch, lessonSharerKeys, pickedPeople } from "./category-sheet";
import { parseUnitFilter, UnitFilter, unitFilterPass, type UnitFilterValue } from "./unit-filter";
import { flashMode } from "./mode-flash";
import { collapseZones, openZone, toggleZone, useOpenZone } from "./zone-accordion";
import { ZoneMoveSheet, zoneLabel } from "./zone-move-sheet";
import { type CourseViewMode } from "./view-toggle";
import { PeopleGrid, type PeopleFilter } from "./people-grid";
import { personKey } from "@/lib/rotate";
import { ChapterList, type ChapterItem } from "./chapter-list";
import { canWatchCourse } from "./lock-reason";
import { suggestTerms, type SearchLesson } from "./course-search";
import { recallQuery, useRememberedQuery } from "@/lib/search-memory";
import { useSearchEngine } from "@/features/search/use-search-engine";
import { SceneHits } from "./scene-hits";
import { SemanticExtras } from "@/features/search/semantic-extras";
import { useSearchVoice } from "./search-box";
import { CourseToolbar } from "./course-toolbar";
import { groupBySeries, orderGroups, sortCourses, type SeriesGroup } from "./sort";
import { useApi, useSession } from "@/state/session";
import { useUiConfig } from "@/state/ui-config";
import { centerTabsFor, normalizeCenterTabs } from "@/api/client";
import { portraitColumns, tileColumns } from "@/theme/layout";
import { useTheme } from "@/theme/theme";
import { minTouch, radius, space } from "@/theme/tokens";
import { AppText, Card, SegmentTabs, EmptyState, LoginPrompt, ErrorView, ListRow, LoadingView, LoadingLadybug, Screen, TopBar, TopBarButton } from "@/ui";

const ALL = "";
const MODE_KEY = "hglobal:learn:course-view-mode";
const UNIT_FILTER_KEY = "hglobal:learn:unit-filter-v4"; // v4：預設＝主題、總結打開（杜杜龍 2026-12-08）；2026-12-09 起公司關閉＝不篩選
const UNIT_FILTER_DEFAULT: UnitFilterValue = "speaker+summary"; // 公司眼睛關閉＝不篩選（杜杜龍 2026-12-09），已存的舊值 nocompany 讀到會忽略
const OLD_SPEAKER_KEY = "hglobal:learn:speaker-only";
const GAP = space.md;

/**
 * 全部課程清單。initialCategory／initialCenter／series 由網址（短網址、?category=、?center=、?series=）帶入。
 * 「中心」下拉：選了中心，下方先顯示該中心的首頁圖（有上傳才有），只列該中心主辦的課程。
 * 管理者（總部、會長、音控、小編）另外看得到自己能管的「未上架」課程（標示未上架）、最下面可展開「已封存」、右下角「＋新增教材」（往上展開：新增課程／新增清單）。
 */
/**
 * 「教育中心」分類方式已永久移除（杜杜龍 2026-12-05）：右上角只剩「所有系列」「單元」兩種檢視，沒有「所有中心」清單頁（舊網址 /courses?view=centers 當成一般寰宇大學）。
 * 中心專屬頁仍在：從「寰宇教育中心」專區的中心卡、中心短網址、/courses?center= 進入（內部用 mode "center" 表示「正在看某個中心」）；離開中心頁一律回到「所有系列」。
 */
type ViewMode = CourseViewMode | "center";
export function CoursesView({ initialCategory = "", initialCenter = "", inStack = false, focusKey = "" }: { /** 從清單頁返回：要定位到的卡片（s:系列名 或 c:課程編號），一律用「所有系列」檢視。 */ focusKey?: string; initialCategory?: string; initialCenter?: string; inStack?: boolean }) {
  const { data, error, loading, reload } = useApi<CourseSummary[]>("/courses");
  const { member } = useSession();
  useCenterNames(); // 中心名稱有更新時重新畫
  const manager = canManageCourses(member);
  const adminList = useApi<CourseSummary[]>(manager ? "/admin/courses" : null);
  const centerArt = useApi<CenterArt[]>("/center-art");
  const centerInfo = useApi<Record<string, string>>(member ? "/center-info" : null); // 各中心地址（中心沒有課程時的提示用）
  const centerAddrUrl = useApi<Record<string, string>>(member ? "/center-address-url" : null); // 地址的地圖網址（杜杜龍 2026-12-11）
  const centerParking = useApi<Record<string, string>>(member ? "/center-parking" : null); // 各中心停車資訊（課表卡地址下方，杜杜龍 2026-12-11）
  // 已選的分類（可複選；多個＝同時有這些分類）。空陣列＝全部分類。
  const [selCats, setSelCats] = useState<string[]>(initialCategory ? initialCategory.split("、").filter(Boolean) : []);
  const category = selCats.join("、");
  const [catOpen, setCatOpen] = useState(false);
  // 品牌篩選（杜杜龍 2026-11-18：品牌與分類分開，單選）；null＝全部品牌。
  const brandList = useApi<{ id: string; name: string }[]>("/brands");
  const [brandSel, setBrandSel] = useState<string | null>(null);
  // 獎銜篩選（杜杜龍 2026-12-08，分類面板第三頁）：看每一堂的分享者獎銜（含第二、三位分享者）；單選；和分類、品牌三選一。null＝不篩選。
  const [rankSel, setRankSel] = useState<string[]>([]); // 獎銜／職稱（可複選，杜杜龍 2026-12-11）
  const [center, setCenter] = useState(initialCenter || ALL);
  useEffect(() => {
    if (initialCategory) setSelCats(initialCategory.split("、").filter(Boolean));
  }, [initialCategory]);
  useEffect(() => {
    if (initialCenter) {
      setCenter(initialCenter);
      setMode("center"); // 從課程卡的「XX主辦」或中心短網址進來＝直接看該中心
    }
  }, [initialCenter]);
  // 網頁：網址列跟著篩選變：只選分類或只選中心＝該短網址（有設定才換）；兩個都選＝/courses?center=…&category=…；都沒選＝/courses。
  const links = useApi<{ kind: string; value: string; slug: string }[]>("/short-links");
  // 專區標題的資料（和下方各專區元件用同一份快取）：到齊才一起顯示。
  const gateSuccess = useApi<unknown>(member ? "/my/success-path" : null);
  const gateAlbums = useApi<unknown>("/albums");
  const gateHomework = useApi<unknown>("/homework/total");
  const urlFor = (cat: string, cen: string) => {
    const slugOf = (kind: string, v: string) => links.data?.find((l) => l.kind === kind && l.value === v)?.slug;
    let url = "/courses";
    if (cat !== ALL && cen !== ALL) url = `/courses?center=${encodeURIComponent(cen)}&category=${encodeURIComponent(cat)}`;
    else if (cen !== ALL) url = slugOf("center", cen) ? `/${slugOf("center", cen)}` : `/courses?center=${encodeURIComponent(cen)}`;
    else if (cat !== ALL) url = slugOf("category", cat) ? `/${slugOf("category", cat)}` : `/courses?category=${encodeURIComponent(cat)}`;
    return url;
  };
  const syncUrl = (cat: string, cen: string) => {
    if (Platform.OS !== "web" || typeof window === "undefined") return;
    window.history.replaceState(window.history.state, "", urlFor(cat, cen));
    // 中心頁那一筆紀錄的網址被換掉（例如中心短網址載入後改用短網址）：記下新網址，返回時才認得出「還在中心頁」。
    if (cen !== ALL && pushedRef.current) centerUrlRef.current = window.location.pathname + window.location.search;
  };
  // 用下拉選了某個分類：課程呈現自動跳到「單元」（章節）模式；回到「全部分類」就恢復原本的模式。
  const [modeBeforeCat, setModeBeforeCat] = useState<CourseViewMode | null>(null);
  const pickCategory = (vs: string[]) => {
    setSelCats(vs);
    if (vs.length) (setBrandSel(null), setRankSel([])); // 分類、品牌、獎銜只能三選一（杜杜龍 2026-12-07／12-08）
    if (vs.length && mode !== "chapter" && mode !== "people") {
      // 「人物」頁篩選＝留在人物、只列出符合的人（杜杜龍 2026-12-11）
      setModeBeforeCat(mode === "center" ? "series" : mode);
      setMode("chapter");
      flashMode("chapter", c.accent);
    } else if (!vs.length && !brandSel && !rankSel.length && modeBeforeCat) {
      setMode(modeBeforeCat);
      flashMode(modeBeforeCat, c.accent);
      setModeBeforeCat(null);
    }
    syncUrl(vs.join("、"), vs.length ? ALL : center);
  };
  // 搜尋（杜杜龍 2026-11-20）：不論在哪一個模式按搜尋，一律自動切到「單元」模式的搜尋介面；離開搜尋＝點上方模式鈕，或輸入框已空時按 ✕（2026-12-08：有文字時 ✕ 只清文字）。
  const openSearch = () => {
    setWantIndex(true);
    setSearchOpen(true);
    // 「人物」頁按搜尋＝留在人物、只搜人物列表用到的欄位（名字、暱稱、職稱、中心、獎銜；杜杜龍 2026-12-10）。
    if (mode !== "chapter" && mode !== "people") {
      setMode("chapter");
      setShuffleSeed(Math.floor(Math.random() * 2 ** 31));
      flashMode("chapter", c.accent);
    }
  };
  const pickBrand = (id: string | null) => {
    setBrandSel(id);
    if (id) setRankSel([]);
    // 分類和品牌只能二選一（杜杜龍 2026-12-07）：選了品牌就清掉分類（不動模式，品牌一樣看「單元」）。
    if (id && selCats.length) {
      setSelCats([]);
      syncUrl("", ALL);
    }
    if (id && mode !== "chapter" && mode !== "people" && !selCats.length) {
      setModeBeforeCat(mode === "center" ? "series" : mode);
      setMode("chapter");
      flashMode("chapter", c.accent);
    } else if (!id && !selCats.length && !rankSel.length && modeBeforeCat) {
      setMode(modeBeforeCat);
      flashMode(modeBeforeCat, c.accent);
      setModeBeforeCat(null);
    }
  };
  // 獎銜（杜杜龍 2026-12-08）：做法和品牌一樣——選了就清掉分類、品牌，切到「列表」（單元）；清除時回到原本的模式。
  const pickRank = (picks: string[]) => {
    setRankSel(picks);
    if (picks.length) {
      setBrandSel(null);
      if (selCats.length) {
        setSelCats([]);
        syncUrl("", ALL);
      }
      if (mode !== "chapter" && mode !== "people") {
        setModeBeforeCat(mode === "center" ? "series" : mode);
        setMode("chapter");
        flashMode("chapter", c.accent);
      }
    } else if (!selCats.length && !brandSel && modeBeforeCat) {
      setMode(modeBeforeCat);
      flashMode(modeBeforeCat, c.accent);
      setModeBeforeCat(null);
    }
  };
  // 「寰宇教育中心」專區：點中心卡片＝進入該中心的專屬頁。
  const openCenter = (v: string) => {
    setMode("center");
    setCenter(v);
    syncUrl(category, v);
  };
  // 離開中心專屬頁：一律回到「所有系列」（「教育中心」分類方式已移除，杜杜龍 2026-12-05）。
  const leaveCenter = () => {
    setMode("series");
    setCenter(ALL);
    syncUrl(category, ALL);
  };
  const [newOpen, setNewOpen] = useState<AddKind | null>(null);
  const [artOpen, setArtOpen] = useState(false);
  // 中心頁編輯狀態（杜杜龍 2026-12-09）：EDM 與相簿的移動、刪除、交換等按鈕只在按下上方「編輯」後才出現，避免誤觸；中心資料面板改由編輯狀態下的「設定」鈕打開。
  const [centerEditing, setCenterEditing] = useState(false);
  const [showArchived, setShowArchived] = useState(false);
  const [boxW, setBoxW] = useState(0);
  // 搜尋：放大鏡展開後，每打一個字就即時過濾下方清單並列出關聯詞；搜尋時不受分類限制。
  const [searchOpen, setSearchOpen] = useState(() => !!recallQuery("maker")); // 返回時有記住的搜尋字就保持展開
  const [q, setQ] = useRememberedQuery("maker"); // 點了搜尋結果再按返回，回到剛剛的搜尋結果
  const [picked, setPicked] = useState("");
  // 顯示模式：系列（封面牆）／章節（一堂一列）；記住上次的選擇。
  const [mode, setMode] = useState<ViewMode>("series");
  useEffect(() => {
    AsyncStorage.getItem(MODE_KEY)
      // 只記住「所有系列」「單元」「人物」；從中心網址進來不套用。
      .then((v) => (v === "chapter" || v === "series" || v === "people") && !initialCenter && !focusKey && setMode(v))
      .catch(() => undefined);
  }, []);
  // 「單元」模式的三個勾選篩選（主講人／短片／總結；短片不能與另外兩個並存）：記住上次的選擇；舊版「只顯示主講人」的設定轉成「只看主講」。
  const [unitFilter, setUnitFilter] = useState<UnitFilterValue>(UNIT_FILTER_DEFAULT);
  useEffect(() => {
    AsyncStorage.multiGet([UNIT_FILTER_KEY, OLD_SPEAKER_KEY])
      .then(([[, v]]) => setUnitFilter(v ? parseUnitFilter(v) : UNIT_FILTER_DEFAULT))
      .catch(() => undefined);
  }, []);
  const pickUnitFilter = (v: UnitFilterValue) => {
    setUnitFilter(v);
    setShuffleSeed(Math.floor(Math.random() * 2 ** 31)); // 每按一次眼睛就重新隨機排列（杜杜龍 2026-12-07）
    AsyncStorage.setItem(UNIT_FILTER_KEY, v).catch(() => undefined);
  };
  const pickMode = (m: CourseViewMode) => {
    // 搜尋中點上方模式鈕＝離開搜尋（✕ 只清文字不再關閉搜尋，杜杜龍 2026-12-08）。
    if (searchOpen) {
      sv.voice.stop();
      setSearchOpen(false);
      setQ("");
      setPicked("");
    }
    setMode(m);
    setCenter(ALL);
    trackFeature("view_mode");
    flashMode(m, c.accent);
    syncUrl(category, ALL);
    if (m === "chapter") {
      setWantIndex(true);
      setShuffleSeed(Math.floor(Math.random() * 2 ** 31)); // 切到章節模式就重新洗牌
    }
    if (m === "people") setShuffleSeed(Math.floor(Math.random() * 2 ** 31)); // 「人物」和列表同一規則：原地再點一次也重新洗牌（杜杜龍 2026-12-07）
    AsyncStorage.setItem(MODE_KEY, m).catch(() => undefined);
  };
  // 每一次點底部選單的「課程」（杜杜龍 2026-11-21）：不論目前在哪一頁，一律回到寰宇大學「所有系列」檢視（模式、中心、搜尋、分類、品牌篩選全部還原）。
  const resetAll = () => {
    setMode("series");
    setCenter(ALL);
    setSearchOpen(false);
    setQ("");
    setPicked("");
    setModeBeforeCat(null);
    setSelCats([]);
    setBrandSel(null);
    setRankSel([]);
    syncUrl(ALL, ALL);
    AsyncStorage.setItem(MODE_KEY, "series").catch(() => undefined);
  };
  useEffect(() => {
    if (inStack) return;
    if (consumeCoursesReset()) resetAll(); // 從課程內頁按選單回來：畫面是新建立的，補做還原
    return onCoursesReset(() => {
      clearCoursesReset();
      resetAll();
    });
  }); // eslint-disable-line react-hooks/exhaustive-deps
  // 告訴底部選單：課程主畫面現在是不是主頁（不是就顯示「再按一次返回主頁」提示，杜杜龍 2026-12-08）。
  const homeKey = `${mode}|${center}|${searchOpen ? 1 : 0}|${selCats.join(",")}|${brandSel ?? ""}|${rankSel.join(",")}`;
  const isHome = mode === "series" && center === ALL && !searchOpen && !selCats.length && !brandSel && !rankSel.length;
  useEffect(() => {
    if (!inStack) setCoursesHome(isHome, homeKey);
  }, [inStack, isHome, homeKey]);
  const [, setWantIndex] = useState(false);
  const chapterMode = mode === "chapter" && !q.trim(); // 有搜尋字時一律顯示引擎的教材卡結果（杜杜龍 2026-11-25）
  // 人物名單（獎銜／職稱面板的人數、人物頁、列表頁篩選共用同一份；杜杜龍 2026-12-11）：開面板或選了獎銜／職稱才讀。
  const peopleList = useApi<{ people: PersonCard[] }>(member && (catOpen || rankSel.length) ? "/people/list" : null);
  const searchData = useApi<{ lessons: SearchLesson[] }>(chapterMode || catOpen || (mode === "people" && (selCats.length || brandSel)) ? "/search-index" : null); // 分類面板的「獎銜」頁要算每個獎銜有幾堂
  const { c } = useTheme();
  const { config, reload: reloadConfig } = useUiConfig();
  // 卡片排序模式（杜杜龍 2026-11-18：方案 2，◀ ▶ 與相鄰交換）：只有超級管理員、只在「所有系列」；課程系列與清單專區各排各的。
  const [sortMode, setSortMode] = useState(false);
  const [orderOverride, setOrderOverride] = useState<string[] | null>(null);
  // 公開清單只取「已上架」（學習中用的下架封存課程不放這裡）；管理者再加上自己能管的未上架課程。
  const merged = useMemo(() => {
    // 私密連結的課程不放在任何清單（開過的人只在「學習中」看得到）。
    const pub = (data ?? []).filter((x) => x.status === "published" && x.viewScope !== "link_login" && x.viewScope !== "link_guest");
    const ids = new Set(pub.map((x) => x.id));
    return [...pub, ...(adminList.data ?? []).filter((x) => x.status === "draft" && !ids.has(x.id))];
  }, [data, adminList.data]);
  const courses = useMemo(() => sortCourses(merged, member, config.sortGroups), [merged, member, config.sortGroups]);
  // 兩頁內容互不重複（杜杜龍 2026-11-15）：「寰宇教育中心」頁只有「中心課程」，「相同系列」「單元」只有一般課程。
  // 「寰宇教育中心」頁＝主辦單位含中心的課程；「相同系列」「單元」＝總部主辦的課程，加上所有有指定「系列」標籤的課程（不論主辦單位）。
  // 中心模式：中心課程；「寰宇總部」中心卡另外包含主辦單位只有寰宇總部的課（它們沒有主辦中心，杜杜龍 2026-12-09）。
  const pool = useMemo(() => courses.filter((x) => (mode === "center" ? !!x.centerCourse || (isHqCenter(center) && isHqCard(x)) : !x.centerCourse || !!x.series?.trim())), [courses, mode, center]);
  // 分類下拉＝「關鍵字管理」的分類清單（同步，沒有課程使用的分類也要列出）；載入前先用課程上出現過的分類。
  // 「地區教育中心」不放進下拉（杜杜龍 2026-11-15）；課程上的這個標籤仍保留，只是不當篩選項目。
  const categoryList = useApi<string[]>("/categories");
  // 每個分類的統計（數字一律是章節＝堂數，不是課程數；杜杜龍 2026-11-15）：全部幾堂、我「學習中」（已開通）幾堂、未上架幾堂（管理者才看得到未上架的課）、最近 7 天有沒有新增的課程。
  const catStats = useMemo(() => {
    const weekAgo = Date.now() - config.app.freshDays * 24 * 3600 * 1000; // 「新」標籤：幾天內建立（設定 > APP 數值設定）
    const stats = new Map<string, { n: number; learning: number; draft: number; fresh: boolean }>();
    // 清單項目與順序在所有模式一致（杜杜龍 2026-11-15）：來源＝關鍵字管理的分類清單＋所有課程用過的分類，「未分類」固定列在最後；數字（堂數）也一律是全站總堂數，三個模式完全相同。
    const names = new Set([...(categoryList.data ?? []), ...courses.flatMap(cats), NONE]);
    for (const name of names) {
      if (!name) continue;
      const mine = courses.filter((x) => (name === NONE ? !cats(x).length : cats(x).includes(name)));
      stats.set(name, {
        n: lessonsOf(mine),
        learning: lessonsOf(mine.filter((x) => x.enrollment === "opened")),
        draft: lessonsOf(mine.filter((x) => x.status === "draft")),
        fresh: mine.some((x) => x.createdAt && Date.parse(x.createdAt) >= weekAgo),
      });
    }
    return stats;
  }, [courses, categoryList.data, config.app.freshDays]);
  // 順序：以「全部課程」的堂數由多到少（同數量依名稱），與目前是哪個模式無關，所以每個模式的清單順序都一樣；「未分類」固定最後。
  const categories = useMemo(() => {
    const total = (name: string) => lessonsOf(courses.filter((x) => (name === NONE ? !cats(x).length : cats(x).includes(name))));
    const weight = new Map([...catStats.keys()].map((k) => [k, total(k)]));
    return [...catStats.keys()].sort((a, b) => Number(a === NONE) - Number(b === NONE) || weight.get(b)! - weight.get(a)! || a.localeCompare(b, "zh-Hant"));
  }, [catStats, courses]);
  // 中心清單：只以會員中心（中央）為準，每個中心都列出，沒有中心課程的顯示 0 堂（杜杜龍 2026-11-15）；不混入本地資料。
  const centerList = useApi<string[]>("/centers"); // 沒登入的訪客也讀得到（最近一次成功的副本）
  const centers = centerList.data ?? [];
  const normCenter = (v: string) => v.normalize("NFKC").trim().replace(/\s+/g, " ").toLowerCase();
  // 中心只在「中心模式」才篩選；其他模式一律看全部中心。
  const activeCenter = mode === "center" ? center : ALL;
  // 中心頁右下角＋預設隱藏、按「編輯」才出現（杜杜龍 2026-12-10）：看得到＋的人（新增教材卡、上傳 EDM／相片／課表、公告）都有「編輯」鈕；
  // 中心圖、EDM 與相簿的修改仍只給 canEditArt（下面都寫成 canEditArt && centerEditing）。
  const centerAddKinds = useCenterAddKinds(activeCenter);
  // 「中心」鈕（杜杜龍 2026-12-06）：進入「我所屬的中心」卡首頁；會員沒設定中心、或不是會員中心（中央）清單裡的中心（非寰宇體系的自訂中心）＝不顯示。
  // 中心還在審核中的新會員（杜杜龍 2026-12-17 回報張宇舜沒有「中心」鈕）：member.center 只有「審核通過」的中心，審核中是空的；
  // 這時改讀本人會員資料裡填的中心（審核中的值優先），一樣要在中央清單裡才顯示。
  const myProf = useApi<{ fields?: { education_center?: { value?: string; pending?: string | null } } }>(member && !member.center && !member.demo ? "/me/central-profile" : null);
  const myCenterText = member?.center || myProf.data?.fields?.education_center?.pending || myProf.data?.fields?.education_center?.value || "";
  const myCenter = myCenterText ? centers.find((n) => normCenter(n) === normCenter(myCenterText)) : undefined;
  const goMyCenter = myCenter ? () => openCenter(myCenter) : undefined;
  const inCategory = (x: CourseSummary) => matchesCats(x, selCats) && (!brandSel || (x.brandIds ?? []).includes(brandSel) || x.brandId === brandSel);
  // 「人物」頁的篩選（杜杜龍 2026-12-11：篩選結果留在人物頁）：分類／品牌＝在符合的課程裡上過台的人；獎銜／職稱＝那個人自己的獎銜、職稱。
  const peopleFilter = useMemo<PeopleFilter | null>(() => {
    if (mode !== "people") return null;
    if (rankSel.length) {
      // 獎銜／職稱：以這個人目前的獎銜、職稱為準（人物頁名單本身的欄位），和面板上的人數同一個來源（杜杜龍 2026-12-11；可複選）。
      return { picks: rankSel };
    }
    if (!selCats.length && !brandSel) return null;
    const ids = new Set(courses.filter(inCategory).map((x) => x.id));
    const names = new Set<string>();
    for (const l of searchData.data?.lessons ?? []) if (ids.has(l.courseId)) for (const n of [l.sharer, ...(l.extraSharers ?? []).map((x) => x.name)]) if (personKey(n)) names.add(personKey(n));
    return { names, loading: !searchData.data };
  }, [mode, rankSel, selCats, brandSel, courses, searchData.data]); // eslint-disable-line react-hooks/exhaustive-deps
  // 中心卡右下角的數字與排序（杜杜龍 2026-12-09，取代 2026-11-16 只算課程教材數）：該中心「所有內容」都算——
  // EDM 張數＋列表單元數（和中心頁「列表」分頁同一個東西）＋課表張數，由多到少排，同數量依名稱。數字由後端一次算好（/center-counts）；
  // 還沒讀到時先用舊算法（課程內含的教材數）頂著。
  const centerNums = useApi<Record<string, { lessons: number; edm: number; schedules: number }>>("/center-counts");
  const centerCounts = useMemo(
    () =>
      centers
        .filter((name) => !HIDDEN_FROM_CENTER_LIST.has(normCenter(name))) // 杜杜龍 2026-11-17：「安麗公司」不顯示在中心清單（仍可當主辦單位）
        .map((name) => {
          const n = centerNums.data?.[centerKeyOf(name)];
          if (centerNums.data) return { name, materials: n ? n.edm : 0 }; // materials＝中心卡與專區標題列的數字：唯一只算 EDM 張數（綁定課程的＋單純上傳的 EDM 圖；列表單元、課表都不算，杜杜龍 2026-12-13）
          const mine = courses.filter((x) => x.centerCourse && x.hasMaterial && normCenter(x.hostCenter) === normCenter(name) && isCenterOwnCard(x)); // 有勾指導單位的卡不算中心的課（杜杜龍 2026-12-08）
          return { name, materials: mine.reduce((m, x) => m + x.materialCount, 0) };
        })
        .sort((a, b) => b.materials - a.materials || a.name.localeCompare(b.name, "zh-Hant")),
    [centers, courses, centerNums.data],
  );
  const art = activeCenter !== ALL ? centerArt.data?.find((a) => a.centerKey === centerKeyOf(activeCenter) || a.center === activeCenter) : undefined;
  const canEditArt = activeCenter !== ALL && canEditCenterArt(member, activeCenter);
  const archived = (adminList.data ?? []).filter((x) => x.status === "archived" && (activeCenter === ALL || cardInCenter(x, activeCenter, normCenter)));
  // 中心頁不出現有勾「指導單位」的卡（杜杜龍 2026-12-08：不應該在中心卡的任何頁面出現——重播、縮圖、列表、附件、已封存都一樣）
  // 「寰宇總部」中心卡相反：只列指導單位或主辦單位是寰宇總部的卡（杜杜龍 2026-12-09，center-list-ids.ts 的 cardInCenter）。
  const inCenter = (x: CourseSummary) => activeCenter === ALL || cardInCenter(x, activeCenter, normCenter);
  // 搜尋引擎：與至尊模式是同一個模組（features/search/use-search-engine.ts，杜杜龍 2026-11-25：同樣的關鍵字兩邊結果要一樣）。
  // 有搜尋字時，結果一律是引擎排好的教材卡（不受分類、中心限制）＋其他類別的相近項目；章節模式只在沒搜尋字時使用。
  const eng = useSearchEngine(q, courses);
  const { semantic, phonetic } = eng;
  const searchIndex = eng.searching ? eng.index : null; // 輸入時的關聯詞建議
  const matched = useMemo(() => (eng.searching ? new Set(eng.results.map((x) => x.id)) : null), [eng.searching, eng.results]);
  const terms = searchIndex && q.trim() && q !== picked ? suggestTerms(searchIndex, q) : [];
  // 搜尋時不受兩頁分流限制（搜得到所有課程）；其餘只看目前這一頁的課程。
  const filtered = eng.searching ? eng.results : pool.filter((x) => inCategory(x) && inCenter(x));
  const list = filtered;
  const pickTerm = (text: string) => {
    const head = q.trim().split(/\s+/).slice(0, -1).join(" ");
    const next = head ? `${head} ${text}` : text;
    setQ(next);
    setPicked(next);
  };
  // 選了某個中心：該中心的課程一門一張平鋪，同系列也不合併（杜杜龍 2026-11-15）。
  const flat = mode === "center" && center !== ALL;
  const settled = (r: { data: unknown; error: unknown }) => r.data != null || !!r.error;
  const gateWait = mode === "series" && !matched && !flat && !q.trim() && !!data && !((!member || settled(gateSuccess)) && settled(gateAlbums) && settled(gateHomework));
  const seriesSettings = useSeriesSettings();
  const groups = useMemo(() => {
    if (flat) return list.map((x) => ({ key: `c:${x.id}`, nearest: x, sessions: [x] }));
    // 系列卡（杜杜龍 2026-11-19）：「未分類」與關掉「顯示在所有系列」的系列只有超級管理員看得到；系列裡的卡都被隱藏就整張系列卡不出現。
    // 搜尋時不受這些限制（搜得到所有課程）。
    const all = groupBySeries(list, pool);
    const shown = matched ? all : all.filter((g) => (!g.nearest.series || seriesSettings.listed(g.nearest.series)) && (seriesSettings.admin || g.sessions.some((x) => !x.seriesHidden)));
    return matched && !chapterMode ? shown : orderGroups(shown, orderOverride ?? config.seriesOrder ?? []);
  }, [flat, list, pool, config.seriesOrder, orderOverride, matched, chapterMode, seriesSettings]);
  // 系列檢視分兩個區塊（杜杜龍 2026-11-17 方案 A）：課程系列、清單專區（整組都是清單類別的）。
  const zoneSections = useMemo(() => ZONES.map((z) => ({ zone: z.id, items: flat ? [] : groups.filter((g) => g.nearest.zone === z.id) })), [flat, groups]);
  // 中心頁的「課程｜清單」切換（杜杜龍 2026-11-21 方案 A）：兩種都有才顯示切換，只有一種就直接顯示那一種。
  // 杜杜龍 2026-11-21：中心頁第一個分頁是「相簿」（與封面輪播同一份資料）；預設仍停在課程，課程與清單都沒有時預設相簿。
  const [kindTab, setKindTab] = useState<"album" | "schedule" | "course" | "list" | "files" | "amway" | "photos" | "traffic">("course");
  const nList = flat ? groups.filter((g) => g.nearest.isList).length : 0;
  const nCourse = flat ? groups.length - nList : 0;
  const centerPage = flat && activeCenter !== ALL;
  // 中心頁三個分頁一律都在（相簿、EDM、清單），不顯示數量（杜杜龍 2026-11-21）；沒點過時才依內容挑預設。
  const [tabPicked, setTabPicked] = useState(false);
  // 每次進入中心卡（換中心、或離開後再進來）第一頁一律是「課表」（杜杜龍 2026-12-16，全部中心統一）：清掉上一個中心點過的分類標籤。
  // 從中心卡點進課程再返回（中心沒變）則維持剛才看的分類標籤。
  useEffect(() => {
    setTabPicked(false);
    setKindTab("course");
  }, [activeCenter]);
  // 杜杜龍 2026-11-21：EDM＝該中心所有卡片的縮圖格；清單＝同樣這批卡片改成清單列表（一列一張）；相簿＝照片。沒有任何卡片時預設相簿。
  // 中心頁沒點過分頁時一律停在第一個「EDM」（照片；杜杜龍 2026-11-23），不再依有沒有卡片挑預設。
  const cm = useCoverMedia("center", activeCenter === ALL ? null : activeCenter);
  const artGate = useArtGate(); // 非寰宇限制：中心 EDM／相簿不能點開大圖的原因（杜杜龍 2026-12-16）
  // 中心卡分類標籤（杜杜龍 2026-12-09，最後決定：全部中心卡共用）：名稱、順序、隱藏由超級管理員在中心頁「編輯 › 設定 › 分類標籤」設定（畫面設定 centerTabs）。
  // 預設打開「課表」（杜杜龍 2026-12-09，全部中心卡一樣，取代原本預設 EDM）；課表被隱藏（例如寰宇總部）就開 EDM，再沒有就開第一個。
  // 寰宇總部只留 EDM、相簿（杜杜龍 2026-12-09，centerTabsFor）。
  // 中心頁「檔案」分類標籤（杜杜龍 2026-12-08，與課程頁同一套）：這個中心的卡片裡有勾「開新視窗下載」的檔案／連結才顯示，沒有內容就隱藏。
  const centerCardIds = useMemo(() => (centerPage ? centerListIds(groups.map((g) => g.nearest), activeCenter) : []), [centerPage, groups, activeCenter]);
  const hasCenterFiles = useHasFiles(centerCardIds, data);
  const hasCenterAmway = useHasAmway(centerCardIds); // 「安麗行動大學」分類（杜杜龍 2026-12-11）：有這個網域的連結才出現，排在「附件」（沒有就「列表」）後面
  const centerTabs = useMemo(() => centerTabsFor(normalizeCenterTabs(config.centerTabs), isHqCenter(activeCenter)), [config.centerTabs, activeCenter]);
  const firstCenterTab = centerTabs.some((x) => x.key === "traffic") ? "traffic" : centerTabs.some((x) => x.key === "schedule") ? "schedule" : centerTabs.some((x) => x.key === "album") ? "album" : (centerTabs.find((x) => x.key !== "files")?.key ?? "album");
  const autoTab: "album" | "schedule" | "course" | "list" | "files" | "amway" | "photos" | "traffic" = centerPage ? firstCenterTab : kindTab === "list" ? "list" : "course";
  const pickedOk = kindTab === "course" || centerTabs.some((x) => x.key === kindTab) || (kindTab === "amway" && hasCenterAmway);
  const tab: "album" | "schedule" | "course" | "list" | "files" | "amway" | "photos" | "traffic" = centerPage && tabPicked && pickedOk ? kindTab : autoTab;
  // 有勾「指導單位」的卡（課程卡、清單卡）不算中心自己的卡（杜杜龍 2026-12-08）：中心頁的列表、縮圖、檔案都不列（以後新增的也一樣）。
  const flatShown = useMemo(() => (centerPage ? groups.filter((g) => isHqCenter(activeCenter) || isCenterOwnCard(g.nearest)) : groups), [centerPage, groups, activeCenter]);
  const [moveTo, setMoveTo] = useState<Zone | null>(null);
  // 專區同時只展開一個（杜杜龍 2026-12-05，zone-accordion.ts）：展開某個，其他自動收起。
  const openKey = useOpenZone();
  // 「寰宇教育中心」專區的中心卡隨機排列（杜杜龍 2026-12-16）：每展開一次換一次順序。用「名稱＋這次展開的亂數」算排序值，
  // 資料重新載入時順序不跳動，只有收合後再展開才重新洗牌。
  const centersOpen = openKey === "centers";
  const [centerSeed, setCenterSeed] = useState(() => Math.random());
  useEffect(() => {
    if (centersOpen) setCenterSeed(Math.random());
  }, [centersOpen]);
  const shuffledCenters = useMemo(() => {
    const rank = (name: string) => {
      let h = Math.floor(centerSeed * 2 ** 31) ^ 0x9e3779b9;
      for (let i = 0; i < name.length; i++) h = Math.imul(h ^ name.charCodeAt(i), 2654435761);
      return (h ^ (h >>> 15)) >>> 0;
    };
    return [...centerCounts].sort((a, b) => rank(a.name) - rank(b.name));
  }, [centerCounts, centerSeed]);
  // 每一次進入課程頁，各專區標題都是收合狀態（杜杜龍 2026-12-06）；從清單頁返回定位某張卡（focusKey）時不收。
  useFocusEffect(
    useCallback(() => {
      if (!focusKey) collapseZones();
    }, [focusKey]),
  );
  // 搜尋或篩選（分類、品牌）時，專區一律展開顯示結果，不然結果會被收合藏起來；不改變記住的收合狀態。
  const narrowing = !!matched || selCats.length > 0 || !!brandSel;
  const zoneOpen = (key: string) => narrowing || openKey === key;
  // 從清單頁返回要定位到某張卡：那張卡所在的專區要先展開，否則卡片不會出現、定位不到。
  // 每個 focusKey 只展開一次（杜杜龍 2026-11-21 回報專區按「收合」收不起來：groups 每次重算都會再執行一次，把剛收合的專區又打開）。
  const focusDone = useRef<string | null>(null);
  useEffect(() => {
    if (!focusKey || focusDone.current === focusKey) return;
    const zone = groups.find((g) => g.key === focusKey)?.nearest.zone;
    if (!zone) return;
    focusDone.current = focusKey;
    openZone(zone);
  }, [focusKey, groups]);
  /** 在同一個區塊裡把第 i 張跟相鄰的交換，立刻更新畫面、背景存檔；失敗就還原。 */
  useEffect(() => setOrderOverride(null), [config.seriesOrder]);
  const canSort = isSuperAdmin(member) && mode === "series" && !flat && !matched;
  const canMove = canSort;
  const latestOrder = useRef<string[] | null>(null);
  const saving = useRef(false);
  // 最下面整列功能色帶的順序（杜杜龍 2026-12-21）：沒列到的照預設順序接在後面；按 ▲▼ 立刻換位、背景存檔。
  const [bandOverride, setBandOverride] = useState<string[] | null>(null);
  const bandKeys = useMemo(() => {
    const base = ["success", "hglobal", "centers", "amway_material", "amway_brand", "album", "recipe", "files", "space", "homework"]; // 每一列都能排（杜杜龍 2026-12-21）；space＝Line雲端頻道（杜杜龍 2026-12-21）
    const saved = (bandOverride ?? config.bandOrder ?? []).filter((k) => base.includes(k));
    return [...saved, ...base.filter((k) => !saved.includes(k))];
  }, [bandOverride, config.bandOrder]);
  const moveBand = (i: number, dir: -1 | 1) => {
    const j = i + dir;
    if (j < 0 || j >= bandKeys.length) return;
    const next = [...bandKeys];
    [next[i], next[j]] = [next[j]!, next[i]!];
    setBandOverride(next);
    void api("PUT", "/admin/ui-config", { bandOrder: next }).catch(() => setBandOverride(null));
  };
  const swapCard = (zone: typeof groups, i: number, dir: -1 | 1) => {
    const j = i + dir;
    if (j < 0 || j >= zone.length) return;
    const zoneKeys = zone.map((g) => g.key);
    [zoneKeys[i], zoneKeys[j]] = [zoneKeys[j]!, zoneKeys[i]!];
    const inZone = new Set(zoneKeys);
    let k = 0;
    const full = groups.map((g) => (inZone.has(g.key) ? zoneKeys[k++]! : g.key));
    setOrderOverride(full);
    // 連續按很多下時不同時送出多個請求（會互相蓋掉、也容易失敗）：只記最新順序，前一次送完才送下一次；失敗自動重試一次。
    latestOrder.current = full;
    if (saving.current) return;
    saving.current = true;
    void (async () => {
      try {
        while (latestOrder.current) {
          const send = latestOrder.current;
          latestOrder.current = null;
          try {
            await api("PUT", "/admin/ui-config", { seriesOrder: send });
          } catch {
            await new Promise((r) => setTimeout(r, 800));
            await api("PUT", "/admin/ui-config", { seriesOrder: send });
          }
        }
        reloadConfig();
      } catch (e) {
        latestOrder.current = null;
        setOrderOverride(null);
        flashText((e as Error).message);
      } finally {
        saving.current = false;
      }
    })();
  };
  // 章節模式：符合條件的章節，不分組、不顯示系列標題，順序隨機（每次打開頁面、切到章節模式就重新洗牌；
  // 同一次瀏覽中打字搜尋、換分類時，相對順序保持不變，畫面不會跳動）。
  const [shuffleSeed, setShuffleSeed] = useState(() => Math.floor(Math.random() * 2 ** 31));
  const chapterItems = useMemo<ChapterItem[]>(() => {
    if (!chapterMode) return [];
    const byId = new Map(courses.map((x) => [x.id, x]));
    const canWatch = (x: (typeof courses)[number]) => canWatchCourse(x, member?.role === "admin");
    const rand = (id: string) => {
      let h = shuffleSeed | 0;
      for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 2654435761);
      return (h ^ (h >>> 15)) >>> 0;
    };
    const out: ChapterItem[] = [];
    const pickedKeys = rankSel.length ? pickedPeople(peopleList.data?.people, rankSel) : new Set<string>();
    for (const l of searchData.data?.lessons ?? []) {
      const co = byId.get(l.courseId);
      if (!co) continue;
      if (!inCategory(co) || !inCenter(co)) continue; // 單元頁顯示全部課程（含中心課程）；有搜尋字時不走這裡
      if (!unitFilterPass(unitFilter, l, co, { keepCompany: !!brandSel })) continue;
      // 獎銜／職稱（杜杜龍 2026-12-11 放寬）：這些人（目前是這個獎銜、職稱）講的課，加上教材上當時記的就是這個獎銜、職稱的課。
      if (rankSel.length && !lessonSharerKeys(l).some((k) => pickedKeys.has(k)) && !lessonPickMatch(l, rankSel)) continue;
      out.push({ lesson: l, course: co, locked: !canWatch(co) });
    }
    return out.sort((a, b) => rand(a.lesson.id) - rand(b.lesson.id));
  }, [chapterMode, courses, searchData.data, searchIndex, q, category, brandSel, activeCenter, member, shuffleSeed, unitFilter, rankSel, peopleList.data]); // eslint-disable-line react-hooks/exhaustive-deps
  // 一排放幾張：手機 2 張，寬一點的畫面 3 張，同一頁容納更多。
  // 一列幾張（杜杜龍 2026-11-18 大螢幕版面，theme/layout.ts）：手機＝中心頁直式 EDM 三張、其他 2～3 張；平板、電腦依寬度增加。
  const cols = flat ? portraitColumns(boxW) : tileColumns(boxW);
  const tileW = boxW ? Math.floor((boxW - GAP * (cols - 1)) / cols) : 0;
  // 從清單頁返回：捲到同一張卡（網頁版）。
  const focused = useRef(false);
  useEffect(() => {
    if (!focusKey || focused.current || !tileW || !groups.length || typeof document === "undefined") return;
    const t = setTimeout(() => {
      const el = document.getElementById(`tile-${focusKey}`);
      if (el) {
        focused.current = true;
        el.scrollIntoView({ block: "center" });
      }
    }, 300);
    return () => clearTimeout(t);
  }, [focusKey, tileW, groups.length]); // eslint-disable-line react-hooks/exhaustive-deps
  // 相簿照片的場景搜尋結果（杜杜龍 2026-11-24）：有打字時才找。
  const sceneBox = q.trim() ? (
    <>
      <SceneHits q={q} />
      <SemanticExtras items={eng.extras} />
    </>
  ) : null;
  const termsBox = terms.length ? (
      <View style={[styles.terms, { backgroundColor: c.surface, borderColor: c.border }]}>
        {terms.map((t) => (
          <Pressable key={`${t.kind}:${t.text}`} accessibilityRole="button" accessibilityLabel={`${t.kind} ${t.text}`} onPress={() => pickTerm(t.text)} style={[styles.term, { borderBottomColor: c.border }]}>
            <View style={[styles.kind, { backgroundColor: c.accentSoft }]}>
              <AppText variant="caption" style={{ color: c.accentText, fontWeight: "700" }}>
                {t.kind === "課程" ? "EDM" : t.kind /* 課程＝EDM 教材卡，關聯詞的標籤統一叫 EDM（杜杜龍 2026-11-24） */}
              </AppText>
            </View>
            <AppText variant="body" numberOfLines={1} style={{ flex: 1 }}>
              {t.text}
            </AppText>
          </Pressable>
        ))}
      </View>
    ) : null;
  const sv = useSearchVoice({ value: q, onChange: (v) => (setQ(v), setPicked("")), onOpen: openSearch });
  // 工具列＋搜尋：手機、平板、電腦網頁版一模一樣，統一用 CourseToolbar（杜杜龍 2026-12-06）。
  const filterRow = (
    <CourseToolbar
      sv={sv}
      mode={mode === "center" ? "series" : mode}
      onMode={pickMode}
      onMyCenter={goMyCenter}
      catOn={(brandSel || rankSel.length ? 1 : 0) + selCats.length > 0}
      onCat={() => setCatOpen(true)}
      onCatClear={() => { pickCategory([]); setBrandSel(null); setRankSel([]); }}
      searchOpen={searchOpen}
      q={q}
      onQ={(v) => (setQ(v), setPicked(""))}
      onClearSearch={() => {
        // ✕（杜杜龍 2026-12-08）：有文字時只清掉文字、輸入框保留；已經是空的再按一次就關閉搜尋框（留在列表）。
        if (q.trim()) { setQ(""); setPicked(""); return; }
        sv.voice.stop();
        setSearchOpen(false);
        setPicked("");
      }}
    >
      {chapterMode ? <UnitFilter value={unitFilter} onChange={pickUnitFilter} /> : null}
      {mode === "people" ? null : termsBox}
    </CourseToolbar>
  );
  // 中心專屬頁：網頁進入時多記一筆瀏覽紀錄，瀏覽器／手機的「返回」＝回到寰宇大學「所有系列」；Android 實體返回鍵同理。
  const pushedRef = useRef(false);
  const centerUrlRef = useRef(""); // 記下「中心頁」那一筆紀錄的網址
  useEffect(() => {
    if (Platform.OS !== "web" || typeof window === "undefined") return;
    if (activeCenter !== ALL && !pushedRef.current) {
      // 先把目前這一筆紀錄的網址還原成沒選中心的樣子，再另外記一筆「中心頁」：返回時才不會又被網址帶回中心頁。
      const here = window.location.href;
      // 中心專屬頁的「上一頁」＝寰宇大學（「教育中心」分類方式已移除，杜杜龍 2026-12-05；原本是所有中心的清單）。
      window.history.replaceState(window.history.state, "", urlFor(category, ALL));
      window.history.pushState({ ...(window.history.state ?? {}), hgCenter: 1 }, "", here); // 沿用導覽套件的紀錄記號（state.id），只多加一個記號，不可整個換掉
      centerUrlRef.current = new URL(here).pathname + new URL(here).search;
      pushedRef.current = true;
    } else if (activeCenter === ALL) pushedRef.current = false;
  }, [activeCenter]);
  const restoreTimer = useRef<ReturnType<typeof setTimeout> | null>(null); // 「還原中心網址」的計時器：連按返回時要取消上一個，不然會把已經離開的中心網址又寫回來
  const latest = useRef({ category, center });
  latest.current = { category, center };
  useEffect(() => {
    if (Platform.OS !== "web" || typeof window === "undefined") return;
    const onPop = () => {
      if (restoreTimer.current) (clearTimeout(restoreTimer.current), (restoreTimer.current = null));
      if (!pushedRef.current || overlayPopRecent() || sheetPopRecent()) return; // 全螢幕看圖、上拉面板用「上一頁」關閉時，不算離開中心頁
      // 退回到「中心頁」那一筆紀錄（網址還是中心頁的網址，例如從課程頁、上課頁按返回回來）＝還在中心頁，維持目前的中心；
      // 退回到它下面那一筆（網址是沒選中心的寰宇大學）才是真的離開中心頁，回到「所有系列」。
      // 用網址判斷（不用 history.state，因為導覽套件會改寫紀錄的 state）。
      if (shownUrl() === centerUrlRef.current) { // shownUrl：導覽套件處理「上一頁」時網址會暫時換回 /courses（lib/url-alias.ts）
        // 導覽套件稍後會把網址改回 /courses；等它改完再把網址還原成這個中心。
        restoreTimer.current = setTimeout(() => {
          restoreTimer.current = null;
          if (pushedRef.current) syncUrl(latest.current.category, latest.current.center); // 用最新的狀態、且仍在中心頁才還原
        }, 120);
        return;
      }
      pushedRef.current = false;
      leaveCenter();
    };
    window.addEventListener("popstate", onPop);
    return () => {
      window.removeEventListener("popstate", onPop);
    };
  }); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => void (restoreTimer.current && clearTimeout(restoreTimer.current)), []);
  const backFromCenter = () => {
    if (Platform.OS === "web" && pushedRef.current && typeof window !== "undefined") window.history.back();
    // 中心短網址（獨立頁面）直接從分享網址進來：返回寰宇大學（杜杜龍 2026-12-05，原本是所有中心清單，已移除）。
    else if (inStack) leavePage("/courses");
    else leaveCenter();
  };
  // Android 實體返回鍵：只在這個畫面是目前畫面（焦點）、而且選了中心時才攔截；課程頁蓋在上面時不攔，讓它正常返回。
  useFocusEffect(
    useCallback(() => {
      if (Platform.OS === "web" || activeCenter === ALL) return;
      const sub = BackHandler.addEventListener("hardwareBackPress", () => (leaveCenter(), true));
      return () => sub.remove();
    }, [activeCenter]), // eslint-disable-line react-hooks/exhaustive-deps
  );
  // 中心頁上方的照片：訂閱鈕＋點閱次數；往上滑時縮成窄橫幅（CenterHero）。
  useEffect(() => {
    if (activeCenter !== ALL) trackFeature("center_page");
  }, [activeCenter]);
  // 封面的訂閱鈕與點閱次數：統一用封面統計模組（cover-stats.tsx，中心、系列、課程、清單同一套）。
  const stats = useCoverStats("center", activeCenter === ALL ? null : activeCenter, `/courses?center=${encodeURIComponent(activeCenter)}`);
  const sch = useCenterSchedules(activeCenter === ALL ? "" : activeCenter);
  const [bcTick, setBcTick] = useState(0); // 新增、修改公告後加一，公告橫條重新讀取
  // 新增公告（杜杜龍 2026-11-21）：中心頁＝該中心的公告。首頁公告只在首頁點跑馬燈新增、修改（杜杜龍 2026-12-15），這裡不再有。
  const canAnnounce = activeCenter !== ALL ? canEditArt : false;
  const announceTargets: BroadcastTarget[] = activeCenter !== ALL ? [{ scope: "center", name: activeCenter, label: `${centerTitle(activeCenter)}公告` }] : [];
  // 中心 EDM 搜尋（杜杜龍 2026-11-23）：上方搜尋框輸入的字，比對 AI 從海報辨識出的文字與活動日期。
  const edmShown = useMemo(() => {
    const k = q.trim().toLowerCase();
    const hit = k ? cm.edm.filter((x) => `${x.eventDate ?? ""} ${x.text ?? ""}`.toLowerCase().includes(k)) : cm.edm;
    // 排序（杜杜龍 2026-12-08）：① AI 還沒辨識出活動日期的上傳 EDM 放最上面、最新上傳的在前；② 綁定課程的 EDM 照原本順序；
    // ③ 已辨識出日期的依活動日期新到舊（辨識完成後新的日期也要排在前面，不能因為上傳順序掉到最後）。
    const fresh = hit.filter((x) => !x.eventDate && !x.courseId).sort((a, b) => (b.createdAt ?? "").localeCompare(a.createdAt ?? ""));
    const linked = hit.filter((x) => !x.eventDate && x.courseId);
    const dated = hit.filter((x) => x.eventDate).sort((a, b) => b.eventDate!.localeCompare(a.eventDate!));
    return [...fresh, ...linked, ...dated];
  }, [cm.edm, q]);
  const centerHero =
    activeCenter !== ALL ? <CenterHero art={art} media={cm.carousel} stats={stats} title={centerTitle(activeCenter)} /> : undefined;
  const centerAddress = activeCenter !== ALL ? centerInfo.data?.[normCenter(activeCenter)] : undefined;
  const centerAddrLink = activeCenter !== ALL ? centerAddrUrl.data?.[normCenter(activeCenter)] : undefined;
  const centerPark = activeCenter !== ALL ? centerParking.data?.[normCenter(activeCenter)] : undefined;
  const archivedBlock =
    manager && archived.length ? (
      <View style={{ gap: space.sm }}>
        <Pressable accessibilityRole="button" accessibilityState={{ expanded: showArchived }} onPress={() => setShowArchived(!showArchived)} style={[styles.archHead, { borderColor: c.border }]}>
          <Ionicons name={showArchived ? "chevron-down" : "chevron-forward"} size={20} color={c.textMuted} />
          <AppText variant="body" tone="muted">
            已封存（{archived.length}）
          </AppText>
        </Pressable>
        {showArchived ? (
          <Card style={{ paddingVertical: 0 }}>
            {archived.map((x) => (
              <ListRow key={x.id} icon="archive-outline" title={x.title} subtitle={[x.hostCenter ? centerTitle(x.hostCenter) : "", x.eventStart ?? ""].filter(Boolean).join("・")} onPress={() => router.push(`/course/${x.id}`)} />
            ))}
          </Card>
        ) : null}
      </View>
    ) : null;
  useEffect(() => setCenterEditing(false), [activeCenter]); // 換中心就離開編輯狀態
  return (
    <View style={{ flex: 1 }}>
    <Screen wide header={!inStack && activeCenter === ALL} topBar={activeCenter !== ALL ? <TopBar safeTop shadow title={centerTitle(activeCenter)} onBack={backFromCenter} right={
            <>
              {/* 編輯（杜杜龍 2026-12-09）：切換編輯狀態（EDM、相簿的移動刪除鈕才出現）；編輯狀態下多一顆「設定」打開中心資料面板（首頁圖、公告、地址、封面輪播照片…）。 */}
              {canEditArt && centerEditing ? <TopBarButton label="設定" accessibilityLabel="中心首頁圖、公告與地址設定" iconName="settings-outline" onPress={() => setArtOpen(true)} /> : null}
              {canEditArt || centerAddKinds.length ? <TopBarButton label={centerEditing ? "完成" : "編輯"} accessibilityLabel={centerEditing ? "完成編輯" : canEditArt ? "編輯 EDM 與相簿" : "編輯（顯示右下角新增鈕）"} iconName={centerEditing ? "checkmark-circle-outline" : "create-outline"} onPress={() => setCenterEditing((v) => !v)} /> : null}
              {/* 分享收在「邀請」面板裡（杜杜龍 2026-11-21）；有設定短網址就用短網址，沒有就用這個中心的網址。 */}
              {centerEditing ? null : <HeaderAddToList target={{ kind: "center", ref: activeCenter }} title={centerTitle(activeCenter)} />}
              {centerEditing ? null : <LinkInvite kind="center" value={activeCenter} title={centerTitle(activeCenter)} fallback={`/courses?center=${encodeURIComponent(activeCenter)}`} />}
            </>
          } /> : undefined} hero={centerHero} heroFooter={centerHero ? <BroadcastZone flush center={activeCenter} title={`${centerTitle(activeCenter)}公告`} reloadKey={bcTick} /> : undefined} top={activeCenter === ALL ? filterRow : undefined}>
      {/* 廣播公告緊貼封面正下方、左右滿版（杜杜龍 2026-11-21），所以放在第一個。 */}
      <LoginPrompt />
      {/* 中心頁順序（杜杜龍 2026-11-21 方案 A）：封面 → 廣播公告（緊接在封面下方）→ 地址 → 本月課表 → 課程／清單。 */}
      {/* 有課表時，地址收進課表卡最下面（杜杜龍 2026-11-21 方案二）；沒有課表才單獨顯示地址卡。 */}
      {/* 課表改放進中心頁「課表」分頁（杜杜龍 2026-11-23）；非中心頁維持原樣。 */}
      {!centerPage && activeCenter !== ALL && sch.data?.items.length ? <ScheduleCard items={sch.data.items} center={activeCenter} title={centerTitle(activeCenter)} address={centerAddress} addressUrl={centerAddrLink} parking={centerPark} /> : !centerPage && centerAddress ? <CenterAddress address={centerAddress} /> : null}
      {centerPage ? (
        // 中心卡專屬分類標籤（杜杜龍 2026-12-09，只有中心卡這樣，教材卡不變）：課表 › EDM › 重播（原「列表」）› 相簿（中心封面照片）；
        // 原本的「重播」（卡片格）移除；附件有內容才出現，排在重播後面。
        // 名稱／順序／隱藏讀 centerTabs（杜杜龍 2026-12-09）；「檔案」也在設定裡，但這個中心有檔案內容才出現。
        <SegmentTabs options={withAmwayTab(centerTabs.filter((x) => x.key !== "files" || hasCenterFiles).map((x) => ({ key: x.key, label: x.label })), hasCenterAmway)} value={tab === "files" && !hasCenterFiles ? firstCenterTab : tab === "course" ? "list" : tab} onChange={(k) => { setKindTab(k); setTabPicked(true); }} />
      ) : flat && nCourse > 0 && nList > 0 ? (
        <SegmentTabs options={[{ key: "course", label: `課程 ${nCourse}` }, { key: "list", label: `清單 ${nList}` }]} value={tab} onChange={setKindTab} />
      ) : null}
      {error && !data ? <ErrorView message={error} onRetry={reload} /> : null}
      {loading && !data ? <LoadingView /> : null}
      {centerPage && tab === "album" ? (
        <>
          <SearchableAlbum blocked={artGate} kind="center" scope="edm" ownerKey={activeCenter} title={centerTitle(activeCenter)} items={edmShown} canEdit={canEditArt && centerEditing} canSelect={canEditArt /* 長按一張 EDM＝進入全站共用的多選工具列（杜杜龍 2026-12-20；不必先按「編輯」） */} onChanged={cm.reload} emptyHint={q.trim() ? "找不到符合的 EDM" : undefined} searchRight={<CenterAlbumLink center={activeCenter} scope="edm" />} />
        </>
      ) : centerPage && tab === "photos" ? (
        // 相簿＝中心封面照片（和「編輯 › 設定 › 封面輪播照片」、相簿頁「中心封面照片」同一份資料；杜杜龍 2026-12-09）。
        <>
          <SearchableAlbum blocked={artGate} kind="center" scope="cover" ownerKey={activeCenter} title={centerTitle(activeCenter)} items={cm.cover} canEdit={canEditArt && centerEditing} onChanged={cm.reload} emptyHint="按右下角「＋ › 活動相片」新增。" searchRight={<CenterAlbumLink center={activeCenter} scope="cover" />} />
        </>
      ) : centerPage && tab === "traffic" ? (
        // 寰宇總部專屬「交通方式」（杜杜龍 2026-12-11）：地址＋停車資訊（編輯面板「基本資料」填的同一份）。
        centerAddress || centerAddrLink || centerPark ? <TrafficBox address={centerAddress} addressUrl={centerAddrLink} parking={centerPark} /> : <EmptyState icon="car-outline" title="還沒有交通方式" body="管理者在「編輯 › 基本資料」填寫地址與停車資訊後會顯示在這裡" />
      ) : centerPage && tab === "schedule" ? (
        <>
          {sch.data?.items.length ? <ScheduleCard items={sch.data.items} center={activeCenter} title={centerTitle(activeCenter)} address={centerAddress} addressUrl={centerAddrLink} parking={centerPark} /> : (
            <>
              {centerAddress ? <CenterAddress address={centerAddress} /> : null}
              <EmptyState icon="calendar-outline" title="還沒有課表" body="中心上傳課表後會顯示在這裡" />
            </>
          )}
        </>
      ) : mode === "people" ? (
        // 人物（杜杜龍 2026-12-07）：所有分享者的名片，點了進「認識他」。有搜尋字就只列符合的人（杜杜龍 2026-12-10）。
        <PeopleGrid seed={shuffleSeed} query={q} filter={peopleFilter} />
      ) : chapterMode || eng.searching ? (
        // 有搜尋字＝一律顯示引擎的「單元」清單（杜杜龍 2026-11-25：以超派原本的搜尋結果為準，至尊與它一致）。
        <>
          {data && searchData.loading && !searchData.data ? <LoadingLadybug /> : null}
          {data && (eng.searching ? !(chapterMode ? eng.chapters.filter((x) => unitFilterPass(unitFilter, x.lesson, x.course, { keepCompany: !!brandSel })) : eng.chapters).length : searchData.data && !chapterItems.length) ? <EmptyState icon="library-outline" title={eng.loading ? "正在找相近的結果…" : q.trim() ? (eng.extras.length ? "沒有符合的章節，請看下方其他項目" : "找不到符合的章節") : "沒有符合條件的章節"} /> : null}
          {/* 列表模式搜尋時也套用眼睛鈕的篩選（杜杜龍 2026-12-07：原本搜尋結果不套用，教材會混在一起）。 */}
          <ChapterList items={eng.searching ? (chapterMode ? eng.chapters.filter((x) => unitFilterPass(unitFilter, x.lesson, x.course, { keepCompany: !!brandSel })) : eng.chapters) : chapterItems} />
          {/* 其他項目（場景相片、EDM…）接在單元結果的最後面，同一個捲動區（杜杜龍 2026-11-25：放在上方會變成兩個區塊、無法下拉）。 */}
          {sceneBox}
        </>
      ) : (
        <>
          {data && !groups.length ? (
            flat && !matched && !selCats.length ? (
              // 中心頁完全沒有課程：固定提示文字（地址由中心的編輯面板設定；沒設定就不顯示地址那一行）
              <EmptyState icon="library-outline" title="線上課程準備中" body={["線下課程週週精彩", centerInfo.data?.[normCenter(center)] ? `地址：${centerInfo.data[normCenter(center)]}` : "", "請洽中心負責人"].filter(Boolean).join("\n")} />
            ) : (
              <EmptyState icon="library-outline" title={semantic.loading || phonetic.loading ? "正在找相近的結果…" : matched ? (semantic.extras.length ? "沒有相近的教材卡，請看下方其他項目" : "找不到符合的課程") : "沒有符合條件的課程"} />
            )
          ) : null}
          {centerPage && (tab === "list" || tab === "files" || tab === "amway" || tab === "course") && groups.length ? <CenterMaterialsCard courseIds={centerCardIds} only={tab === "files" && hasCenterFiles ? "files" : tab === "amway" && hasCenterAmway ? "amway" : "list"} /> : null}
          {/* 專區標題一起出現（杜杜龍 2026-12-06）：課程、我的上台、相簿、繳作業的資料都到齊才一次顯示，不再陸陸續續跳出來；載入中顯示灌溉小樹苗。 */}
          {gateWait ? <LoadingView /> : null}
          <View style={styles.grid} onLayout={(e) => setBoxW(Math.floor(e.nativeEvent.layout.width))}>
          {gateWait ? null : <>
            {/* 三個專區（杜杜龍 2026-11-18）：寰宇課程與清單專區／安麗清單專區／安麗品牌專區；專區由課程的「專區」欄位決定，超級管理員可用標題右邊的「移動」鈕批次搬。 */}
            {/* 我的上台（杜杜龍 2026-12-06）：曾擔任分享者的人，最上面一條金黃色皇冠欄，放他分享過的課程卡 */}
            {tileW && flat && !centerPage ? flatShown.map((g) => <SeriesTile key={g.key} group={g} width={tileW} flat />) : null}
            {/* 每一列（我的上台、三個專區、教育中心、相簿、食譜、檔案、繳作業）都照 bandOrder 排；排序模式右邊 ▲▼ 換位（杜杜龍 2026-12-21）。 */}
            {tileW && !flat
              ? (() => {
                  const rows: { k: string; node: ReactNode }[] = [];
                  // 排序模式只把「標題列」包上 ▲▼，底下的卡片照樣能按 ◀ ▶。
                  const head = (k: string, el: ReactNode) => { const i = bandKeys.indexOf(k); return sortMode && canSort ? <SortableBand index={i} count={bandKeys.length} onMove={(d) => moveBand(i, d)}>{el}</SortableBand> : el; };
                  for (const k of bandKeys) {
                    let node: ReactNode = null;
                    const sec = zoneSections.find((z) => z.zone === k);
                    if (k === "success") node = mode === "series" && !matched && !q.trim() ? head(k, <SuccessPath width={tileW} />) : null;
                    else if (sec) {
                      const { zone, items } = sec;
                      node = items.length || canMove || zone === "amway_brand" ? (
                        <>
                          {head(k, <ZoneBand zone={zone} count={items.reduce((n, g) => n + g.sessions.reduce((m, x) => m + x.materialCount, 0), 0)} onMove={canMove && sortMode ? () => setMoveTo(zone) : undefined} folded={!zoneOpen(zone)} onFold={() => toggleZone(zone)} />)}
                          {!zoneOpen(zone) ? null : items.map((g, i) => (sortMode && canSort ? <SortableTile key={g.key} group={g} width={tileW} index={i} count={items.length} onSwap={(d) => swapCard(items, i, d)} /> : <SeriesTile key={g.key} group={g} width={tileW} typeTag={!!q.trim()} />))}
                        </>
                      ) : null;
                    } else if (k === "centers") node = mode === "series" && !matched && centerCounts.length ? (
                      <>
                        {head(k, <ZoneBand text="寰宇教育中心" count={centerCounts.reduce((n, x) => n + x.materials, 0)} red folded={openKey !== "centers"} onFold={() => toggleZone("centers")} />)}
                        {openKey === "centers" ? shuffledCenters.map(({ name, materials }) => <CenterTile key={name} name={name} count={materials} edmUrl={(() => { const a = centerArt.data?.find((x) => x.centerKey === centerKeyOf(name) || x.center === name); return a ? a.coverUrl ?? a.edmUrl : undefined; })()} width={tileW} onPress={() => openCenter(name)} />) : null}
                      </>
                    ) : null;
                    else if (mode === "series" && !matched) node = head(k, k === "album" ? <AlbumZoneBand /> : k === "recipe" ? <RecipeZoneBand /> : k === "files" ? <FilesZoneBand /> : k === "space" ? <SpaceZoneBand /> : <HomeworkAppBand />);
                    if (node) rows.push({ k, node });
                  }
                  return rows.map(({ k, node }) => <Fragment key={k}>{node}</Fragment>);
                })()
              : null}
          </>}
          </View>
          {/* 排序卡片鈕放在頁面最下方（杜杜龍 2026-12-16，原本在專區最上面）。 */}
          {canSort ? (
            <Pressable accessibilityRole="button" accessibilityState={{ selected: sortMode }} onPress={() => setSortMode((v) => !v)} style={[styles.sortBar, { backgroundColor: sortMode ? c.accent : c.surface, borderColor: sortMode ? c.accent : c.border }]}>
              <Ionicons name="swap-horizontal" size={20} color={sortMode ? c.textOnAccent : c.accentText} />
              <AppText variant="callout" style={{ flex: 1, fontWeight: "700", color: sortMode ? c.textOnAccent : c.text }}>
                {sortMode ? "排序模式：卡片點下方 ◀ ▶、每一列標題點右邊 ▲ ▼ 換位置" : "排序卡片（三個專區各排各的）"}
              </AppText>
              <AppText variant="callout" style={{ fontWeight: "800", color: sortMode ? c.textOnAccent : c.accentText }}>
                {sortMode ? "完成" : "排序"}
              </AppText>
            </Pressable>
          ) : null}
        </>
      )}
      {archivedBlock}
      {(canCreateCourse(member) || canEditArt || canAnnounce) && (activeCenter === ALL || centerEditing) ? <View style={{ height: 64 }} /> : null}
    </Screen>
    {/* 中心封面往下滑縮成迷你小視窗（杜杜龍 2026-11-24；與影片迷你小視窗同規格，共用 ui/mini-window）。 */}
    {/* 右下角＋（杜杜龍 2026-12-09 共用模組 features/uploads/add-fab.tsx）：中心頁＝CenterAddFab（和相簿頁的中心資料夾同一份選項）；全部課程頁＝新增教材卡、首頁公告。 */}
    {activeCenter !== ALL ? (
      centerEditing ? <CenterAddFab key={activeCenter} center={activeCenter} onChanged={(w) => (w === "announce" ? setBcTick((n) => n + 1) : w === "schedule" ? sch.reload() : w === "course" ? undefined : cm.reload())} /> : null
    ) : canCreateCourse(member) || canAnnounce ? (
      <AddMaterialFab onPick={setNewOpen} kinds={[...(canCreateCourse(member) ? (["course"] as const) : []), ...(canAnnounce ? (["announce"] as const) : [])]} />
    ) : null}
    {moveTo ? <ZoneMoveSheet target={moveTo} groups={groups} onMoved={() => { reload(); adminList.reload(); }} onClose={() => setMoveTo(null)} /> : null}
    {catOpen ? <CategorySheet courses={courses} names={categories} picked={selCats} brands={brandList.data ?? []} brand={brandSel} onBrand={pickBrand} people={peopleList.data?.people} lessons={searchData.data?.lessons} rank={rankSel} onRank={pickRank} onApply={pickCategory} onClose={() => setCatOpen(false)} /> : null}
    {newOpen === "announce" ? <BroadcastComposer targets={announceTargets} onClose={() => setNewOpen(null)} onDone={() => setBcTick((n) => n + 1)} /> : null}
    {newOpen && newOpen !== "announce" ? <NewCourseSheet list={newOpen === "list"} onClose={() => setNewOpen(null)} defaultCenter={activeCenter !== ALL ? activeCenter : undefined} /> : null}
    {artOpen && activeCenter !== ALL ? (
      <CenterEditSheet center={activeCenter} address={centerInfo.data?.[normCenter(activeCenter)] ?? ""} addressUrl={centerAddrUrl.data?.[normCenter(activeCenter)] ?? ""} onAddressSaved={() => { centerInfo.reload(); centerAddrUrl.reload(); }} parking={centerParking.data?.[normCenter(activeCenter)] ?? ""} onParkingSaved={centerParking.reload} art={art} onClose={() => setArtOpen(false)} onArtChanged={centerArt.reload} onBroadcastChanged={() => setBcTick((n) => n + 1)} onScheduleChanged={sch.reload} onCoverChanged={cm.reload} />
    ) : null}
    </View>
  );
}

/** 不顯示在「中心」清單的單位（只是不列出，仍可選為課程的主辦單位／建立單位）。 */
const HIDDEN_FROM_CENTER_LIST = new Set(["安麗公司"]);

/** 排序模式下的卡片：卡片本身＋下方 ◀ ▶（跟相鄰的卡交換位置，最前面不能再往前、最後面不能再往後）。 */
function SortableTile({ group, width, index, count, onSwap }: { group: SeriesGroup; width: number; index: number; count: number; onSwap: (dir: -1 | 1) => void }) {
  const { c } = useTheme();
  const btn = (dir: -1 | 1, label: string, off: boolean) => (
    <Pressable accessibilityRole="button" accessibilityLabel={label} disabled={off} onPress={() => onSwap(dir)} style={[styles.swapBtn, { borderColor: c.border, backgroundColor: c.surface, opacity: off ? 0.3 : 1 }]}>
      <Ionicons name={dir < 0 ? "chevron-back" : "chevron-forward"} size={22} color={c.accentText} />
    </Pressable>
  );
  return (
    <View style={{ width, gap: 6 }}>
      <View pointerEvents="none">
        <SeriesTile group={group} width={width} />
      </View>
      <View style={{ flexDirection: "row", gap: 8 }}>
        {btn(-1, `${group.key.startsWith("s:") ? group.key.slice(2) : group.nearest.title} 往前移`, index === 0)}
        {btn(1, `${group.key.startsWith("s:") ? group.key.slice(2) : group.nearest.title} 往後移`, index === count - 1)}
      </View>
    </View>
  );
}

/** 排序模式下的整列色帶（杜杜龍 2026-12-21）：色帶本身不能點，右邊 ▲ ▼ 跟上下一列交換位置。 */
function SortableBand({ index, count, onMove, children }: { index: number; count: number; onMove: (dir: -1 | 1) => void; children: ReactNode }) {
  const { c } = useTheme();
  const btn = (dir: -1 | 1, off: boolean) => (
    <Pressable accessibilityRole="button" accessibilityLabel={dir < 0 ? "往上移" : "往下移"} disabled={off} onPress={() => onMove(dir)} style={[styles.bandBtn, { borderColor: c.border, backgroundColor: c.surface, opacity: off ? 0.3 : 1 }]}>
      <Ionicons name={dir < 0 ? "chevron-up" : "chevron-down"} size={22} color={c.accentText} />
    </Pressable>
  );
  return (
    <View style={{ width: "100%", flexDirection: "row", alignItems: "center", gap: 6 }}>
      <View pointerEvents="none" style={{ flex: 1 }}>{children}</View>
      {btn(-1, index === 0)}
      {btn(1, index === count - 1)}
    </View>
  );
}

/** 「檔案總管」色帶（杜杜龍 2026-12-19）：數量＝這個人看得到的素材數；點了到 /files。 */
function FilesZoneBand() {
  const { data } = useApi<{ total: number }>("/files/home");
  return <ZoneBand album icon="folder-open" text={FM_NAME} count={data?.total ?? 0} folded onFold={() => router.push("/files" as never)} />;
}

/** 「Line雲端頻道」色帶（杜杜龍 2026-12-21，規則見 docs/rules/same-space.md）：數量＝這個人看得到的 Line雲端頻道內容數；點了到 /space。 */
function SpaceZoneBand() {
  const { data } = useApi<{ total: number }>("/space/count");
  return <ZoneBand album icon="play-circle" text="Line雲端頻道" count={data?.total ?? 0} folded onFold={() => router.push("/space" as never)} />;
}

/** 第五大分類「相簿」色帶：數量＝全站相簿照片總數。 */
function AlbumZoneBand() {
  const { data } = useApi<AlbumsResponse>("/albums");
  return <ZoneBand album text={ALBUM_ZONE_NAME} count={data?.total ?? 0} folded onFold={() => router.push("/finder")} />; // 相簿是一般頁面（保留上方工具列與下方選單列，杜杜龍 2026-11-26）
}

/** 「皇后鍋食譜」色帶（杜杜龍 2026-12-20：食譜搬出相簿、自己一個專區，放在相簿下面）：數量＝已發佈的食譜數；點了到 /recipes。 */
function RecipeZoneBand() {
  const { data } = useApi<RecipesResponse>("/recipes");
  return <ZoneBand recipe text={RECIPE_ZONE_NAME} count={data?.recipes.filter((r) => r.status === "published").length ?? 0} folded onFold={() => router.push("/recipes" as never)} />;
}

/** 寰宇繳作業系統入口（杜杜龍 2026-12-02）：網頁用新分頁開啟，App 交給系統瀏覽器；不顯示數量。 */
const HOMEWORK_APP_URL = "https://homework.hglobal1985.com";
function HomeworkAppBand() {
  const openHomeworkApp = () => {
    if (Platform.OS === "web" && typeof window !== "undefined") window.open(HOMEWORK_APP_URL, "_blank", "noopener");
    else void Linking.openURL(HOMEWORK_APP_URL).catch(() => flashText("無法開啟連結"));
  };
  const { data } = useApi<{ total: number | null }>("/homework/total"); // 全站作業總數（不是個人的）
  return <ZoneBand external text="繳作業" count={data?.total ?? 0} folded onFold={openHomeworkApp} />;
}

/** 專區色帶的顏色：寰宇專區沿用站內主色（c.accentSoft／c.accentText，本來就有深色），其他專區各有淺色與深色兩組。 */
const ZONE_PALETTE: Record<string, Record<"light" | "dark", { bg: string; fg: string }> | null> = {
  hglobal: null,
  material: { light: { bg: "#EBDDF7", fg: "#7B3FBF" }, dark: { bg: "#2C1E3D", fg: "#A476D8" } },
  brand: { light: { bg: "#D6EEF8", fg: "#0E7FB8" }, dark: { bg: "#15283D", fg: "#3F9BCB" } },
  centers: { light: { bg: "#FCE1DE", fg: "#C62B2B" }, dark: { bg: "#3B1B19", fg: "#D4524F" } },
  album: { light: { bg: "#FFE9CC", fg: "#E07B00" }, dark: { bg: "#3A2A12", fg: "#D48A2A" } },
  /** 皇后鍋食譜（杜杜龍 2026-12-20）：青綠色。 */
  recipe: { light: { bg: "#D9F2EE", fg: "#0F8A7A" }, dark: { bg: "#12302C", fg: "#3DB3A2" } },
  /** 繳作業連結（杜杜龍 2026-12-02）：統一灰色；至尊模式 elder-zones.tsx 的 PALETTE.homework 要同色。 */
  homework: { light: { bg: "#F1F2F4", fg: "#8A929C" }, dark: { bg: "#2B2F36", fg: "#9AA1AB" } },
  /** 我的上台（杜杜龍 2026-12-06）：金黃色；至尊模式 elder-zones.tsx 的 PALETTE.success 要同色。 */
  success: { light: { bg: "#FFF1C2", fg: "#C9A227" }, dark: { bg: "#3E3210", fg: "#C9A227" } },
};

/** 系列檢視的專區標題色帶：寰宇＝深綠淡底、安麗素材＝亮黃淡底、安麗品牌＝淡藍底、教育中心＝紅色淡底；右邊可放「移動」鈕（超級管理員）。 */
export function ZoneBand({ zone, text, icon, count, red, album, recipe, external, success, onMove, folded, onFold }: { /** 皇后鍋食譜：青綠色、餐具圖示，點整列前往 /recipes。 */ recipe?: boolean; /** 我的上台：金黃色、皇冠圖示。 */ success?: boolean; /** 外部連結（繳作業）：不顯示數量，右邊「開啟」配外開圖示。 */ external?: boolean; /** 第五大分類「相簿」（杜杜龍 2026-11-25）：紫色，點整列前往相簿專區（onFold 當成前往）。 */ album?: boolean; zone?: Zone; text?: string; icon?: "library" | "folder-open" | "business" | "pricetag" | "images" | "clipboard" | "restaurant" | "play-circle"; count: number; red?: boolean; onMove?: () => void; folded?: boolean; onFold?: () => void }) {
  const { c, scheme } = useTheme();
  // 專區色帶顏色（杜杜龍 2026-11-18：深色模式的色帶也要變暗色）：每個專區一組「淺色／深色」，深色模式底色暗、文字與按鈕用亮色，全部集中在這裡。
  const pal = ZONE_PALETTE[success ? "success" : external ? "homework" : recipe ? "recipe" : album ? "album" : red ? "centers" : zone === "amway_material" ? "material" : zone === "amway_brand" ? "brand" : "hglobal"];
  const look = success && pal ? { ...pal[scheme], icon: "crown" as const } : external && pal ? { ...pal[scheme], icon: "clipboard" as const } : pal ? { ...pal[scheme], icon: recipe ? ("restaurant" as const) : album ? ("images" as const) : red ? ("business" as const) : zone === "amway_material" ? ("folder-open" as const) : ("pricetag" as const) } : { bg: scheme === "light" ? "#E4EFE6" : c.accentSoft, fg: scheme === "light" ? "#2E8B4A" : "#3A9455", icon: "library" as const };
  const label = text ?? (zone ? zoneLabel(zone) : "");
  return (
    // 點標題列任意處都能收合／展開（杜杜龍 2026-11-18）；裡面的「移動」「收合」鈕各自處理自己的點擊。
    // 方案 4（杜杜龍 2026-11-20）：極簡標題＋專區色底線（無底色）；數量用方案 1 的淡色圓形徽章靠右；右邊「收合／展開」文字加小箭頭。
    <Pressable onPress={onFold} disabled={!onFold} accessibilityRole="header" accessibilityState={{ expanded: onFold ? !folded : undefined }} accessibilityLabel={external ? `${label}，${count ? `${count} 個作業，` : ""}在新視窗開啟` : `${label}，${count}`} style={[styles.zone, { borderBottomColor: look.fg }]}>
      {look.icon === "crown" ? <CrownIcon size={24} color={look.fg} /> : zone === "amway_material" ? <AmwayIcon size={24} color={look.fg} /> : zone === "amway_brand" ? <ESpringIcon size={24} color={look.fg} /> : <Ionicons name={icon ?? look.icon} size={24} color={look.fg} />}
      <AppText variant="headline" style={{ fontWeight: "800", color: look.fg, flex: 1, fontSize: 19 }} numberOfLines={2}>
        {label}
      </AppText>
      {onMove ? (
        <Pressable accessibilityRole="button" accessibilityLabel={`移動課程或清單到${label}`} onPress={onMove} style={[styles.moveBtn, { backgroundColor: "transparent", borderWidth: 1, borderColor: look.fg }]}>
          <Ionicons name="swap-horizontal" size={16} color={look.fg} />
          <AppText variant="caption" style={{ color: look.fg, fontWeight: "800" }}>
            移動
          </AppText>
        </Pressable>
      ) : null}
      {external && !count ? null : (
        <View style={[styles.countDot, { backgroundColor: look.bg }]}>
          <AppText variant="callout" style={{ color: look.fg, fontWeight: "800" }}>
            {count}
          </AppText>
        </View>
      )}
      {onFold ? (
        <View style={styles.foldText}>
          <AppText variant="callout" style={{ color: look.fg, fontWeight: "800" }}>
            {album || external ? "開啟" : folded ? "展開" : "收合"}
          </AppText>
          <Ionicons name={external || album ? "chevron-forward" : folded ? "chevron-down" : "chevron-up"} size={20} color={look.fg} />
        </View>
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  kindSeg: { flexDirection: "row", borderRadius: radius.md, padding: 3 },
  kindBtn: { flex: 1, minHeight: 40, borderRadius: radius.sm, alignItems: "center", justifyContent: "center" },
  moveBtn: { minHeight: 36, minWidth: 64, paddingHorizontal: 12, borderRadius: 999, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 4 },
  zone: { width: "100%", minHeight: 52, flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 4, paddingVertical: 8, borderBottomWidth: 3 },
  foldText: { minHeight: 36, flexDirection: "row", alignItems: "center", gap: 2 },
  countDot: { minWidth: 32, height: 32, paddingHorizontal: 9, borderRadius: 16, alignItems: "center", justifyContent: "center" },
  terms: { marginTop: space.xs, borderWidth: 1, borderRadius: 12, overflow: "hidden" },
  term: { minHeight: 44, paddingHorizontal: space.md, flexDirection: "row", alignItems: "center", gap: space.sm, borderBottomWidth: StyleSheet.hairlineWidth },
  kind: { paddingHorizontal: 8, paddingVertical: 2, borderRadius: 999 }, filters: { flexDirection: "row", alignItems: "flex-end", gap: space.sm },
  sortBar: { minHeight: minTouch, flexDirection: "row", alignItems: "center", gap: space.sm, borderWidth: 1, borderRadius: radius.md, paddingHorizontal: space.md, marginBottom: space.sm },
  bandBtn: { width: minTouch, height: minTouch, borderWidth: 1, borderRadius: radius.md, alignItems: "center", justifyContent: "center" },
  swapBtn: { flex: 1, minHeight: minTouch, borderWidth: 1, borderRadius: radius.md, alignItems: "center", justifyContent: "center" },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: GAP, rowGap: space.lg },
  archHead: { flexDirection: "row", alignItems: "center", gap: space.sm, minHeight: minTouch, paddingHorizontal: space.md, borderWidth: 1, borderStyle: "dashed", borderRadius: radius.md },

});
