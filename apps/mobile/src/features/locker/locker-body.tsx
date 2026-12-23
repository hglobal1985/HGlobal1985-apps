import { router } from "expo-router";
import { sizeText } from "@/features/format";
import { YoutubeLengthFill } from "./youtube-length";
import { thumbDateOf, thumbDateText } from "@/ui/thumb-duration";
import { useEffect, useRef, useState } from "react";
import { useHeaderSlot } from "@/ui/header-slot";
import { channelTitle } from "./channel-title";
import { Platform, Pressable, ScrollView, StyleSheet, View } from "react-native";
import { SafeImage } from "@/ui/safe-image";
import { api, resolveUrl, isLockerAudio, lockerShareMedia, lockerYoutubeId, youtubeThumbUrl, LOCKER_AUDIO_LABEL, LOCKER_KIND_LABEL, LOCKER_KINDS, LOCKER_NAME, LOCKER_SEARCH_SCOPE_LABEL, type LockerDefaultKind, type LockerFolder, type LockerItem, type LockerKind, type LockerLevel, type LockerRule, type LockerSearch, type LockerSearchHit, type LockerSearchScope, type LockerView } from "@/api/client";
import { afterSheetClose } from "@/lib/sheet-back";
import { AlbumSearchBar } from "@/features/courses/album-search";
import { CompactRow, LIST_CARD, MetaLine, RowButtons } from "@/features/courses/compact-row";
import { RowShare } from "@/features/courses/material-rows";
import { confirmSheet } from "@/features/confirm";
import { RowAddToList } from "@/features/my-lists/add-to-list";
import { UploadProgress } from "@/features/uploads/upload-progress";
import { onAlbumBump } from "@/lib/album-memory";
import { showUrlAlias } from "@/lib/url-alias";
import { usePageBack } from "@/lib/page-back";
import { shareLink, shareText, shareUrl } from "@/lib/share";
import { useApi, useSession } from "@/state/session";
import { lockerRootPath, saveLockerSnap } from "./locker-snap";
import { useUiConfig } from "@/state/ui-config";
import { useTheme } from "@/theme/theme";
import { radius, space } from "@/theme/tokens";
import { AppText, Button, Card, EmptyState, Icon, LoadingLadybug, NoticeBox, SegmentTabs, SheetRow } from "@/ui";
import { BottomSheet } from "@/ui/bottom-sheet";
import { flashText } from "@/ui/flash-notice";
import { takeLockerStart } from "./locker-current";
import { UrlNameSheet } from "./url-sheet";
import { LockerGrid } from "./locker-grid";
import { FOLDER_MAX, ITEM_MAX, LEVEL_TITLE, LevelSheet, levelIcon, levelInfo, LockerDefaultSheet, LockerMenuSheet, MoveSheet, NameSheet } from "./locker-sheets";
import { chunks, commonFolder, pasteState, setLockerClip, shareLines, SHARE_MAX } from "./locker-select";
import { selectActs, useLockerClip } from "./locker-select-bar";
import { useSelectMode } from "@/lib/select-mode";
import { SelectPasteBar, SelectToolbar } from "@/ui/select-toolbar";
import { lockerUploadSupported, pickLockerFiles, uploadLockerFiles, type UploadStep } from "./locker-upload";
import { dateOnly, fileIcon, itemHref, itemShareHref, linkHost, lockerPathUrl } from "./locker-util";

type SortBy = "up" | "file";
/** 排序：兩顆按鈕（上傳日期／檔案日期）× 方向（新到舊／舊到新），預設上傳日期・新到舊（杜杜龍 2026-12-16）。 */
type SortKey = "up-desc" | "up-asc" | "file-desc" | "file-asc";
/** 這次開網頁期間記住選的排序（換資料夾、換儲存櫃不跳回預設）。 */
let lockerSortPref: SortKey = "up-desc";
/** 每顆排序鈕各自記住上次的方向（true＝新到舊）。 */
const lockerSortDir: Record<SortBy, boolean> = { up: true, file: true };
const NO_SCALE = Platform.OS === "web" ? ({ dataSet: { noScale: "" } } as object) : {};
const SORT_LABEL: Record<SortBy, string> = { up: "上傳日期", file: "檔案日期" };
const sortBy = (k: SortKey): SortBy => (k.startsWith("file") ? "file" : "up");
const sortDesc = (k: SortKey) => k.endsWith("desc");
type Tab = "all" | LockerKind | "audio"; // 音檔（杜杜龍 2026-12-12）：資料上是「檔案」，畫面另外分一類，排在影片右邊
type Sheet = null | { t: "menu" } | { t: "add" } | { t: "uploadLevel"; files: File[] } | { t: "linkLevel"; name: string; url: string } | { t: "newFolder" } | { t: "link"; yt?: boolean } | { t: "folder"; f: LockerFolder } | { t: "renameFolder"; f: LockerFolder } | { t: "newSub"; f: LockerFolder } | { t: "lockerUrl" } | { t: "defLevel"; kind: LockerDefaultKind } | { t: "folderUrl"; f: LockerFolder } | { t: "folderLevel"; f: LockerFolder } | { t: "batchLevel" } | { t: "batchMove" } | { t: "pickRename"; it: LockerItem };

/**
 * Line儲存櫃的內容畫面（杜杜龍 2026-12-11；「我 › Line儲存櫃」、「檔案與相簿 › Line儲存櫃 › 某位會員」、儲存櫃頁共用這一份）：
 * 標題（誰的儲存櫃、誰可以看）→ 目前位置 → 這一層的資料夾 → 分類（全部／照片／影片／連結／檔案）→ 內容。
 * 照片、影片是縮圖格（點了看大圖／播放），連結、檔案是清單列（點了開連結／下載）；每一個檔案都有自己的分享連結、可以加入我的最愛。
 * 上傳、新增連結、新增資料夾：上方工具列齒輪右邊的＋（杜杜龍 2026-12-16 移除右下角＋，改放這裡）。
 * 長按縮圖或清單列＝進入多選編輯（杜杜龍 2026-12-18；只有能管理的人）：上方那一列換成操作列（全站共用的 `SelectToolbar`，`ui/select-toolbar.tsx`；按鈕清單在 `locker-select-bar.tsx`），
 * 可以整批改誰看得到、搬移、剪下貼上、分享、改名、刪除（刪除要打字確認）；純邏輯在 `locker-select.ts`。
 */
