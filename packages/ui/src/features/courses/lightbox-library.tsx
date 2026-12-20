import { lightboxItem } from "@/features/courses/edm-viewer";
import Ionicons from "@expo/vector-icons/Ionicons";
import { THUMB_TEXT_FX, THUMB_TEXT_ROOM } from "@/ui/thumb-fx";
import { useEffect, useRef, useState } from "react";
import { Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from "react-native";
import { SafeImage as Image } from "@/ui/safe-image";
import { api, resolveUrl, type AlbumFolder, type AlbumsResponse, type CoverMediaItem, type RecipesResponse } from "@/api/client";
import { centerTitle } from "@/features/format";
import { RecipeZone } from "@/features/recipes/recipe-zone";
import { LockerBody } from "@/features/locker/locker-body";
import { ALBUM_PAD_X, LightboxGrid } from "@/features/courses/lightbox-grid";
import { AlbumInfoPanel, AlbumPermissionsPanel } from "./album-admin";
import { SubfolderHome, SubfolderSheet, useSubfolders, type FolderSheetState } from "./album-subfolders";
import { CustomAlbumSheet, type CustomAlbumSheetState } from "./album-custom";
import { useAlbumInk } from "./album-ink";
import { AlbumSearchBar, matchAlbumItem, useAlbumSemantic } from "./album-search";
import { trackUsage } from "@/lib/usage";
import { albumDirect, onAlbumBump, onNewAlbum, onNewRecipe, saveAlbumPos, setAlbumCurrent } from "@/lib/album-memory";
import { ALBUM_ZONE_NAME, albumUrl } from "@/lib/album-open";
import { showUrlAlias } from "@/lib/url-alias";
import { UrlNameSheet } from "@/features/locker/url-sheet";
import { useInsets } from "@/lib/inline-page";
import { usePageBack } from "@/lib/page-back";
import { isSuperAdmin } from "@/lib/roles";
import { useThumb } from "@/lib/thumb";
import { useApi, useSession } from "@/state/session";
import { AppText, ErrorView, TopBarButton } from "@/ui";
import { useHeaderSlot } from "@/ui/header-slot";
import { LineLogo } from "@/ui/line-logo";
import { FLASH_ICON, flashText, showFlash } from "@/ui/flash-notice";

const UI_ONLY = { uiOnly: true } as object;
const UI_ONLY_TEXT = { dataSet: { uiOnly: "" } } as object;

/** 在資料夾裡選了什麼：folder＝null 代表「搜尋結果」；index＝從哪一張開始看。 */
export type LibraryPick = { folder: AlbumFolder | null; title: string; items: CoverMediaItem[]; index?: number };
type Found = CoverMediaItem & { folderId: string; folderTitle: string };

const folderName = (f: AlbumFolder) => (f.kind === "center" || f.kind === "schedule" ? centerTitle(f.title) : f.title);

/**
 * 全螢幕看圖裡的「相簿」資料夾檢視（杜杜龍 2026-11-25，款式 C 為主架構＋B 的搜尋＋A 的側邊欄；與全螢幕看圖 `EdmLightbox`／「檢視全部」`LightboxGrid` 是同一套模組，不另做）：
 * ①上方一排「大類別」標籤（中心 EDM、中心封面、系列、課程封面、區塊相簿），下面一律兩欄資料夾卡（4 格預覽、名稱、張數），資料夾自動按張數多到少排；
 * ②搜尋框可選「此頁」（預設，只搜目前類別的資料夾）或「全部」（搜全部相簿照片的場景標籤、照片文字 OCR）；
 * ③左上角選單鈕開側邊欄：列出大類別與目前類別的資料夾，超級管理員可在這裡用 ▲▼ 移動大類別的順序（存在 UiConfig.albumOrder；子項目不能移動）；
 * ④沒有權限的資料夾（鎖定的課程、區塊相簿）禁止進入，點了只顯示原因（伺服器也會擋）。
 * 點資料夾 → onPick（交給全螢幕看圖換成這個資料夾的照片並進入「檢視全部」格狀畫面）。
 */
export function LightboxLibrary({ onPick, initial, restore }: { onPick: (p: LibraryPick) => void; /** 回到上次位置（相簿專區入口）：類別與資料夾；沒有 initial 才套用。 */ restore?: { group: string | null; folder: string | null } | null; /** 回到相簿時停在哪個資料夾（從單張看圖按「相簿」回來）。 */ initial?: { folder: AlbumFolder; items: CoverMediaItem[]; focusId?: string } | null }) {
  const thumb = useThumb();
  const insets = useInsets();
  const win = useWindowDimensions();
  const { member } = useSession();
  const admin = isSuperAdmin(member);
  const { data, loading, error, reload } = useApi<AlbumsResponse>("/albums");
  const [group, setGroup] = useState<string | null>(null);
  const ink = useAlbumInk(); // 相簿頁跟著全站配色、全螢幕看圖裡維持全黑（album-ink.tsx，杜杜龍 2026-12-09）
  const recipes = useApi<RecipesResponse>("/recipes"); // 食譜專區（杜杜龍 2026-11-26）：相簿首頁的「食譜」類別卡與數量
  // 目前打開的資料夾（null＝資料夾總覽）：搜尋列、類別標籤、側邊欄在資料夾裡一樣永遠顯示（杜杜龍 2026-11-25）。
  const [view, setView] = useState<{ folder: AlbumFolder; items: CoverMediaItem[] } | null>(initial ?? null);
  const inRecipe = group === "recipe" && !view;
  const [q, setQ] = useState("");
  const [scope, setScope] = useState<"page" | "all">("page");
  const [found, setFound] = useState<Found[] | null>(null);
  // 「全部」搜尋也找食譜（杜杜龍 2026-12-16 回報搜「披薩」照片 0 張，食譜卻有披薩）：同一個搜尋字向 /recipes 查。
  const [recipeHits, setRecipeHits] = useState<RecipesResponse["recipes"] | null>(null);
  const [recipeOpen, setRecipeOpen] = useState<string | null>(null); // 從搜尋結果點食譜：切到食譜專區並直接打開那一道
  const [recipeSort, setRecipeSort] = useState<"asc" | "desc" | null>(null); // 食譜的上傳時間排序（按鈕放在搜尋列右邊）
  const [busy, setBusy] = useState(false);
  const [panel, setPanel] = useState<"perms" | "info" | null>(null); // 超級管理員的相簿管理面板
  const [sortBy, setSortBy] = useState<{ key: "date" | "upload"; dir: "asc" | "desc" } | null>(null); // 資料夾照片排序
  // 區塊相簿的子資料夾（杜杜龍 2026-11-26）：sub＝null 是區塊總覽（資料夾卡）；""＝未分類；其他＝資料夾編號。
  const [sub, setSub] = useState<string | null>(null);
  const [fsheet, setFsheet] = useState<FolderSheetState>(null);
  const [moveIds, setMoveIds] = useState<string[]>([]);
  const isBlock = view?.folder.kind === "block";
  const sf = useSubfolders(isBlock ? view!.folder.key : null);
  const hasSubs = isBlock && (sf.subs?.folders.length ?? 0) > 0;
  const subName = sub === null ? "" : sub === "" ? "未分類" : (sf.subs?.folders.find((x) => x.id === sub)?.name ?? "");
  useEffect(() => (setSub(null), setSortBy(null)), [view?.folder.id]); // 換資料夾：子資料夾與排序都重來
  const groups = data?.groups ?? [];
  // 自建相簿（杜杜龍 2026-12-09「新增相簿」）：parent 決定顯示在哪個畫面（''＝相簿首頁、group:類別、資料夾 id＝那個資料夾裡），可多層。
  const customs = data?.customs ?? [];
  const kidsOf = (pid: string) => customs.filter((c) => (c.parent ?? "") === pid);
  const allFolders = [...groups.flatMap((g) => g.folders), ...customs];
  // 搜尋與首頁不列「Line儲存櫃」（hidden，杜杜龍 2026-12-20）；網址直接打開仍找得到（allFolders 照舊）。
  const listable = allFolders.filter((f) => !f.hidden);
  const [csheet, setCsheet] = useState<CustomAlbumSheetState>(null);
  const [recipeCat, setRecipeCat] = useState<string>("all"); // 從側邊欄點食譜的某個分類進來
  const order = data?.order ?? [...groups.map((g) => g.id), "recipe"]; // 類別順序（含食譜專區，超級管理員可調）
  const viewGroup = view ? groups.find((g) => g.folders.some((f) => f.id === view.folder.id)) : undefined;
  const cur = groups.find((g) => g.id === (viewGroup?.id ?? group)); // 沒有＝相簿首頁（類別資料夾）
  const key = q.trim().toLowerCase();
  const sem = useAlbumSemantic(key, scope === "page"); // 此頁搜尋的語意比對；「全部」由伺服器的 /albums/search 自己加語意結果

  // 使用統計（相簿操作習慣）：打開相簿一次；搜尋停手 1 秒記一次（只記搜尋範圍，不記搜尋內容）。
  useEffect(() => {
    trackUsage("album_open", initial ? "從單張回來" : restore ? "回到上次位置" : "從頭進入");
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (key.length < 2) return;
    const t = setTimeout(() => trackUsage("album_search", scope === "all" ? "搜尋全部相簿" : "搜尋此頁"), 1000);
    return () => clearTimeout(t);
  }, [scope, key]);

  // 搜尋「全部」：停手 0.4 秒後才問伺服器。
  useEffect(() => {
    if (scope !== "all" || key.length < 2) setRecipeHits(null);
    if ((scope !== "all" && view) || key.length < 2) return void setFound(null); // 「全部」，或在類別／首頁（還沒進資料夾）搜尋：也找照片（杜杜龍 2026-11-26）
    let alive = true;
    const t = setTimeout(() => {
      api<{ items: Found[] }>("GET", `/albums/search?q=${encodeURIComponent(key)}`)
        .then((r) => alive && setFound(r.items))
        .catch(() => alive && setFound([]));
      if (scope === "all")
        api<RecipesResponse>("GET", `/recipes?q=${encodeURIComponent(key)}`)
          .then((r) => alive && setRecipeHits(r.recipes.filter((x) => x.status === "published" || x.canEdit)))
          .catch(() => alive && setRecipeHits([]));
    }, 400);
    return () => {
      alive = false;
      clearTimeout(t);
    };
  }, [scope, key, !!view]);

  const openFolder = async (f: AlbumFolder) => {
    if (f.locked) return void flashText(f.lockReason || "沒有權限進入這個相簿");
    // Line儲存櫃裡某位會員的資料夾（杜杜龍 2026-12-11）：內容（照片、影片、連結、檔案）由儲存櫃畫面自己讀，不走相簿照片的網址。
    if (f.kind === "locker") return void (setView({ folder: f, items: [] }), trackUsage("album_folder", "Line儲存櫃"), setFocusId(undefined), setQ(""));
    if (busy) return;
    setBusy(true);
    try {
      const r = await api<{ folder?: AlbumFolder; items: CoverMediaItem[] }>("GET", `/albums/folder?id=${encodeURIComponent(f.id)}`);
      const items = r.items.filter((x) => x.kind === "image");
      if (!items.length && f.kind !== "album") return void flashText("這個相簿還沒有照片"); // 自建相簿：空的也能進去（才能上傳、往下新增相簿）
      setView({ folder: r.folder ?? f, items });
      trackUsage("album_folder", f.kind === "album" ? "自建相簿" : (groups.find((g) => g.id === f.groupId)?.label ?? f.groupId));
      setFocusId(undefined);
      setQ("");
    } catch (e) {
      flashText((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const gap = 10;
  // 大螢幕開側邊欄時，主畫面變窄（相簿往右推）：資料夾卡片的欄數與寬度隨主畫面寬度算（杜杜龍 2026-11-25）。
  // 電腦網頁版直式視窗（杜杜龍 2026-12-15 回報一列只剩 1 個）：視窗寬度含捲軸，算出來的 2 欄放不下被擠成 1 欄；
  // 改用格子實際量到的寬度（已扣掉捲軸），量到之前才用視窗寬度估。
  const [gridW, setGridW] = useState(0);
  const mainW = gridW || win.width - insets.left - insets.right - 16 * 2;
  const colsFor = (w: number) => (w >= 900 ? 5 : w >= 640 ? 4 : w >= 420 ? 3 : 2); // 手機直式 2 個；手機橫式、平板、電腦自動增加（杜杜龍 2026-12-15）
  const cols = colsFor(mainW);
  const cardW = Math.floor((mainW - gap * (cols - 1)) / cols);
  // 資料夾裡的下一層（例如 Line儲存櫃）：用實際量到的寬度算一列幾個，不靠視窗寬度（放在照片格裡時寬度和視窗不一樣）。
  const [stripW, setStripW] = useState(0);
  const stripCols = colsFor(stripW || mainW);
  const stripCardW = Math.floor(((stripW || mainW) - gap * (stripCols - 1)) / stripCols);
  const thirdW = Math.floor((mainW - 4 * (cols * 2 - 1)) / (cols * 2));
  const catCustoms = cur ? kidsOf(`group:${cur.id}`) : [];
  const folders = [...catCustoms, ...(cur?.folders ?? [])].filter((f) => !key || `${folderName(f)} ${f.subtitle ?? ""}`.toLowerCase().includes(key)); // 類別裡：自建相簿排在前面
  const allFolderHits = scope === "all" && key ? listable.filter((f) => `${folderName(f)} ${f.subtitle ?? ""}`.toLowerCase().includes(key)) : [];

  const card = (f: AlbumFolder, w = cardW) => {
    const half = Math.floor((w - 6) / 2);
    const own = f.kind === "album";
    // 「Line儲存櫃」相簿的縮圖一律是 LINE 標誌；會員的儲存櫃還沒有照片時也用它（杜杜龍 2026-12-12）。
    const lineLogo = !f.locked && ((own && kidsOf(f.id).some((k) => k.kind === "locker")) || (f.kind === "locker" && !f.thumbs.length));
    return (
      <Pressable key={f.id} accessibilityRole="button" accessibilityLabel={`${own ? "相簿 " : ""}${folderName(f)}，${f.count} 張${f.locked ? "，沒有權限" : ""}`} onPress={() => void openFolder(f)} style={({ pressed }) => [{ width: w, borderRadius: 12, backgroundColor: ink.card, padding: 3, opacity: pressed ? 0.75 : 1 }]}>
        <View style={{ width: w - 6, height: w - 6, borderRadius: 9, overflow: "hidden", flexDirection: "row", flexWrap: "wrap", gap: 2, backgroundColor: ink.tile }}>
          {[0, 1, 2, 3].map((i) => (
            <View key={i} style={{ width: half - 1, height: half - 1, backgroundColor: ink.tile2 }}>
              {f.thumbs[i] ? <Image source={{ uri: thumb(resolveUrl(f.thumbs[i]!), 200) }} style={{ width: "100%", height: "100%" }} resizeMode="cover" accessibilityIgnoresInvertColors /> : null}
            </View>
          ))}
          {lineLogo ? (
            <View style={StyleSheet.absoluteFill} pointerEvents="none">
              <LineLogo size={w - 6} />
            </View>
          ) : own && !f.thumbs.length ? (
            <View style={[StyleSheet.absoluteFill, { alignItems: "center", justifyContent: "center" }]} pointerEvents="none">
              <Ionicons name="albums-outline" size={Math.round(w / 4)} color={ink.muted} {...UI_ONLY} />
            </View>
          ) : null}
          {f.superOnly ? (
            // 只有超級管理員看得到的資料夾（人物封面照的「非寰宇」，杜杜龍 2026-12-15）：左上角明顯的鎖頭標籤。
            <View pointerEvents="none" style={{ position: "absolute", top: 6, left: 6, right: 6, flexDirection: "row" }}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: 8, paddingVertical: 4, borderRadius: 999, backgroundColor: "#B3261E", borderWidth: 1.5, borderColor: "#fff", flexShrink: 1 }}>
                <Ionicons name="lock-closed" size={14} color="#fff" {...UI_ONLY} />
                <AppText variant="caption" numberOfLines={1} {...UI_ONLY_TEXT} style={{ color: "#fff", fontWeight: "800", flexShrink: 1 }}>超級管理員專屬</AppText>
              </View>
            </View>
          ) : null}
          {f.locked ? (
            <View style={[StyleSheet.absoluteFill, { backgroundColor: "rgba(0,0,0,0.62)", alignItems: "center", justifyContent: "center", gap: 4, padding: 8 }]}>
              <Ionicons name="lock-closed" size={30} color="#fff" style={THUMB_TEXT_FX} {...UI_ONLY} />
              <AppText variant="caption" numberOfLines={2} {...UI_ONLY_TEXT} style={{ ...THUMB_TEXT_FX, ...THUMB_TEXT_ROOM, textAlign: "center", fontWeight: "700" }}>{f.lockReason || "沒有權限"}</AppText>
            </View>
          ) : null}
        </View>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 6, paddingVertical: 6 }}>
          {own ? <Ionicons name="albums" size={16} color={ink.muted} {...UI_ONLY} /> : null}
          <AppText variant="callout" numberOfLines={1} {...UI_ONLY_TEXT} style={{ flex: 1, color: ink.text, fontWeight: ink.nameWeight }}>{folderName(f)}</AppText>
          <AppText variant="caption" {...UI_ONLY_TEXT} style={{ color: ink.muted }}>{own && f.superOnly ? kidsOf(f.id).length : f.count}</AppText>
        </View>
        {f.subtitle ? <AppText variant="caption" numberOfLines={1} {...UI_ONLY_TEXT} style={{ color: ink.muted, paddingHorizontal: 6, paddingBottom: 6 }}>{f.subtitle}</AppText> : null}
      </Pressable>
    );
  };
  // 相簿首頁的「類別資料夾」（款式 C 的大類別標籤改成這個）：4 格預覽取自該類別資料夾的封面；此頁搜尋會過濾類別名稱。
  const homeCats = groups.filter((g) => !key || g.label.toLowerCase().includes(key));
  const pageFound = scope === "all" || !cur ? found : found && found.filter((p) => cur.folders.some((f) => f.id === p.folderId) || catCustoms.some((f) => f.id === p.folderId)); // 此頁＝目前這個類別裡的照片
  /** 搜尋到的照片格（「全部」搜尋，以及在類別／首頁搜尋時），點開用看圖畫面；文字比對與 AI 語意比對的結果都在裡面。 */
  const photosBlock = () => (
    <>
      <AppText variant="callout" {...UI_ONLY_TEXT} style={{ color: ink.muted, fontWeight: "700" }}>{pageFound === null ? (key.length < 2 ? "請輸入至少 2 個字" : "搜尋中…") : `照片 ${pageFound.length} 張`}</AppText>
      {pageFound?.length ? (
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 4 }}>
          {pageFound.map((p, i) => (
            <Pressable key={p.id} accessibilityRole="button" accessibilityLabel={`${p.folderTitle} 的照片`} onPress={() => onPick({ folder: null, title: `搜尋「${q.trim()}」`, items: pageFound, index: i })} style={{ width: thirdW, height: thirdW, backgroundColor: ink.card }}>
              <Image source={{ uri: thumb(resolveUrl(p.url), 240) }} style={{ width: "100%", height: "100%" }} resizeMode="cover" accessibilityIgnoresInvertColors />
            </Pressable>
          ))}
        </View>
      ) : null}
    </>
  );
  const homeFolderHits = key ? listable.filter((f) => `${folderName(f)} ${f.subtitle ?? ""}`.toLowerCase().includes(key)) : [];
  const catCard = (g: (typeof groups)[number]) => {
    const half = Math.floor((cardW - 6) / 2);
    const photos = g.folders.reduce((n, f) => n + f.count, 0);
    const nFolders = g.folders.length + kidsOf(`group:${g.id}`).length;
    return (
      <Pressable key={g.id} accessibilityRole="button" accessibilityLabel={`${g.label}，${nFolders} 個資料夾，${photos} 張`} onPress={() => (setGroup(g.id), setQ(""))} style={({ pressed }) => [{ width: cardW, borderRadius: 12, backgroundColor: ink.card, padding: 3, opacity: pressed ? 0.75 : 1 }]}>
        <View style={{ width: cardW - 6, height: cardW - 6, borderRadius: 9, overflow: "hidden", flexDirection: "row", flexWrap: "wrap", gap: 2, backgroundColor: ink.tile }}>
          {[0, 1, 2, 3].map((i) => (
            <View key={i} style={{ width: half - 1, height: half - 1, backgroundColor: ink.tile2 }}>
              {g.folders[i]?.thumbs[0] ? <Image source={{ uri: thumb(resolveUrl(g.folders[i]!.thumbs[0]!), 200) }} style={{ width: "100%", height: "100%" }} resizeMode="cover" accessibilityIgnoresInvertColors /> : null}
            </View>
          ))}
        </View>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 6, paddingVertical: 6 }}>
          <Ionicons name="folder" size={16} color={ink.muted} {...UI_ONLY} />
          <AppText variant="callout" numberOfLines={1} {...UI_ONLY_TEXT} style={{ flex: 1, color: ink.text, fontWeight: ink.nameWeight }}>{g.label}</AppText>
          <AppText variant="caption" {...UI_ONLY_TEXT} style={{ color: ink.muted }}>{nFolders}</AppText>
        </View>
      </Pressable>
    );
  };
  // 食譜專區的類別卡（杜杜龍 2026-11-26）：不是照片資料夾，點進去是食譜列表；永遠顯示（沒有食譜時也要有入口讓會員投稿）。
  const recipeList = recipes.data?.recipes ?? [];
  const recipeCard = () => {
    const half = Math.floor((cardW - 6) / 2);
    const withThumb = recipeList.filter((r) => r.thumb);
    return (
      <Pressable key="recipe" accessibilityRole="button" accessibilityLabel={`食譜，${recipeList.length} 道`} onPress={() => (setRecipeCat("all"), setGroup("recipe"), setQ(""))} style={({ pressed }) => [{ width: cardW, borderRadius: 12, backgroundColor: ink.card, padding: 3, opacity: pressed ? 0.75 : 1 }]}>
        <View style={{ width: cardW - 6, height: cardW - 6, borderRadius: 9, overflow: "hidden", flexDirection: "row", flexWrap: "wrap", gap: 2, backgroundColor: ink.tile }}>
          {[0, 1, 2, 3].map((i) => (
            <View key={i} style={{ width: half - 1, height: half - 1, backgroundColor: ink.tile2, alignItems: "center", justifyContent: "center" }}>
              {withThumb[i]?.thumb ? <Image source={{ uri: thumb(resolveUrl(withThumb[i]!.thumb!), 200) }} style={{ width: "100%", height: "100%" }} resizeMode="cover" accessibilityIgnoresInvertColors /> : i === 0 && !withThumb.length ? <Ionicons name="restaurant-outline" size={28} color={ink.muted} {...UI_ONLY} /> : null}
            </View>
          ))}
        </View>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 6, paddingVertical: 6 }}>
          <Ionicons name="folder" size={16} color={ink.muted} {...UI_ONLY} />
          <AppText variant="callout" numberOfLines={1} {...UI_ONLY_TEXT} style={{ flex: 1, color: ink.text, fontWeight: ink.nameWeight }}>食譜</AppText>
          <AppText variant="caption" {...UI_ONLY_TEXT} style={{ color: ink.muted }}>{recipeList.length}</AppText>
        </View>
      </Pressable>
    );
  };
  const btn = (label: string, onPress: () => void, icon: string, on = false) => (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} style={[styles.tool, { backgroundColor: ink.soft }, on && { backgroundColor: "#2e7d32" }]}>
      <Ionicons name={icon as never} size={20} color={on ? "#fff" : ink.icon} {...UI_ONLY} />
    </Pressable>
  );


  // 資料夾裡的照片（此頁搜尋會過濾）
  const inSub = hasSubs && sub !== null ? view!.items.filter((p) => (p.folderId ?? "") === sub) : view?.items ?? [];
  const filtered = view ? (scope === "page" && key ? inSub.filter((p) => matchAlbumItem(p, key, sem)) : inSub) : [];
  // 排序（杜杜龍 2026-11-25；2026-12-09 改預設）：活動日期、上傳時間；點一下切換新到舊／舊到新。
  // 預設（還沒點過）：有「活動日期排序」鈕的相簿（中心 EDM、中心課表）＝活動日期新到舊，其他相簿＝上傳時間新到舊；右上角對應的排序鈕直接顯示按下的狀態。
  // 活動日期排序時，沒有活動日期的照片改用上傳日期比（不再一律排最後）；兩個日期都沒有才排最後。
  const hasDateSort = !!view && ((view.folder.kind === "center" && view.folder.scope === "edm") || view.folder.kind === "schedule"); // 課表＝那個月份
  const sortNow: { key: "date" | "upload"; dir: "asc" | "desc" } = sortBy ?? { key: hasDateSort ? "date" : "upload", dir: "desc" };
  const sortVal = (p: (typeof filtered)[number]) => (sortNow.key === "date" ? p.eventDate || p.createdAt || "" : p.createdAt ?? "");
  const shown = [...filtered].sort((a, b) => {
    const va = sortVal(a);
    const vb = sortVal(b);
    if (!va || !vb) return va ? -1 : vb ? 1 : 0;
    return sortNow.dir === "asc" ? va.localeCompare(vb) : vb.localeCompare(va);
  });
  const sortBtn = (k: "date" | "upload", icon: string, label: string) => {
    const on = sortNow.key === k;
    return (
      <Pressable key={k} accessibilityRole="button" accessibilityLabel={`${label}${on ? (sortNow.dir === "desc" ? "，目前新到舊" : "，目前舊到新") : ""}`} onPress={() => {
        const dir = on ? (sortNow.dir === "desc" ? "asc" : "desc") : "desc";
        setSortBy({ key: k, dir });
        trackUsage("album_sort", k === "date" ? "活動日期" : "上傳時間");
        // 點了跳出該功能的文字提示（與課程頁切換檢視模式同款的全螢幕提醒視窗 showFlash）
        showFlash({ icon: <Ionicons name={icon as never} size={FLASH_ICON - 3} color="#2E7D32" />, title: label, body: dir === "desc" ? "新到舊" : "舊到新" });
      }} style={[styles.tool, { backgroundColor: ink.soft }, on && { backgroundColor: "#2e7d32" }]}>
        <Ionicons name={icon as never} size={19} color={on ? "#fff" : ink.icon} {...UI_ONLY} />
        {on ? <Ionicons name={sortNow.dir === "desc" ? "arrow-down" : "arrow-up"} size={11} color={on ? "#fff" : ink.icon} style={{ position: "absolute", right: 4, bottom: 4 }} {...UI_ONLY} /> : null}
      </Pressable>
    );
  };
  // 這個資料夾裡的下一層自建相簿：一排橫向卡片（可左右滑），放在照片格上方。
  // 搜尋「此頁」時下一層相簿也照名稱過濾（杜杜龍 2026-12-11：Line儲存櫃底下是每位會員的資料夾，要能用名字找）。
  const viewKids = view ? kidsOf(view.folder.id).filter((f) => !key || scope !== "page" || `${folderName(f)} ${f.subtitle ?? ""}`.toLowerCase().includes(key)) : [];
  // 這個相簿自己沒有照片、只有下一層（例如 Line儲存櫃）：下一層用整頁的格子排（好找）；有照片時才是照片格上方的一排橫向卡片。
  const kidStrip = viewKids.length ? (
    view && !view.items.length ? (
      <View onLayout={(e) => setStripW(Math.floor(e.nativeEvent.layout.width))} style={{ flexDirection: "row", flexWrap: "wrap", gap }}>{viewKids.map((f) => card(f, stripCardW))}</View>
    ) : (
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
        {viewKids.map((f) => card(f, Math.min(cardW, 132)))}
      </ScrollView>
    )
  ) : null;
  const emptyHint = view?.folder.kind === "album" && !view.items.length && !kidsOf(view.folder.id).length ? <AppText {...UI_ONLY_TEXT} style={{ color: ink.muted }}>{view.folder.canEdit ? "這個相簿還沒有照片，按右下角綠色＋上傳照片或新增相簿。" : "這個相簿還沒有照片。"}</AppText> : null;
  const reloadView = async () => {
    if (!view) return void reload(); // 相簿首頁／類別：重新讀資料夾清單（例如剛新增了相簿）
    if (view.folder.kind === "locker") return void reload(); // 儲存櫃的內容由 LockerBody 自己重讀，這裡只更新資料夾清單的數量
    try {
      const r = await api<{ folder?: AlbumFolder; items: CoverMediaItem[] }>("GET", `/albums/folder?id=${encodeURIComponent(view.folder.id)}`);
      setView({ folder: r.folder ?? view.folder, items: r.items.filter((x) => x.kind === "image") });
      reload();
      sf.reload();
    } catch (e) {
      flashText((e as Error).message);
    }
  };
  // 相簿頁右下角＋要知道目前開著哪個資料夾（杜杜龍 2026-12-09）；＋上傳完會 bumpAlbum()，這裡重新讀取。
  useEffect(() => {
    // 沒開資料夾時：食譜類別＝recipe（＋＝新增食譜）；相簿首頁或其他類別＝home（＋＝可新增的相簿：教材卡、食譜、自己中心的上傳）。
    // addAlbum＝這個畫面可以新增相簿（伺服器給的 canAddAlbum；食譜類別沒有）。
    // 面板（新增相簿、子資料夾、資訊與權限）打開時藏起右下角＋，免得浮在面板上面被誤按。
    if (csheet || fsheet || panel) return void setAlbumCurrent(null);
    setAlbumCurrent(view ? { id: view.folder.id, kind: view.folder.kind, key: view.folder.key, title: view.folder.title, scope: view.folder.scope, canEdit: !!view.folder.canEdit, sub: hasSubs ? sub : null, addAlbum: !!view.folder.canAddAlbum } : { id: "", kind: group === "recipe" ? "recipe" : "home", key: group ?? "", title: "", canEdit: false, addAlbum: group !== "recipe" && !!data?.canAddAlbum });
  }, [view?.folder.id, view?.folder.canEdit, view?.folder.canAddAlbum, view?.folder.title, sub, hasSubs, group, data?.canAddAlbum, !!csheet, !!fsheet, !!panel]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => onNewRecipe(() => (setView(null), setRecipeCat("all"), setGroup("recipe"), setQ(""))), []);
  // 右下角＋「新增相簿」：新增在目前畫面（打開的相簿裡、類別裡，或相簿首頁）。
  const placeRef = useRef({ parent: "", where: `${ALBUM_ZONE_NAME}首頁` });
  placeRef.current = view ? { parent: view.folder.id, where: folderName(view.folder) } : cur ? { parent: `group:${cur.id}`, where: cur.label } : { parent: "", where: `${ALBUM_ZONE_NAME}首頁` };
  useEffect(() => onNewAlbum(() => setCsheet({ t: "new", ...placeRef.current })), []);
  /** 往上一層（杜杜龍 2026-12-09 多層相簿）：自建相簿回到它所在的畫面（上一層相簿、資料夾、類別或首頁）；其他資料夾回到類別。 */
  const goUp = () => {
    if (!view) return;
    setSortBy(null);
    const p = view.folder.kind === "album" || view.folder.kind === "locker" ? (view.folder.parent ?? "") : null;
    if (p === null) return void (setGroup(cur?.id ?? null), setView(null));
    if (p === "") return void (setGroup(null), setView(null));
    if (p.startsWith("group:")) return void (setGroup(p.slice(6)), setView(null));
    const pf = allFolders.find((f) => f.id === p);
    if (pf && !pf.locked) return void openFolder(pf);
    setGroup(cur?.id ?? null);
    setView(null);
  };
  const parentName = (f: AlbumFolder) => {
    const p = f.parent ?? "";
    if (!p) return ALBUM_ZONE_NAME;
    if (p.startsWith("group:")) return groups.find((g) => g.id === p.slice(6))?.label ?? ALBUM_ZONE_NAME;
    const pf = allFolders.find((x) => x.id === p);
    return pf ? folderName(pf) : ALBUM_ZONE_NAME;
  };
  useEffect(() => () => setAlbumCurrent(null), []);
  const reloadRef = useRef(reloadView);
  reloadRef.current = reloadView;
  useEffect(() => onAlbumBump(() => void reloadRef.current()), []);

  // 上方工具列（TopBar）：右側「設定」鈕（超級管理員）——相簿首頁／類別＝全部相簿的上傳權限；打開資料夾＝這個資料夾的資訊與權限。返回鍵＝退一層（資料夾 → 類別 → 首頁；已在首頁回傳 false，交給相簿看圖離開頁面）。
  usePageBack(() => {
    // 從中心卡的連結直接開這個資料夾：返回＝回到真正的上一頁（album-memory.ts 的 albumDirect，杜杜龍 2026-12-09）。
    if (view && !(hasSubs && sub !== null) && albumDirect() === view.folder.id) return false;
    if (view) {
      if (hasSubs && sub !== null) setSub(null);
      else goUp();
      return true;
    }
    if (group) return (setGroup(null), setQ(""), true);
    return false;
  }, 2);
  useEffect(() => {
    if (view && !view.items.length && view.folder.kind !== "locker") void reloadView(); // 從單張看圖回到資料夾：重新讀這個資料夾的照片
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  // 回到上次位置（杜杜龍 2026-11-25）：資料讀回來後，開到上次的類別／資料夾；沒權限或不存在了就停在相簿首頁／該類別。
  const [ready, setReady] = useState(!restore || !!initial);
  const [focusId, setFocusId] = useState<string | undefined>(initial?.focusId); // 回到資料夾時要停在哪張照片
  useEffect(() => {
    if (ready || !data) return;
    setReady(true);
    if (!restore) return;
    const g = data.groups.find((x) => x.id === restore.group);
    if (g) setGroup(g.id);
    const f = restore.folder ? [...data.groups.flatMap((x) => x.folders), ...(data.customs ?? [])].find((x) => x.id === restore.folder) : undefined;
    if (f && !f.locked) void openFolder(f);
  }, [ready, data]); // eslint-disable-line react-hooks/exhaustive-deps
  // 位置有變就記下來（還原完成前不記，免得把上次的位置蓋掉）。
  useEffect(() => {
    if (ready && data && !busy) saveAlbumPos({ group: cur?.id ?? null, folder: view?.folder.id ?? null, photo: null, mode: "library" });
  }, [ready, busy, cur?.id, view?.folder.id]); // eslint-disable-line react-hooks/exhaustive-deps

  // 每一層的網址（杜杜龍 2026-12-11）：網址＝/album/上一層…/這一層；超級管理員可以按「網址」自訂這一層的名稱。
  // 會員的儲存櫃（locker）由儲存櫃畫面自己顯示網址與設定，這裡不處理。
  const urlNode = view ? (view.folder.kind === "locker" || !view.folder.path ? null : { target: view.folder.id, path: view.folder.path, name: folderName(view.folder) }) : cur?.path ? { target: `group:${cur.id}`, path: cur.path, name: cur.label } : inRecipe && data?.recipePath ? { target: "group:recipe", path: data.recipePath, name: "食譜" } : null;
  const herePath = view ? (view.folder.kind === "locker" ? null : (view.folder.path ?? null)) : (urlNode?.path ?? "");
  useEffect(() => {
    // 網址列顯示目前這一層的網址（導覽套件記的仍是 /album，見 lib/url-alias.ts）；還原上次位置完成前不動。
    if (!ready || !data || busy || herePath === null) return;
    if (typeof window !== "undefined" && window.location?.pathname?.startsWith("/finder")) showUrlAlias(albumUrl(herePath));
  }, [ready, !!data, busy, herePath]); // eslint-disable-line react-hooks/exhaustive-deps
  const [urlSheet, setUrlSheet] = useState(false);
  const showSettings = admin && view?.folder.kind !== "person" && view?.folder.kind !== "schedule" && view?.folder.kind !== "album" && view?.folder.kind !== "locker";
  const showUrl = !!data?.canEditUrl && !!urlNode;
  // 工具列標題＝目前這一層的名稱（杜杜龍 2026-12-16：相簿名稱不再放照片上方的膠囊，改顯示在上方工具列；每一層一致）。
  const levelTitle = scope === "all" && key ? `搜尋「${q.trim()}」` : view ? (hasSubs && sub !== null ? subName : view.folder.kind === "locker" ? `${folderName(view.folder)}的頻道` : folderName(view.folder)) : inRecipe ? "食譜" : cur ? cur.label : undefined;
  useHeaderSlot(
    1,
    showSettings || showUrl ? (
      <>
        {showUrl ? <TopBarButton label="網址" accessibilityLabel="這一層的網址名稱" iconName="link-outline" onPress={() => setUrlSheet(true)} /> : null}
        {showSettings ? <TopBarButton label="設定" accessibilityLabel={view ? "相簿資訊與權限" : "相簿權限設定"} iconName="settings-outline" onPress={() => setPanel(view ? "info" : "perms")} /> : null}
      </>
    ) : null,
    levelTitle,
  );
  // 搜尋列右邊同一列的小圓鈕（杜杜龍 2026-12-16：排序等按鈕縮小、和搜尋框放同一列；每一層一致）。
  const searching = scope === "all" && !!key;
  const recipeSortBtn = (
    <Pressable key="rsort" accessibilityRole="button" accessibilityLabel={`上傳時間排序${recipeSort ? (recipeSort === "desc" ? "，目前新到舊" : "，目前舊到新") : ""}`} onPress={() => {
      const dir = recipeSort === "desc" ? "asc" : "desc";
      setRecipeSort(dir);
      trackUsage("album_sort", "上傳時間");
      showFlash({ icon: <Ionicons name="time-outline" size={FLASH_ICON - 3} color="#2E7D32" />, title: "上傳時間排序", body: dir === "desc" ? "新到舊" : "舊到新" });
    }} style={[styles.tool, { backgroundColor: ink.soft }, recipeSort && { backgroundColor: "#2e7d32" }]}>
      <Ionicons name="time-outline" size={19} color={recipeSort ? "#fff" : ink.icon} {...UI_ONLY} />
      {recipeSort ? <Ionicons name={recipeSort === "desc" ? "arrow-down" : "arrow-up"} size={11} color="#fff" style={{ position: "absolute", right: 4, bottom: 4 }} {...UI_ONLY} /> : null}
    </Pressable>
  );
  const gridView = !!view && !(hasSubs && sub === null && !key && sf.subs) && view.folder.kind !== "locker";
  const searchRight = searching ? null : inRecipe ? (
    recipeSortBtn
  ) : view && hasSubs && sub === null && !key && sf.subs ? (
    sf.subs.canManage ? btn("管理資料夾", () => setFsheet({ t: "manage" }), "folder-open-outline") : null
  ) : gridView && view ? (
    <View style={{ flexDirection: "row", gap: 6 }}>
      {view.folder.kind === "album" && view.folder.canEdit ? btn("相簿選項（重新命名、刪除）", () => setCsheet({ t: "menu", folder: view.folder, empty: !view.items.length && !viewKids.length }), "ellipsis-horizontal") : null}
      {hasDateSort ? sortBtn("date", "calendar-outline", "活動日期排序") : null}
      {sortBtn("upload", "time-outline", "上傳時間排序")}
    </View>
  ) : null;
  const recipeBlock = () =>
    recipeHits?.length ? (
      <>
        <AppText variant="callout" {...UI_ONLY_TEXT} style={{ color: ink.muted, fontWeight: "700" }}>{`食譜 ${recipeHits.length} 道`}</AppText>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap }}>
          {recipeHits.map((r) => (
            <Pressable key={r.id} accessibilityRole="button" accessibilityLabel={`食譜 ${r.title}`} onPress={() => (setRecipeOpen(r.id), setRecipeCat("all"), setView(null), setGroup("recipe"), setQ(""))} style={({ pressed }) => ({ width: cardW, borderRadius: 12, backgroundColor: ink.card, padding: 3, opacity: pressed ? 0.75 : 1 })}>
              <View style={{ width: cardW - 6, height: Math.round((cardW - 6) * 0.7), borderRadius: 9, overflow: "hidden", backgroundColor: ink.tile, alignItems: "center", justifyContent: "center" }}>
                {r.thumb ? <Image source={{ uri: thumb(resolveUrl(r.thumb), 240) }} style={{ width: "100%", height: "100%" }} resizeMode="cover" accessibilityIgnoresInvertColors /> : <Ionicons name="restaurant-outline" size={28} color={ink.muted} {...UI_ONLY} />}
              </View>
              <AppText variant="callout" numberOfLines={1} {...UI_ONLY_TEXT} style={{ color: ink.text, fontWeight: ink.nameWeight, paddingHorizontal: 6, paddingTop: 6 }}>{r.title}</AppText>
              <AppText variant="caption" numberOfLines={1} {...UI_ONLY_TEXT} style={{ color: ink.muted, paddingHorizontal: 6, paddingBottom: 6 }}>{r.authorName}</AppText>
            </Pressable>
          ))}
        </View>
      </>
    ) : null;
  return (
    <View style={[StyleSheet.absoluteFill, { backgroundColor: ink.bg }]} pointerEvents="auto">
      <View style={{ flex: 1, minHeight: 0, flexDirection: "row" }}>
      <View style={{ flex: 1, minWidth: 0 }}>
        {/* 搜尋列：與頁面相簿共用 AlbumSearchBar（深色款＋「此頁／全部」切換），永遠顯示 */}
        <View style={{ paddingHorizontal: 16, paddingTop: 12 }}>
          <AlbumSearchBar dark q={q} setQ={setQ} scope={scope} onScope={setScope} right={searchRight} placeholder={scope === "page" ? (inRecipe ? "搜尋食譜的名稱、食材" : view?.folder.kind === "locker" ? "搜尋這個儲存櫃的檔案名稱" : view && !view.items.length && kidsOf(view.folder.id).length ? "搜尋這裡的資料夾名稱" : view ? "搜尋這個資料夾的照片" : cur ? `搜尋「${cur.label}」裡的資料夾與照片` : "搜尋相簿類別與資料夾") : "搜尋全部相簿的場景、照片文字"} />
        </View>
        {inRecipe && !(scope === "all" && key) ? (
          <RecipeZone key={recipeCat} initialCat={recipeCat} initialOpen={recipeOpen} onOpened={() => setRecipeOpen(null)} sortDir={recipeSort} q={q} onOpenPhotos={(title, items, index) => onPick({ folder: null, title, items, index })} />
        ) : view && hasSubs && sub === null && !key && sf.subs ? (
          <View style={{ flex: 1, minHeight: 0, paddingTop: 6, gap: 8 }}>
            {kidStrip ? <View style={{ paddingHorizontal: ALBUM_PAD_X }}>{kidStrip}</View> : null}
            <SubfolderHome padX={ALBUM_PAD_X} subs={sf.subs} bottomPad={insets.bottom + 32} onOpen={(id) => setSub(id)} onNew={() => setFsheet({ t: "new", move: false })} onMenu={(id) => setFsheet({ t: "menu", id })} />
          </View>
        ) : view && view.folder.kind === "locker" && !(scope === "all" && key) ? (
          // Line儲存櫃：某位會員的資料夾——用儲存櫃自己的畫面（資料夾、照片／影片／連結／檔案分類；上傳走右下角＋）。
          <ScrollView contentContainerStyle={{ padding: ALBUM_PAD_X, paddingBottom: insets.bottom + 96 }}>
            <LockerBody key={view.folder.key} owner={view.folder.key} query={scope === "page" ? key : ""} alias />
          </ScrollView>
        ) : view && !(scope === "all" && key) ? (
          <View style={{ flex: 1, minHeight: 0, paddingTop: 6 }}>
            <LightboxGrid
              embedded
              noHeading
              padX={ALBUM_PAD_X}
              list={shown.map((x) => lightboxItem(x, folderName(view.folder)))}
              current={focusId ? shown.findIndex((x) => x.id === focusId) : -1}
              heading={hasSubs && sub !== null ? subName : folderName(view.folder)}
              parent={hasSubs && sub !== null ? folderName(view.folder) : view.folder.kind === "album" ? parentName(view.folder) : undefined}
              onMove={isBlock && sf.subs?.canManage ? (ids) => (setMoveIds(ids), setFsheet({ t: "move" })) : undefined}
              // 上傳一律走相簿頁右下角綠色＋（杜杜龍 2026-12-09，移除長條上傳鈕）；這裡只留區塊相簿的「新增資料夾」（不是上傳），以及這個相簿裡的下一層自建相簿。
              extra={
                (isBlock && !hasSubs && !key && sf.subs?.canManage) || kidStrip || emptyHint ? (
                  <View style={{ gap: 8 }}>
                    {isBlock && !hasSubs && !key && sf.subs?.canManage ? <View style={{ flexDirection: "row", justifyContent: "flex-end" }}>{btn("新增資料夾", () => setFsheet({ t: "new", move: false }), "folder-open-outline")}</View> : null}
                    {kidStrip}
                    {emptyHint}
                  </View>
                ) : undefined
              }
              onPick={(i) => onPick({ folder: view.folder, title: folderName(view.folder), items: shown, index: i })}
              onClose={() => (hasSubs && sub !== null ? setSub(null) : goUp())}
            />
          </View>
        ) : (
        <ScrollView contentContainerStyle={{ padding: ALBUM_PAD_X, paddingBottom: insets.bottom + 32 }}>
          <View style={{ gap: 14 }} onLayout={(e) => setGridW(Math.floor(e.nativeEvent.layout.width))}>
          {error && !data ? <ErrorView compact message={error} onRetry={reload} /> : null}
          {loading && !data ? <AppText {...UI_ONLY_TEXT} style={{ color: ink.muted }}>讀取中…</AppText> : null}
          {scope === "all" && key ? (
            <>
              {allFolderHits.length ? <AppText variant="callout" {...UI_ONLY_TEXT} style={{ color: ink.muted, fontWeight: "700" }}>資料夾</AppText> : null}
              {allFolderHits.length ? <View style={{ flexDirection: "row", flexWrap: "wrap", gap }}>{allFolderHits.map((f) => card(f))}</View> : null}
              {recipeBlock()}
              {photosBlock()}
            </>
          ) : (
            <>
              {/* 相簿首頁：每個「類別」就是一個資料夾（有新類別會自動出現）；進去才是該類別的資料夾 */}
              {!cur ? <View style={{ flexDirection: "row", flexWrap: "wrap", gap }}>{order.map((oid) => (oid === "recipe" ? (!key || "食譜".includes(key) ? recipeCard() : null) : homeCats.filter((g) => g.id === oid).map(catCard)))}{key ? null : kidsOf("").filter((f) => !f.hidden).map((f) => card(f))}</View> : null}
              {!cur && key ? <View style={{ flexDirection: "row", flexWrap: "wrap", gap }}>{homeFolderHits.map((f) => card(f))}</View> : null}
              {cur ? <View style={{ flexDirection: "row", flexWrap: "wrap", gap }}>{folders.map((f) => card(f))}</View> : null}
              {data && ((cur && !folders.length) || (!cur && !homeCats.length && !homeFolderHits.length && !(!key || "食譜".includes(key)))) && !(key && pageFound?.length) ? <AppText {...UI_ONLY_TEXT} style={{ color: ink.muted }}>{key ? (pageFound === null && key.length >= 2 ? "搜尋中…" : "沒有符合的資料夾或照片") : "還沒有相簿照片"}</AppText> : null}
              {key ? photosBlock() : null}
            </>
          )}
          </View>
        </ScrollView>
        )}
      </View>
      </View>
      {panel === "perms" ? <AlbumPermissionsPanel onClose={() => setPanel(null)} onChanged={() => (reload(), void reloadView())} /> : null}
      {isBlock && view ? <SubfolderSheet dark sheet={fsheet} setSheet={setFsheet} blockKey={view.folder.key} subs={sf.subs} selIds={moveIds} onChanged={() => (sf.reload(), void reloadView())} onMoved={() => (trackUsage("album_move", "相簿瀏覽器"), setMoveIds([]))} /> : null}
      <CustomAlbumSheet sheet={csheet} setSheet={setCsheet} onChanged={() => void reloadView()} onDeleted={() => (goUp(), reload())} />
      {urlSheet && urlNode ? (
        <UrlNameSheet
          title={`「${urlNode.name}」的網址名稱`}
          parentPath={urlNode.path.includes("/") ? urlNode.path.slice(0, urlNode.path.lastIndexOf("/")) : ""}
          current={urlNode.path.slice(urlNode.path.lastIndexOf("/") + 1)}
          fallback={urlNode.target.startsWith("group:") ? urlNode.target.slice(6) : urlNode.name}
          onClose={() => setUrlSheet(false)}
          onSave={async (slug) => {
            await api("PUT", "/admin/albums/slug", { target: urlNode.target, slug });
            await reloadView();
          }}
        />
      ) : null}
      {panel === "info" && view ? <AlbumInfoPanel folderId={view.folder.id} title={folderName(view.folder)} onClose={() => setPanel(null)} onChanged={() => (reload(), void reloadView())} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  tool: { width: 40, height: 40, borderRadius: 20, backgroundColor: "rgba(255,255,255,0.18)", alignItems: "center", justifyContent: "center" },
  exit: { height: 50, minWidth: 104, paddingHorizontal: 16, borderRadius: 25, backgroundColor: "rgba(255,255,255,0.18)", alignItems: "center", justifyContent: "center" },
});