export function LockerBody({ lines, onUnbind, owner, linkToken: linkProp, folderId: controlled, onFolder, query = "", alias = false, startFolderId }: { /** 一開始停在哪個資料夾（會員編號網址直接開資料夾時給）。 */ startFolderId?: string; /** 已綁定的 LINE 名稱與解除綁定（「我」頁才給；放進儲存櫃設定選單）。 */ lines?: string[]; onUnbind?: () => void; /** 網址列跟著顯示這一層的美化網址（/album/Line儲存櫃/會員/資料夾…；檔案與相簿頁、儲存櫃頁用，「我」頁不用）。 */ alias?: boolean; /** 搜尋字（檔案與相簿頁上方的搜尋框）：只留名稱符合的資料夾與檔案。 */ query?: string; owner: string; /** 「不公開、有連結可看」的儲存櫃：網址帶來的鑰匙。 */ linkToken?: string; /** 目前資料夾由外面管（「我」頁記在網址，瀏覽器上一頁可以退回上一層）；沒給＝這裡自己記。 */ folderId?: string; onFolder?: (id: string) => void }) {
  const { c } = useTheme();
  const { config } = useUiConfig();
  // 從網址直接開進來（/album/…/資料夾）：從那個資料夾開始，並帶著網址上的連結鑰匙。
  const [start] = useState(() => (controlled === undefined ? takeLockerStart(owner) : null));
  const linkToken = linkProp ?? start?.linkToken;
  const [inner, setInner] = useState(startFolderId ?? start?.folderId ?? "");
  const folderId = controlled ?? inner;
  const go = (id: string) => (onFolder ? onFolder(id) : setInner(id));
  // 上方工具列標題＝「XXX的頻道」（杜杜龍 2026-12-17；頻道＝Line儲存櫃）。只有獨立的儲存櫃頁（alias）才改，「我」頁的工具列與按鈕照舊。
  const { data, error, loading, reload } = useApi<LockerView>(`/locker/view?owner=${encodeURIComponent(owner)}${folderId ? `&folder=${encodeURIComponent(folderId)}` : ""}${linkToken ? `&k=${encodeURIComponent(linkToken)}` : ""}`);
  useHeaderSlot(-1, null, alias && data ? channelTitle(data.locker.ownerName) : undefined);
  // 最上層記下來，下次秒開（杜杜龍 2026-12-16；只記本人看得到的、不含「不公開連結」）。
  const { member: me } = useSession();
  useEffect(() => void (me && data && !folderId && !linkToken && saveLockerSnap(me.sub, lockerRootPath(owner), data)), [data]); // eslint-disable-line react-hooks/exhaustive-deps
  const [tab, setTab] = useState<Tab>("all");
  // 排序（杜杜龍 2026-12-16 選第二款膠囊）：上傳時間（預設）／檔案日期（活動日期＞拍攝日期＞上傳日期）；縮圖上的日期跟著換。
  const [sort, setSort] = useState<SortKey>(lockerSortPref);
  const [sheet, setSheet] = useState<Sheet>(null);
  const [fresh, setFresh] = useState(false);
  // 只重新讀儲存櫃清單，不重新整理整個頁面（杜杜龍 2026-12-12）。
  const refresh = async () => {
    if (fresh) return;
    setFresh(true);
    try {
      await reload();
      flashText("已更新清單");
    } finally {
      setFresh(false);
    }
  };
  // 搜尋（杜杜龍 2026-12-12）：檔名、網址、文字內容、日期；範圍預設只搜這個儲存櫃，可切成全網站（會員的選擇存在伺服器，所有裝置同步）。
  // 搜尋框常駐在標題下方（杜杜龍 2026-12-12 選 B 款）：有打字＝正在搜尋。
  const [sq, setSq] = useState("");
  const searching = sq.trim() !== "";
  const [scope, setScope] = useState<LockerSearchScope | null>(null);
  const [found, setFound] = useState<{ key: string; res: LockerSearch } | null>(null);
  const sKey = searching ? sq.trim() : "";
  useEffect(() => {
    if (!searching) return;
    let alive = true;
    const t = setTimeout(
      () => {
        api<LockerSearch>("GET", `/locker/search?owner=${encodeURIComponent(owner)}&q=${encodeURIComponent(sKey)}${scope ? `&scope=${scope}` : ""}${linkToken ? `&k=${encodeURIComponent(linkToken)}` : ""}`).then(
          (res) => {
            if (!alive) return;
            setScope((x) => x ?? res.scope);
            setFound({ key: `${sKey}|${scope ?? res.scope}`, res });
          },
          (e: Error) => alive && flashText(e.message),
        );
      },
      sKey ? 400 : 0,
    );
    return () => {
      alive = false;
      clearTimeout(t);
    };
  }, [searching, sKey, scope, owner, linkToken]);
  const pickScope = (x: LockerSearchScope) => {
    if (x === scope) return;
    setScope(x);
    api("PUT", "/locker/search-scope", { scope: x }).catch(() => undefined); // 訪客存不了：只在這個畫面記著
  };
  const closeSearch = () => (setSq(""), setFound(null));
  const [findOpen, setFindOpen] = useState(false);
  const toggleFind = () => (findOpen ? (closeSearch(), setFindOpen(false)) : setFindOpen(true));
  const [step, setStep] = useState<UploadStep | null>(null);
  const [w, setW] = useState(0);
  const canEdit = !!data?.locker.can.edit;
  // 網址列顯示目前這一層的網址（瀏覽時跟著變；導覽套件記的仍是原本那一頁，見 lib/url-alias.ts）。
  const herePath = data ? (data.folder?.path ?? data.lockerPath) : null;
  useEffect(() => {
    if (alias && herePath) showUrlAlias(`${lockerPathUrl(herePath, data?.byCode)}${linkToken ? `?k=${encodeURIComponent(linkToken)}` : ""}`);
  }, [alias, herePath, linkToken, data?.byCode]);
  const reloadRef = useRef(reload);
  reloadRef.current = reload;
  useEffect(() => onAlbumBump(() => reloadRef.current()), []);
  // 上傳前先問「誰看得到」（杜杜龍 2026-12-16 五種權限）：選了才上傳，按取消就不傳。
  const upload = async () => {
    const files = await pickLockerFiles();
    if (!files.length) return;
    // 寰宇創辦人的儲存櫃不問、固定「寰宇白金以上」（杜杜龍 2026-12-16 永久，伺服器也會強制）。
    const fixed = data?.locker.fixedLevel;
    // 儲存櫃設定選了「手動上傳的檔案」預設（杜杜龍 2026-12-22）：直接用、不再問。
    const def = data?.locker.defaults?.upload;
    if (fixed) void uploadWith(files, fixed);
    else if (def) void uploadWith(files, def.level, def.rule);
    else setSheet({ t: "uploadLevel", files });
  };
  const uploadWith = async (files: File[], level: LockerLevel, rule?: LockerRule) => {
    const r = await uploadLockerFiles(owner, folderId, files, config.app.lockerFileMaxMb, setStep, level, rule);
    if (r.ok) flashText(`已上傳 ${r.ok} 個`);
    if (r.errors.length) flashText(r.errors[0]!);
    reloadRef.current();
  };
  // 長按進入多選編輯（杜杜龍 2026-12-18）：null＝一般模式；Set＝多選中（點一下＝勾選／取消）。換資料夾就離開多選。
  // 選取狀態用全站共用的 useSelectMode（杜杜龍 2026-12-20）；上方工具列的返回鍵：多選中先離開多選（比「退一層資料夾」優先，內建在 useSelectMode）。
  const pick = useSelectMode({ backPriority: 4 });
  const sel = pick.sel;
  const exitPick = pick.exit;
  const keepPick = pick.keep;
  const [busy, setBusy] = useState(false);
  const clip = useLockerClip();
  useEffect(() => exitPick(), [folderId, owner, exitPick]);
  // 清單重新讀取後，已經不在的檔案從勾選裡拿掉。
  useEffect(() => {
    if (!data) return;
    const ids = new Set([...data.items, ...(data.deepItems ?? []), ...(found?.res.items ?? [])].map((x) => x.id));
    keepPick((id) => ids.has(id));
  }, [data, found, keepPick]);
  // 上方工具列的返回鍵（檔案與相簿頁、儲存櫃頁）：在子資料夾裡先退一層。「我」頁由網址記位置，不用這個。
  usePageBack(() => {
    if (!folderId) return false;
    go(data?.folder?.parentId ?? "");
    return true;
  }, 3, controlled === undefined);

  if (error && !data) return <NoticeBox tone="warning" text={error} />;
  if (!data) return loading ? <LoadingLadybug /> : null;
  const { locker } = data;
  const qk = query.trim().toLowerCase();
  const hit = (name: string) => !qk || name.toLowerCase().includes(qk);
  const hits = sKey ? (found && found.key === `${sKey}|${scope}` ? found.res : null) : undefined; // undefined＝沒在搜尋；null＝搜尋中
  const pool: (LockerItem | LockerSearchHit)[] = hits === undefined ? (tab === "all" || !data.deepItems?.length ? data.items : [...data.items, ...data.deepItems].sort((a, b) => (a.createdAt < b.createdAt ? 1 : a.createdAt > b.createdAt ? -1 : 0))).filter((x) => hit(x.name)) : (hits?.items ?? []); // 分類標籤（照片、影片…）連子資料夾裡的一起列，不論幾層；「全部」只列這一層＋資料夾
  const by = sortBy(sort), dir = sortDesc(sort) ? 1 : -1;
  const pickSort = (k: SortBy) => {
    const desc = by === k ? !sortDesc(sort) : lockerSortDir[k];
    lockerSortDir[k] = desc;
    const next: SortKey = `${k}-${desc ? "desc" : "asc"}`;
    lockerSortPref = next;
    setSort(next);
  };
  // 一列放兩顆排序＋四顆圓鈕（搜尋、重新整理、設定、＋）：依寬度算圓鈕大小與字級（杜杜龍 2026-12-16 強制一列，不可變兩列）。
  const roundSize = Math.round(Math.max(30, Math.min(38, (w || 390) * 0.095)));
  const roundStyle = { width: roundSize, height: roundSize, borderRadius: roundSize / 2 };
  const sortW = ((w || 390) - 4 * roundSize - 5 * HEAD_GAP - SORT_GAP) / 2;
  // 第一行標題依剩下的寬度盡量放大（杜杜龍 2026-12-16：左右還有空間就放大字），四個中文字粗體約佔 4.1 個字寬。
  // 寬螢幕（平板、電腦橫式）：每顆排序鈕的兩行併成一行「上傳日期 ⌄新到舊」、兩顆之間拉開（杜杜龍 2026-12-16）；手機維持兩行、靠緊。
  const sortOneLine = sortW >= SORT_ONE_LINE_W;
  const fs1 = sortOneLine ? 22 : Math.max(11, Math.min(24, Math.floor((sortW - 2) / 4.1)));
  const fs2 = sortOneLine ? 15 : Math.max(9, Math.min(13, fs1 - 5));
  const dateKey = (x: LockerItem | LockerSearchHit) => (by === "file" ? thumbDateText(thumbDateOf(x)).replace(/\//g, "-") : x.createdAt);
  const sorted = [...pool].sort((a, b) => { const da = dateKey(a), db = dateKey(b); return (da < db ? 1 : da > db ? -1 : a.createdAt < b.createdAt ? 1 : a.createdAt > b.createdAt ? -1 : 0) * dir; });
  const items = sorted.filter((x) => tab === "all" || (tab === "audio" ? isLockerAudio(x) : tab === "file" ? x.kind === "file" && !isLockerAudio(x) : x.kind === tab || (tab === "video" && (!!lockerYoutubeId(x) || !!x.embedUrl)))); // YouTube 影片連結同時列在「影片」與「連結」
  const folders = hits === undefined ? data.folders.filter((f) => hit(f.name)) : (hits?.folders ?? []);
  /** 搜尋結果多帶「在誰的儲存櫃、哪個資料夾」與文字內容片段。 */
  const whereOf = (it: LockerItem | LockerSearchHit) => ("ownerName" in it ? [it.ownerSub !== owner ? `${it.ownerName}的儲存櫃` : "", it.folderName].filter(Boolean).join(" › ") : "folderName" in it && it.folderName ? `📁 ${it.folderName}` : "");
  // YouTube 影片連結（杜杜龍 2026-12-16）和影片一樣排在縮圖格：有縮圖、播放鈕、長度，點了直接在站內播放。
  const media = items.filter((x) => x.kind === "image" || x.kind === "video" || !!lockerYoutubeId(x) || !!x.embedUrl); // Facebook／Instagram 影片連結也排在縮圖格（杜杜龍 2026-12-18）
  const rows = items.filter((x) => (x.kind === "link" && !lockerYoutubeId(x) && !x.embedUrl) || x.kind === "file");
  // 點任何檔案、連結＝直接進它專屬的檔案分享頁（杜杜龍 2026-12-17：不再先跳上拉選單；播放、下載、管理都在那一頁）。
  const open = (it: LockerItem) => router.push(`${itemHref(it.id)}${linkToken ? `?k=${encodeURIComponent(linkToken)}` : ""}` as never);
  const cols = w >= 1000 ? 8 : w >= 760 ? 6 : w >= 520 ? 4 : 3; // 平板、電腦的畫面有整體放大（ui-scale），量到的寬度比實際像素小
  // 分享文字統一格式（杜杜龍 2026-12-12）：只有「檔名（寰宇行動大學）」，不加「誰的Line儲存櫃」與資料夾（杜杜龍 2026-12-17 改）
  const shareParts = (it: LockerItem) => [it.name.replace(/\.txt$/i, "")];
  const share = (it: LockerItem) => shareLink(it.name, itemShareHref(it), shareParts(it), false, lockerShareMedia(it));
  // ── 多選編輯（杜杜龍 2026-12-18）──
  // 只能選這個儲存櫃自己的檔案（搜尋「全網站」時會列出別人的，那些不能在這裡整理）。
  const canPick = (it: LockerItem) => canEdit && it.ownerSub === owner;
  const NOT_MINE = `這個檔案在別人的${LOCKER_NAME}，不能在這裡整理`;
  const startPick = (it: LockerItem) => (canPick(it) ? pick.start(it.id) : flashText(NOT_MINE));
  const tap = (it: LockerItem) => (sel ? (canPick(it) ? pick.toggle(it.id) : flashText(NOT_MINE)) : open(it));
  const known = new Map<string, LockerItem>([...data.items, ...(data.deepItems ?? []), ...(hits?.items ?? [])].map((x) => [x.id, x]));
  const picked = sel ? [...sel].flatMap((id) => (known.has(id) && canPick(known.get(id)!) ? [known.get(id)!] : [])) : [];
  const n = picked.length;
  const listedIds = items.filter(canPick).map((x) => x.id);
  const cutSet = clip && clip.owner === owner ? new Set(clip.ids) : null;
  const paste = pasteState(clip, owner, folderId);
  /** 整批送伺服器（一次最多 200 個，多的分批送）；成功就離開多選。 */
  const batch = async (path: string, body: Record<string, unknown>, okText: string, ids: string[] = picked.map((x) => x.id)): Promise<boolean> => {
    if (busy || !ids.length) return false;
    setBusy(true);
    try {
      for (const part of chunks(ids)) await api("POST", path, { owner, ids: part, ...body });
      flashText(okText);
      exitPick();
      return true;
    } catch (e) {
      flashText((e as Error).message);
      return false;
    } finally {
      setBusy(false);
      reload();
    }
  };
  const delPicked = async () => {
    const ids = picked.map((x) => x.id);
    // 刪除＝移到回收桶（杜杜龍 2026-12-20 共用回收桶：30 天內可以在「我的空間」救回），所以不用再打字確認。
    // 刪掉的檔案如果還在「已剪下」裡，一起拿掉。
    if ((await batch("/locker/items/delete", {}, `已移到回收桶 ${n} 個，30 天內可以在「我的空間」救回`, ids)) && clip) setLockerClip({ ...clip, ids: clip.ids.filter((id) => !ids.includes(id)), folders: clip.folders.filter((_, i) => !ids.includes(clip.ids[i]!)) });
  };
  const cutPicked = () => {
    setLockerClip({ owner, ids: picked.map((x) => x.id), folders: picked.map((x) => x.folderId) });
    exitPick();
    flashText(`已剪下 ${n} 個，進到要放的資料夾再按「貼到這裡」`);
  };
  const pasteHere = async () => {
    if (!clip || busy) return;
    setBusy(true);
    try {
      for (const part of chunks(clip.ids)) await api("POST", "/locker/items/move", { owner, ids: part, folderId });
      flashText(`已貼上 ${clip.ids.length} 個`);
      setLockerClip(null);
    } catch (e) {
      flashText((e as Error).message);
    } finally {
      setBusy(false);
      reload();
    }
  };
  const sharePicked = async () => {
    const r = n === 1 ? await share(picked[0]!) : await shareText(`${n} 個檔案`, shareLines(picked.map((x) => ({ name: x.name, url: shareUrl(itemShareHref(x)) }))));
    if (r === "copied") flashText(n === 1 ? "已複製連結" : `已複製 ${n} 個連結`);
  };
  // 多選操作列的按鈕（順序＝畫面上由左到右）；不能用的給 off（原因），按鈕變灰、點了跳出原因。
  const acts = selectActs({
    count: n,
    shareMax: SHARE_MAX,
    // 寰宇創辦人的儲存櫃固定「寰宇白金以上」（杜杜龍 2026-12-16 永久），不能整批改；伺服器也會擋。
    levelOff: locker.fixedLevel ? `這個${LOCKER_NAME}固定「${LEVEL_TITLE(locker.fixedLevel)}」，不能改` : undefined,
    extra: { key: "cut", label: "剪下", icon: "cut-outline", onPress: cutPicked },
    at: 2,
    onLevel: () => setSheet({ t: "batchLevel" }),
    onMove: () => setSheet({ t: "batchMove" }),
    onShare: () => void sharePicked(),
    onRename: () => setSheet({ t: "pickRename", it: picked[0]! }),
    onDelete: () => void delPicked(),
  });
  const delFolder = async (f: LockerFolder) => {
    // danger-ok: 只刪資料夾這個分類本身，裡面的檔案與下一層資料夾都留著（往上搬一層），沒有東西會遺失
    if (!(await confirmSheet({ title: `刪除資料夾「${f.name}」？`, message: "裡面的檔案與下一層資料夾不會被刪除，會往上搬一層。", confirmLabel: "刪除資料夾", danger: true }))) return;
    try {
      await api("DELETE", `/locker/folders/${f.id}`);
      if (folderId === f.id) go(f.parentId);
      else reload();
    } catch (e) {
      flashText((e as Error).message);
    }
  };
  const tabs: { key: Tab; label: string }[] = [{ key: "all", label: "全部" }, ...LOCKER_KINDS.flatMap((k) => [{ key: k as Tab, label: LOCKER_KIND_LABEL[k] }, ...(k === "video" ? [{ key: "audio" as Tab, label: LOCKER_AUDIO_LABEL }] : [])])];
  const empty = !items.length && !(tab === "all" && folders.length);
  return (
    <View style={{ gap: space.md }} onLayout={(e) => setW(Math.floor(e.nativeEvent.layout.width))}>
      {/* 上方區塊（杜杜龍 2026-12-12 選 B 款，2026-12-16 改）：標題、右邊搜尋／重新整理／設定三顆小圓鈕；（下一行灰色小字 2026-12-16 移除，資訊都在設定面板）；
          搜尋框預設收起，按搜尋鈕才浮出（蓋在內容上面）；使用規則搬進設定面板。這一塊連同目前位置、分類標籤，往下滑時永久釘在頂端（網頁 position: sticky）。 */}
      <View style={[styles.sticky, { backgroundColor: c.background }]}>
      <View style={{ gap: 2 }}>
        {/* 多選編輯中（長按縮圖進來，杜杜龍 2026-12-18）：這一列換成操作列；離開多選就換回來。 */}
        {sel ? <SelectToolbar count={n} allOn={pick.allOn(listedIds)} canAll={listedIds.length > 0} busy={busy} acts={acts} onAll={() => pick.all(listedIds)} onCancel={exitPick} /> : null}
        <View style={[styles.head, sel ? { display: "none" } : null]}>
          {/* 排序拆成兩顆按鈕（杜杜龍 2026-12-16）：「上傳日期」「檔案日期」各一顆，第一行名稱、第二行置中「箭頭＋新到舊／舊到新」（箭頭＝課程首頁分類收起展開同款 chevron）。
              點沒在用的那顆＝改用它（沿用它上次的方向）；點正在用的那顆＝新舊對調。兩顆排序＋右邊三顆圓鈕強制同一列，字級與圓鈕大小跟著螢幕寬度縮放（不跟系統字體放大，才不會擠到換行或「…」）。 */}
          <View style={[styles.sortGroup, sortOneLine && { gap: SORT_GAP_WIDE }]}>
          {(["up", "file"] as const).map((k) => {
            const on = by === k;
            const desc = on ? sortDesc(sort) : lockerSortDir[k];
            const ink = on ? c.accentText : c.textMuted;
            const fade = on ? 1 : 0.45; // 沒選中的更淡，一眼分得出（杜杜龍 2026-12-16）
            return (
              <Pressable key={k} accessibilityRole="button" accessibilityState={{ selected: on }} accessibilityLabel={on ? `目前依${SORT_LABEL[k]}・${desc ? "新到舊" : "舊到新"}排序，點一下改成${desc ? "舊到新" : "新到舊"}` : `改依${SORT_LABEL[k]}排序`} hitSlop={4} onPress={() => pickSort(k)} style={[styles.sortBtn, sortOneLine && styles.sortBtnRow, { minHeight: roundSize, opacity: fade }]}>
                <AppText numberOfLines={1} {...NO_SCALE} style={{ color: ink, fontWeight: on ? "800" : "600", fontSize: fs1, lineHeight: fs1 + 4, textAlign: "center" }}>
                  {SORT_LABEL[k]}
                </AppText>
                <View style={styles.sortSub}>
                  <Icon name={desc ? "chevron-down" : "chevron-up"} size={fs2 + 2} color={ink} />
                  <AppText numberOfLines={1} {...NO_SCALE} style={{ color: ink, fontSize: fs2, lineHeight: fs2 + 3 }}>
                    {desc ? "新到舊" : "舊到新"}
                  </AppText>
                </View>
              </Pressable>
            );
          })}
          </View>
          {/* 搜尋鈕（杜杜龍 2026-12-16）：放在原本驚嘆號的位置，預設收起；點了才浮出搜尋框，再點一次收起（同時清掉搜尋）。 */}
          <Pressable accessibilityRole="button" accessibilityLabel={findOpen ? "收起搜尋" : "搜尋儲存櫃"} accessibilityState={{ expanded: findOpen }} hitSlop={4} onPress={toggleFind} style={[styles.round, roundStyle, { backgroundColor: findOpen ? c.accent : c.accentSoft }]}>
            <Icon name={findOpen ? "close" : "search"} size={20} color={findOpen ? c.textOnAccent : c.accentText} />
          </Pressable>
          <Pressable accessibilityRole="button" accessibilityLabel="重新整理儲存櫃清單" hitSlop={4} disabled={fresh} onPress={() => void refresh()} style={[styles.round, roundStyle, { backgroundColor: c.accentSoft, opacity: fresh ? 0.5 : 1 }]}>
            <Icon name="refresh-outline" size={20} color={c.accentText} />
          </Pressable>
          {/* 設定鈕人人都有（裡面有使用規則）；不是主人時管理項目灰色不能按。 */}
          <Pressable accessibilityRole="button" accessibilityLabel="儲存櫃設定與使用規則" hitSlop={4} onPress={() => setSheet({ t: "menu" })} style={[styles.round, roundStyle, { backgroundColor: c.accentSoft }]}>
            <Icon name="settings-outline" size={20} color={c.accentText} />
          </Pressable>
          {/* ＋（杜杜龍 2026-12-16：取代右下角綠色＋）：上傳檔案、新增連結、新增資料夾。不能編輯的人照樣顯示、灰色不能按。 */}
          <Pressable accessibilityRole="button" accessibilityLabel={canEdit ? "上傳檔案、新增連結或資料夾" : "只有儲存櫃的主人可以新增"} accessibilityState={{ disabled: !canEdit }} hitSlop={4} disabled={!canEdit} onPress={() => setSheet({ t: "add" })} style={[styles.round, roundStyle, { backgroundColor: c.accent, opacity: canEdit ? 1 : 0.35 }]}>
            <Icon name="add" size={24} color={c.textOnAccent} />
          </Pressable>
        </View>
        {/* 標題下那一行灰色小字（誰可以看・中心・已用容量）已移除（杜杜龍 2026-12-16）：同樣的資訊都在右上角齒輪「儲存櫃設定」裡。 */}
      </View>
      {/* 浮動搜尋框：蓋在下面內容上面，不推動版面（杜杜龍 2026-12-16）。打字後才出現搜尋範圍與結果說明。 */}
      {findOpen ? (
        <View style={[styles.findPop, { backgroundColor: c.background, borderColor: c.border }]}>
          <AlbumSearchBar q={sq} setQ={setSq} noTag autoFocus placeholder="搜尋檔名、文字、日期（例：12/11）" />
          {/* 有打字才顯示搜尋範圍（預設只搜這個儲存櫃；切換後記住）與結果說明。 */}
          {searching ? (
            <View style={{ gap: space.sm }}>
              <SegmentTabs options={(["own", "all"] as const).map((k) => ({ key: k, label: LOCKER_SEARCH_SCOPE_LABEL[k] }))} value={scope ?? "own"} onChange={pickScope} />
              <AppText variant="caption" tone="muted">
                {hits === null ? "搜尋中…" : `找到 ${hits!.items.length} 個檔案${hits!.folders.length ? `、${hits!.folders.length} 個資料夾` : ""}${hits!.more ? "（只列最新的 200 個，請多打幾個字縮小範圍）" : ""}`}
              </AppText>
            </View>
          ) : null}
        </View>
      ) : null}
      {/* 剪下之後（杜杜龍 2026-12-18）：走到要放的資料夾，按「貼到這裡」。只有同一個儲存櫃、能管理的人看得到。 */}
      {!sel && canEdit && clip && paste !== "none" ? <SelectPasteBar count={clip.ids.length} off={paste === "same" ? "這些檔案本來就在這個資料夾；請先進到要放的資料夾" : undefined} busy={busy} onPaste={() => void pasteHere()} onCancel={() => setLockerClip(null)} /> : null}
      {/* 目前位置：在子資料夾裡才顯示，每一段都可以點回去。 */}
      {data.crumbs.length ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ alignItems: "center", gap: 2 }}>
          <Crumb label={LOCKER_NAME} onPress={() => go("")} />
          {data.crumbs.map((x, i) => (
            <View key={x.id} style={{ flexDirection: "row", alignItems: "center", gap: 2 }}>
              <Icon name="chevron-forward" size={16} color={c.textMuted} />
              <Crumb label={x.name} current={i === data.crumbs.length - 1} onPress={() => go(x.id)} />
            </View>
          ))}
        </ScrollView>
      ) : null}
      <SegmentTabs options={tabs.map((t) => ({ key: t.key, label: t.label }))} value={tab} onChange={setTab} />
      </View>
      {/* 這一層的資料夾：放在「全部」標籤裡面（杜杜龍 2026-12-12）。
          排列方式和其他分類（連結、檔案）完全一樣：直向清單列 `CompactRow`，不再用橫向可左右滑的一排（杜杜龍 2026-12-12 永久取消）。 */}
      {tab === "all" && folders.length ? (
        <Card style={LIST_CARD}>
          {folders.map((f) => (
            <CompactRow
              key={f.id}
              leading={<View style={[styles.rowIcon, { backgroundColor: c.accentSoft }]}><Icon name="folder" size={24} color={c.accentText} /></View>}
              title={f.name}
              meta={<MetaLine text={`${f.count} 個${canEdit ? `・${levelInfo(f.level).short}` : ""}`} />}
              label={`資料夾 ${f.name}，${f.count} 個`}
              // 多選中不進資料夾（不小心點到會丟掉勾選）：變淡，點了提醒用「搬移」。
              faded={!!sel}
              onPress={() => (sel ? flashText("正在選取檔案；要放進這個資料夾請按上方「搬移」") : (searching && closeSearch(), go(f.id)))}
              actions={
                canEdit && !sel ? (
                  <RowButtons>
                    <Pressable accessibilityRole="button" accessibilityLabel={`資料夾「${f.name}」的選項`} hitSlop={6} onPress={() => setSheet({ t: "folder", f })} style={styles.rowDots}>
                      <Icon name="ellipsis-horizontal" size={20} color={c.textMuted} />
                    </Pressable>
                  </RowButtons>
                ) : undefined
              }
            />
          ))}
        </Card>
      ) : null}
      {step ? <UploadProgress label={step.label} pct={step.pct} /> : null}
      {empty ? <EmptyState icon="file-tray-outline" title={sKey ? (hits === null ? "搜尋中…" : `找不到「${sKey}」`) : qk ? `找不到「${query.trim()}」` : tab === "all" ? "這裡還沒有東西" : `還沒有${tab === "audio" ? LOCKER_AUDIO_LABEL : LOCKER_KIND_LABEL[tab as LockerKind]}`} body={canEdit && !qk && !sKey ? "把照片、影片、檔案或網址用 LINE 傳給「寰宇行動大學」官方帳號，就會自動出現在這裡；也可以按上方齒輪右邊的＋直接上傳。" : undefined} /> : null}
      {/* 縮圖格（兩指縮放、週月年分組、每格的圖示）都在 locker-grid.tsx。 */}
      {media.length && w ? <LockerGrid items={media} width={w} baseCols={cols} canEdit={canEdit} dateBy={by} onPick={tap} onLongPick={canEdit ? startPick : undefined} picked={sel} cut={cutSet} /> : null}
      {rows.length ? (
        <Card style={LIST_CARD}>
          {rows.map((it) => (
            <CompactRow
              key={it.id}
              titleLines={2}
              leading={
                <View>
                  {it.kind === "link" && (it.thumbUrl || lockerYoutubeId(it)) ? <SafeImage source={{ uri: lockerYoutubeId(it) ? youtubeThumbUrl(lockerYoutubeId(it)!) : resolveUrl(it.thumbUrl!) }} style={styles.rowIcon} resizeMode="cover" /> : <View style={[styles.rowIcon, { backgroundColor: c.accentSoft }]}><Icon name={fileIcon(it)} size={24} color={c.accentText} /></View>}
                  {/* 多選中：圖示右下角的勾選圈（和縮圖格同一種）。 */}
                  {sel ? <View style={[styles.rowMark, sel.has(it.id) && styles.rowMarkOn]} pointerEvents="none">{sel.has(it.id) ? <Icon name="checkmark" size={13} color="#fff" /> : null}</View> : null}
                </View>
              }
              highlight={!!sel?.has(it.id)}
              faded={!!cutSet?.has(it.id)}
              onLongPress={canEdit ? () => startPick(it) : undefined}
              title={it.name}
              meta={<MetaLine date={dateOnly(it.createdAt)} text={[whereOf(it), "snippet" in it && it.snippet ? it.snippet : it.grab === "doing" ? "影片下載中…" : it.grab === "fail" ? "影片沒有下載成功" : it.kind === "link" ? linkHost(it.url) : sizeText(it.bytes), canEdit ? levelInfo(it.level).short : ""].filter(Boolean).join("・")} />}
              label={`${isLockerAudio(it) ? LOCKER_AUDIO_LABEL : LOCKER_KIND_LABEL[it.kind]}：${it.name}`}
              onPress={() => tap(it)}
              actions={
                sel ? undefined : (
                  <RowButtons>
                    <RowAddToList target={{ kind: "locker", ref: it.id }} title={it.name} />
                    <RowShare label={`分享：${it.name}`} onShare={() => share(it)} />
                  </RowButtons>
                )
              }
            />
          ))}
        </Card>
      ) : null}

      {sheet?.t === "add" ? (
        <BottomSheet onClose={() => setSheet(null)}>
          <AppText variant="headline">新增到「{data.folder?.name ?? `${locker.ownerName}的${LOCKER_NAME}`}」</AppText>
          <SheetRow leading={<Icon name="cloud-upload-outline" size={22} color={c.accent} />} title="上傳檔案" subtitle={lockerUploadSupported ? undefined : "這個裝置不能上傳，請用瀏覽器開"} disabled={!lockerUploadSupported} onPress={() => (setSheet(null), void upload())} />
          <SheetRow leading={<Icon name="videocam-outline" size={22} color={c.accent} />} title="YouTube／乾淨世界影片" subtitle="很大的影片先上傳到你自己的 YouTube 或乾淨世界，再把連結貼進來" onPress={() => setSheet({ t: "link", yt: true })} />
          <SheetRow leading={<Icon name="link-outline" size={22} color={c.accent} />} title="新增連結" onPress={() => setSheet({ t: "link" })} />
          <SheetRow leading={<Icon name="folder-open-outline" size={22} color={c.accent} />} title="新增資料夾" onPress={() => setSheet({ t: "newFolder" })} />
          <Button variant="cancel" label="關閉" onPress={() => setSheet(null)} fullWidth />
        </BottomSheet>
      ) : null}
      {sheet?.t === "menu" ? <LockerMenuSheet canEdit={canEdit} locker={locker} path={data.lockerPath} byCode={data.byCode} lines={lines} onUnbind={onUnbind} onClose={() => setSheet(null)} onPick={(w) => (reload(), setSheet(w === "url" ? { t: "lockerUrl" } : { t: "defLevel", kind: w }))} /> : null}
      {sheet?.t === "defLevel" ? <LockerDefaultSheet locker={locker} kind={sheet.kind} onClose={() => setSheet(null)} onSaved={reload} /> : null}
      {sheet?.t === "lockerUrl" ? <UrlNameSheet title="儲存櫃的網址名稱" parentPath={data.rootPath ?? ""} current={data.lockerSlug} fallback={locker.ownerName} onClose={() => setSheet(null)} onSave={async (slug) => (await api("PUT", "/locker/slug", { owner, slug }), reload())} /> : null}
      {sheet?.t === "folderUrl" ? <UrlNameSheet byCode={data.byCode} title={`資料夾「${sheet.f.name}」的網址名稱`} parentPath={sheet.f.path ? sheet.f.path.slice(0, sheet.f.path.lastIndexOf("/")) : ""} current={sheet.f.slug} fallback={sheet.f.name} onClose={() => setSheet(null)} onSave={async (slug) => (await api("PUT", "/locker/slug", { owner, folderId: sheet.f.id, slug }), reload())} /> : null}
      {sheet?.t === "uploadLevel" ? <LevelSheet title={`這 ${sheet.files.length} 個檔案誰看得到？`} onClose={() => setSheet(null)} onPick={(l, rule) => void uploadWith(sheet.files, l, rule)} /> : null}
      {sheet?.t === "linkLevel" ? <LevelSheet title="這個連結誰看得到？" onClose={() => setSheet(null)} onPick={(l, rule) => void api("POST", "/locker/links", { owner, folderId, url: sheet.url, name: sheet.name, level: l, rule }).then(() => (flashText("已新增連結"), reload()), (e: Error) => flashText(e.message))} /> : null}
      {sheet?.t === "newFolder" ? <NameSheet title="新增資料夾" label="資料夾名稱" max={FOLDER_MAX} saveLabel="新增" onClose={() => setSheet(null)} onSave={async (name) => (await api("POST", "/locker/folders", { owner, parentId: folderId, name }), reload())} /> : null}
      {sheet?.t === "newSub" ? <NameSheet title={`在「${sheet.f.name}」裡新增子資料夾`} label="子資料夾名稱" max={FOLDER_MAX} saveLabel="新增" onClose={() => setSheet(null)} onSave={async (name) => (await api("POST", "/locker/folders", { owner, parentId: sheet.f.id, name }), flashText(`已在「${sheet.f.name}」裡新增「${name}」`), reload())} /> : null}
      {sheet?.t === "link" ? <NameSheet title={sheet.yt ? "新增影片連結" : "新增連結"} note={sheet.yt ? YT_STEPS : undefined} label="名稱（可不填）" max={ITEM_MAX} withUrl saveLabel="新增" onClose={() => setSheet(null)} onSave={async (name, url) => afterSheetClose(() => (data?.locker.defaults?.upload && !data.locker.fixedLevel ? void api("POST", "/locker/links", { owner, folderId, url: url ?? "", name, level: data.locker.defaults.upload.level, rule: data.locker.defaults.upload.rule }).then(() => (flashText("已新增連結"), reload()), (e: Error) => flashText(e.message)) : data?.locker.fixedLevel ? void api("POST", "/locker/links", { owner, folderId, url: url ?? "", name, level: data.locker.fixedLevel }).then(() => (flashText("已新增連結"), reload()), (e: Error) => flashText(e.message)) : setSheet({ t: "linkLevel", name, url: url ?? "" })))} /> : null}
      {sheet?.t === "renameFolder" ? <NameSheet title="資料夾重新命名" label="資料夾名稱" initial={sheet.f.name} max={FOLDER_MAX} onClose={() => setSheet(null)} onSave={async (name) => (await api("PUT", `/locker/folders/${sheet.f.id}`, { name }), reload())} /> : null}
      {sheet?.t === "folderLevel" ? <LevelSheet name={sheet.f.name} folder level={sheet.f.level} ruleFrom={`folder=${sheet.f.id}`} onClose={() => setSheet(null)} onPick={(l, rule) => void api("PUT", `/locker/folders/${sheet.f.id}`, { level: l, rule }).then(() => (flashText(`已改成「${LEVEL_TITLE(l)}」`), reload()), (e: Error) => flashText(e.message))} /> : null}
      {sheet?.t === "folder" ? <FolderMenu byCode={data.byCode} f={sheet.f} onClose={() => setSheet(null)} onUrl={data.lockerPath ? () => setSheet({ t: "folderUrl", f: sheet.f }) : undefined} onRename={() => setSheet({ t: "renameFolder", f: sheet.f })} onNewSub={() => setSheet({ t: "newSub", f: sheet.f })} onPublic={() => setSheet({ t: "folderLevel", f: sheet.f })} onDelete={() => (setSheet(null), void delFolder(sheet.f))} /> : null}
      {/* 多選編輯的面板（杜杜龍 2026-12-18）：整批改誰看得到、整批搬移、改名（只選一個時）。 */}
      {sheet?.t === "batchLevel" ? <LevelSheet title={`這 ${n} 個檔案誰看得到？`} onClose={() => setSheet(null)} onPick={(l, rule) => (setSheet(null), void batch("/locker/items/level", { level: l, rule }, `已把 ${n} 個改成「${LEVEL_TITLE(l)}」`))} /> : null}
      {sheet?.t === "batchMove" ? <MoveSheet owner={owner} current={commonFolder(picked) ?? NO_FOLDER} onClose={() => setSheet(null)} onPick={(fid) => (setSheet(null), void batch("/locker/items/move", { folderId: fid }, `已搬移 ${n} 個`))} /> : null}
      {sheet?.t === "pickRename" ? <NameSheet title="重新命名" label="名稱" initial={sheet.it.name} max={ITEM_MAX} onClose={() => setSheet(null)} onSave={async (name) => (await api("PUT", `/locker/items/${sheet.it.id}`, { name }), flashText("已改名"), exitPick(), reload())} /> : null}
      {canEdit ? <YoutubeLengthFill items={data.items} onDone={reload} /> : null}
    </View>
  );
}

/** 主人看得到的「誰看得到」小標記（杜杜龍 2026-12-16）：預設「我的團隊」不標，其他一眼看得出來。 */

function Crumb({ label, current, onPress }: { label: string; current?: boolean; onPress: () => void }) {
  const { c } = useTheme();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={`回到 ${label}`} disabled={current} onPress={onPress} hitSlop={6} style={{ minHeight: 36, justifyContent: "center", paddingHorizontal: 4 }}>
      <AppText variant="callout" numberOfLines={1} style={{ fontWeight: "700", color: current ? c.text : c.accentText, maxWidth: 180 }}>
        {label}
      </AppText>
    </Pressable>
  );
}

const CHAT_FOLDER_WHY = "「聊天檔案」資料夾固定是「私密」，不能修改權限，也不能刪除；裡面的檔案可以單獨改權限、分享或搬出來。";

function FolderMenu({ byCode, f, onClose, onRename, onNewSub, onPublic, onDelete, onUrl }: { byCode?: boolean; f: LockerFolder; onClose: () => void; onRename: () => void; onNewSub: () => void; onPublic: () => void; onDelete: () => void; onUrl?: () => void }) {
  const { c } = useTheme();
  return (
    <BottomSheet onClose={onClose}>
      <AppText variant="headline" numberOfLines={2}>
        資料夾「{f.name}」
      </AppText>
      <SheetRow leading={<Icon name="folder-open-outline" size={22} color={c.accent} />} title="新增子資料夾" subtitle="在這個資料夾裡面再分類（最多 6 層）" onPress={onNewSub} />
      {/* 「聊天檔案」資料夾固定私密：權限與刪除保持顯示、灰色，按了說明原因（杜杜龍 2026-12-18）。 */}
      <View style={f.chat ? { opacity: 0.4 } : undefined}>
        <SheetRow leading={<Icon name={levelIcon(f.level)} size={22} color={c.accent} />} title={`誰看得到：${LEVEL_TITLE(f.level)}`} subtitle={f.chat ? "聊天檔案資料夾固定私密，不能修改" : "裡面每一層一起改"} onPress={f.chat ? () => flashText(CHAT_FOLDER_WHY) : onPublic} />
      </View>
      <SheetRow leading={<Icon name="create-outline" size={22} color={c.accent} />} title="重新命名" onPress={onRename} />
      {/* 網址名稱：算不出網址時（Line儲存櫃相簿放在特殊位置）保持顯示、灰色。 */}
      <SheetRow leading={<Icon name="link-outline" size={22} color={c.accent} />} title="網址名稱" subtitle={f.path ? decodeURI(lockerPathUrl(f.path, byCode)) : "目前沒有可以自訂的網址"} disabled={!onUrl} onPress={onUrl} />
      <View style={f.chat ? { opacity: 0.4 } : undefined}>
        <SheetRow leading={<Icon name="trash-outline" size={22} color={c.danger} />} title="刪除資料夾" subtitle={f.chat ? "聊天檔案資料夾不能刪除" : "裡面的檔案不會被刪，會往上搬一層"} chevron={false} onPress={f.chat ? () => flashText(CHAT_FOLDER_WHY) : onDelete} />
      </View>
      <Button variant="cancel" label="關閉" onPress={onClose} fullWidth />
    </BottomSheet>
  );
}

/** 上方一列的間距：圓鈕之間、兩顆排序鈕之間。 */
/** 「YouTube／乾淨世界影片」面板上的教學（杜杜龍 2026-12-16）。 */
const YT_STEPS = "① 在 YouTube 或乾淨世界上傳影片，瀏覽權限選「不公開」（有連結的人才看得到）。\n② 上傳完按「分享」›「複製連結」，回到這裡貼上，系統會自動判斷是哪一個網站。\n也可以按「分享」› LINE，直接傳給「寰宇行動大學」官方帳號，會自動存進來。";
/** 整批搬移時，勾選的檔案不在同一個資料夾：沒有「目前在這裡」那一列（給一個不可能存在的資料夾編號）。 */
const NO_FOLDER = "\u0000";
const HEAD_GAP = 6;
const SORT_GAP = 6;
/** 寬螢幕排序鈕：每顆可用寬度到這個數字就併成一行，兩顆之間的間距改用 SORT_GAP_WIDE。 */
const SORT_ONE_LINE_W = 190;
const SORT_GAP_WIDE = 36;

const styles = StyleSheet.create({
  head: { flexDirection: "row", alignItems: "center", gap: HEAD_GAP },
  round: { width: 38, height: 38, borderRadius: 19, alignItems: "center", justifyContent: "center" }, // 縮小（杜杜龍 2026-12-12），hitSlop 補足觸控範圍
  // 上方區塊往下滑時釘在頂端（杜杜龍 2026-12-12）；網頁用 sticky，手機原生版沒有 sticky，照常排列。
  // 浮動搜尋框：貼在上方區塊標題列下面，蓋住下面的內容（不佔版面）。
  findPop: { position: "absolute", left: 0, right: 0, top: 64, zIndex: 20, gap: space.sm, padding: space.sm, borderRadius: radius.md, borderWidth: 1, ...(Platform.OS === "web" ? ({ boxShadow: "0 6px 18px rgba(0,0,0,0.18)" } as object) : { elevation: 6 }) },
  sticky: { gap: space.sm, paddingVertical: space.xs, ...(Platform.OS === "web" ? ({ position: "sticky", top: 0, zIndex: 5 } as object) : null) },
  center: { position: "absolute", top: 0, left: 0, right: 0, bottom: 0, alignItems: "center", justifyContent: "center" },
  badge: { color: "#fff", fontWeight: "700" }, // 影片長度（左上角，和「誰看得到」標記同一列）
  sortGroup: { flex: 1, minWidth: 0, flexDirection: "row", justifyContent: "center", alignItems: "center", gap: SORT_GAP }, // 兩顆排序鈕靠緊（杜杜龍 2026-12-16 加了＋鈕後：中間與左右靠更緊密，但一定同一列）
  sortBtn: { flexShrink: 1, minWidth: 0, alignItems: "center", justifyContent: "center" },
  sortBtnRow: { flexDirection: "row", gap: 6 },
  sortSub: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 1 },
  tileTop: { position: "absolute", left: 5, top: 4, right: 6, flexDirection: "row", alignItems: "center", gap: 5 },
  rowIcon: { width: 44, height: 44, borderRadius: radius.sm, alignItems: "center", justifyContent: "center" },
  rowDots: { width: 30, height: 28, alignItems: "center", justifyContent: "center" },
  // 多選中清單列圖示右下角的勾選圈（顏色和縮圖格、相簿複選一樣）。
  rowMark: { position: "absolute", right: -4, bottom: -4, width: 20, height: 20, borderRadius: 10, borderWidth: 2, borderColor: "#fff", backgroundColor: "rgba(0,0,0,0.3)", alignItems: "center", justifyContent: "center" },
  rowMarkOn: { backgroundColor: "#2e7d32", borderColor: "#2e7d32" },
});

