import { router, useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Platform, Pressable, TextInput, View } from "react-native";
import * as Clipboard from "expo-clipboard";
import { api, lockerShareMedia, FILE_SRC_TABS, FILE_TABS, FILE_TYPE_LABEL, FM_NAME, FM_NO_AUDIO_MSG, isAudioFile, FM_NO_BRAND, FM_NO_BRAND_NAME, tagPath, lockerYoutubeId, resolveUrl, youtubeThumbUrl, type FileBrand, type FileFolderView, type FileHome, type FileItem, type FileList, type FileSort, type FileSrc, type FileType, type LockerItem } from "@/api/client";
import { AddMaterialFab } from "@/features/course-edit/add-material-fab";
import { CompactRow } from "@/features/courses/compact-row";
import { LockerGrid } from "@/features/locker/locker-grid";
import { selectActs } from "@/features/locker/locker-select-bar";
import { useSelectMode } from "@/lib/select-mode";
import { SelectToolbar } from "@/ui/select-toolbar";
import { shareLines, SHARE_MAX } from "@/features/locker/locker-select";
import { lockerUploadSupported, pickLockerFiles } from "@/features/locker/locker-upload";
import { dateOnly, durationText, itemHref } from "@/features/locker/locker-util";
import { ITEM_MAX, NameSheet } from "@/features/locker/locker-sheets";
import { PageHeader } from "@/features/page-header";
import { shareLink } from "@/lib/share";
import { useApi, useSession } from "@/state/session";
import { LoginPrompt } from "@/ui/login-prompt";
import { useTheme } from "@/theme/theme";
import { radius, space } from "@/theme/tokens";
import { SourceBar } from "@/ui/source-bar";
import { levelIcon } from "@/features/locker/locker-sheets";
import { AppText, Button, Card, EmptyState, ErrorView, Icon, LoadingLadybug, LoadingView, Screen, SegmentTabs } from "@/ui";
import { flashText } from "@/ui/flash-notice";
import { SafeImage as Image } from "@/ui/safe-image";
import { AudSheet, BrandSheet, FileUploadSheet, audIcon, audTitle } from "./file-sheets";
import { FolderCrumbs, FolderHead, FolderMenu, FolderPickSheet, FolderRows, folderHref } from "./file-folders";
import { fileBadge, fileLevelIcon, fileTileIcon, brandHref, filesHref, sizeOf } from "./file-util";

/**
 * 檔案總管（杜杜龍 2026-12-19 第一階段；規則見 docs/rules/file-manager.md）。
 * - 首頁（/files）：搜尋、品牌磚（每個品牌有幾個檔案）、最近上傳；管理員多「未分類」與統計。
 * - 品牌頁（/files?brand=品牌；all＝全部檔案）：搜尋、分類（全部／影片／音檔／簡報／文件／圖片）、排序、**圖像／列表**切換；往下捲自動載入下一批。
 * - 圖像模式＝和 LINE 雲頻道同一個縮放模組（LockerGrid）：兩指縮放六級，每次進來回到預設大小。
 * - 點一個檔案＝打開檔案頁（/f/編號，和雲頻道同一頁）；管理員長按＝多選（品牌、誰看得到、分享、刪除到回收桶）。
 * - 右下角＋（只有管理員）：上傳檔案、新增連結。
 */
type View_ = "grid" | "list";
const TYPE_TABS: { key: "all" | FileType; label: string }[] = [{ key: "all", label: "全部" }, ...FILE_TABS.map((t) => ({ key: t, label: FILE_TYPE_LABEL[t] }))];
const WEB = Platform.OS === "web";

/** 一頁一頁讀清單；key 變了就從頭讀。快到底時會先把下一批讀好（操作要絲滑）。 */
function useFileList(key: string | null) {
  const [state, setState] = useState<{ key: string | null; items: FileItem[]; next: string | null; brand: FileBrand | null; folder: FileFolderView | null; manage: boolean; loading: boolean; error: string | null }>({ key: null, items: [], next: null, brand: null, folder: null, manage: false, loading: false, error: null });
  const seq = useRef(0);
  const busy = useRef(false);
  const load = useCallback(
    (cursor: string | null) => {
      if (!key) return;
      const id = ++seq.current;
      busy.current = true;
      setState((s) => (cursor ? { ...s, loading: true } : { ...s, key, loading: true, error: null, ...(s.key === key ? {} : { items: [], next: null, folder: null }) }));
      api<FileList>("GET", `/files/list?${key}${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`).then(
        (r) => {
          if (id !== seq.current) return;
          busy.current = false;
          setState((s) => ({ key, items: cursor ? [...s.items, ...r.items.filter((x) => !s.items.some((y) => y.id === x.id))] : r.items, next: r.next, brand: cursor ? s.brand : (r.brand ?? null), folder: cursor ? s.folder : (r.folder ?? null), manage: r.can.manage, loading: false, error: null }));
        },
        (e: Error) => {
          if (id !== seq.current) return;
          busy.current = false;
          setState((s) => ({ ...s, loading: false, error: e.message }));
        },
      );
    },
    [key],
  );
  useEffect(() => {
    if (key) load(null);
  }, [key, load]);
  const more = useCallback(() => {
    if (!busy.current && state.next && state.key === key) load(state.next);
  }, [state.next, state.key, key, load]);
  return { ...state, fresh: state.key === key, reload: () => load(null), more };
}

/** 捲到底附近（還差 1200px）就叫 onNear：下一批在看到之前就先讀好。 */
function NearEnd({ onNear, active }: { onNear: () => void; active: boolean }) {
  const ref = useRef<View>(null);
  const fn = useRef(onNear);
  fn.current = onNear;
  useEffect(() => {
    if (!WEB || !active || typeof IntersectionObserver === "undefined") return;
    const el = ref.current as unknown as Element | null;
    if (!el) return;
    const io = new IntersectionObserver((es) => es.some((e) => e.isIntersecting) && fn.current(), { rootMargin: "1200px 0px" });
    io.observe(el);
    return () => io.disconnect();
  }, [active]);
  return <View ref={ref as never} style={{ height: 1 }} />;
}

export function FilesScreen({ brand: brandProp }: { /** /tag/… 網址已經找出的品牌／分類編號（杜杜龍 2026-12-21）。 */ brand?: string } = {}) {
  const { c } = useTheme();
  const { member } = useSession();
  const p = useLocalSearchParams<{ brand?: string; folder?: string }>();
  const brandKey = brandProp ?? (typeof p.brand === "string" && p.brand ? p.brand : null); // null＝首頁；"all"＝全部檔案；"none"＝未分類
  const folderKey = typeof p.folder === "string" && p.folder ? p.folder : null; // 資料夾頁（第三批）
  const home = useApi<FileHome>("/files/home");
  const [q, setQ] = useState("");
  const [qNow, setQNow] = useState(""); // 停下來 300 毫秒才送出搜尋
  useEffect(() => {
    const t = setTimeout(() => setQNow(q.trim()), 300);
    return () => clearTimeout(t);
  }, [q]);
  const [type, setType] = useState<"all" | FileType>("all");
  const sort: FileSort = "new";
  // 上方三顆鈕（杜杜龍 2026-12-21，取代原本的排序鈕與數量）：全部／課程檔案／個人頻道。
  const [src, setSrc] = useState<"all" | FileSrc>("all");
  const [view, setView] = useState<View_>("grid");
  const [w, setW] = useState(0);
  // 縮圖下方的綠色來源條（共用 SourceBar，和中心卡 EDM 綁定課程同一個）；個人頻道的檔案左上角照頻道自己的權限圖示。
  const footerOf = (it: LockerItem) => {
    const f = it as FileItem;
    return f.src ? <SourceBar kind={f.src} text={f.srcName} /> : null;
  };
  const levelOf = (it: LockerItem) => ((it as FileItem).src === "channel" ? levelIcon(it.level) : (it as FileItem).uses > 0 && !(it as FileItem).expired ? ("university" as const) : fileLevelIcon(it));
  const cols = w >= 1000 ? 8 : w >= 760 ? 6 : w >= 520 ? 4 : 3;
  // 清單：品牌頁，或首頁有搜尋字（搜尋全部品牌）。
  const listing = !!brandKey || !!folderKey || !!qNow;
  const listKey = listing ? [folderKey && !qNow ? `folder=${encodeURIComponent(folderKey)}` : "", brandKey && brandKey !== "all" ? `brand=${encodeURIComponent(brandKey)}` : "", type === "all" ? "" : `type=${type}`, qNow ? `q=${encodeURIComponent(qNow)}` : "", src === "all" ? "" : `src=${src}`, `sort=${sort}`].filter(Boolean).join("&") : null;
  const list = useFileList(listKey);
  const manage = !!home.data?.can.manage;
  const brands = home.data?.brands ?? [];
  const brandName = brandKey === "all" ? "全部檔案" : brandKey === FM_NO_BRAND ? FM_NO_BRAND_NAME : (list.brand?.name ?? brands.find((b) => b.id === brandKey)?.name ?? "");
  const curBrand = brandKey && brandKey !== "all" && brandKey !== FM_NO_BRAND ? (list.brand ?? brands.find((b) => b.id === brandKey) ?? null) : null;

  // 多選（只有管理員）
  // 選取狀態與工具列＝全站共用模組（useSelectMode＋SelectToolbar，杜杜龍 2026-12-20；和 LINE 雲頻道、中心 EDM 同一套）。
  const picker = useSelectMode();
  const sel = picker.sel;
  const exitPick = picker.exit;
  const [busy, setBusy] = useState(false);
  const [sheet, setSheet] = useState<null | "aud" | "brand" | "link" | "sort" | "newFolder" | "folderMenu" | "moveTo" | "rename">(null);
  const fview = folderKey && !qNow ? list.folder : null;
  const [files, setFiles] = useState<File[] | null>(null);
  useEffect(() => exitPick(), [listKey, exitPick]);
  const items = listing ? list.items : (home.data?.recent ?? []);
  const ids = useMemo(() => items.map((x) => x.id), [items]);
  const picked = sel ? items.filter((x) => sel.has(x.id)) : [];
  const refresh = () => (home.reload(), listing ? list.reload() : undefined);
  const doBatch = async (body: object, done: string) => {
    setBusy(true);
    try {
      await api("POST", "/files/batch", { ids: picked.map((x) => x.id), ...body });
      flashText(done);
      exitPick();
      refresh();
    } catch (e) {
      flashText((e as Error).message);
    }
    setBusy(false);
  };
  // 多選按鈕和 LINE 雲頻道同一套（locker-select-bar 的 selectActs，杜杜龍 2026-12-19）；檔案下載多一顆「品牌」。
  const acts = selectActs({
    count: picked.length,
    shareMax: SHARE_MAX,
    extra: { key: "brand", label: "品牌", icon: "pricetags-outline", onPress: () => setSheet("brand") },
    at: 0,
    onLevel: () => setSheet("aud"),
    onMove: () => setSheet("moveTo"),
    onShare: () => {
      const origin = WEB ? window.location.origin : "https://learn.hglobal1985.com";
      const text = shareLines(picked.map((x) => ({ name: x.name, url: `${origin}${itemHref(x.id)}` })));
      if (picked.length === 1) void shareLink(picked[0]!.name, `${origin}${itemHref(picked[0]!.id)}`, undefined, false, lockerShareMedia(picked[0]!));
      else void Clipboard.setStringAsync(text).then(() => flashText(`已複製 ${picked.length} 個檔案的名稱與連結`), () => flashText("無法複製"));
    },
    onRename: () => setSheet("rename"),
    // 丟進回收桶可以還原，所以不再多問一次（App 最高原則：減少打擾）；救不回來的「永久刪除」在回收桶裡才要打 ok。
    onDelete: async () => {
      setBusy(true);
      await api("POST", "/files/trash", { ids: picked.map((x) => x.id) }).then(() => (flashText(`已把 ${picked.length} 個檔案丟進回收桶（30 天內可以還原）`), exitPick(), refresh()), (e: Error) => flashText(e.message));
      setBusy(false);
    },
  });
  const tap = (it: LockerItem) => (sel ? picker.toggle(it.id) : router.push(itemHref(it.id) as never));
  const longTap = manage ? (it: LockerItem) => picker.start(it.id) : undefined;
  const pick = async () => {
    if (!lockerUploadSupported) return flashText("請用網頁版上傳檔案");
    const all = await pickLockerFiles();
    // 音檔不收（杜杜龍 2026-12-19）：挑到的音檔直接略過並說明，其他照常上傳。
    const fs = all.filter((f) => !isAudioFile(f.name, f.type));
    if (fs.length < all.length) flashText(fs.length ? `已略過 ${all.length - fs.length} 個音檔：${FM_NO_AUDIO_MSG}` : FM_NO_AUDIO_MSG);
    if (fs.length) setFiles(fs);
  };
  const toggleSub = async (b: FileBrand) => {
    if (!member) return router.push({ pathname: "/me", params: { next: brandHref(b) } });
    await api<{ subscribed: boolean }>("POST", `/files/brands/${encodeURIComponent(b.id)}/subscribe`).then((r) => (flashText(r.subscribed ? `已訂閱「${b.name}」，有新素材會通知你` : `已取消訂閱「${b.name}」`), refresh()), (e: Error) => flashText(e.message));
  };

  const header = folderKey ? <PageHeader title={list.folder?.self.name || FM_NAME} path={folderHref(folderKey)} backTo={folderHref(list.folder?.self.parentId)} /> : <PageHeader title={brandKey ? `${curBrand?.emoji ? `${curBrand.emoji} ` : ""}${brandName || FM_NAME}` : FM_NAME} path={(curBrand && tagPath(curBrand)) || filesHref(brandKey)} permPath={(curBrand && tagPath(curBrand, true)) || undefined} shareParts={curBrand ? [`${curBrand.name}${curBrand.emoji ? ` ${curBrand.emoji}` : ""} ${FM_NAME}`] : undefined} backTo={brandKey ? "/files" : "/courses"} />;
  if (!home.data) return <Screen>{header}{home.error ? <ErrorView message={home.error} onRetry={home.reload} /> : <LoadingView />}</Screen>;

  const search = (
    <View style={{ flexDirection: "row", alignItems: "center", gap: space.sm, minHeight: 46, borderRadius: radius.pill, borderWidth: 2, borderColor: c.accent, backgroundColor: c.surface, paddingHorizontal: 14 }}>
      <Icon name="search-outline" size={20} color={c.accent} />
      <TextInput accessibilityLabel="搜尋檔案" value={q} onChangeText={setQ} placeholder={brandKey && brandKey !== "all" ? `在「${brandName}」裡找檔名、內文、逐字稿` : "搜尋檔名、內文、逐字稿"} placeholderTextColor={c.textMuted} returnKeyType="search" style={[{ flex: 1, minWidth: 0, fontSize: 16, color: c.text, paddingVertical: 8 }, WEB ? ({ outlineStyle: "none" } as object) : null]} />
      {q ? (
        <Pressable accessibilityRole="button" accessibilityLabel="清除搜尋" hitSlop={10} onPress={() => setQ("")}>
          <Icon name="close-circle" size={20} color={c.textMuted} />
        </Pressable>
      ) : null}
    </View>
  );
  const tools = (
    <View style={{ gap: space.sm }}>
      <SegmentTabs options={TYPE_TABS} value={type} onChange={setType} />
      <View style={{ flexDirection: "row", alignItems: "center", gap: space.sm }}>
        <View style={{ flex: 1, minWidth: 0 }}>
          {/* 來源三顆鈕用「底線分頁」（杜杜龍 2026-12-21 選 B 款）：和上面方塊分段長得不一樣，不會混淆。 */}
          <View accessibilityRole="tablist" style={{ flexDirection: "row", gap: space.md }}>
            {FILE_SRC_TABS.map((t) => (
              <Pressable key={t.value} accessibilityRole="tab" accessibilityState={{ selected: src === t.value }} onPress={() => setSrc(t.value)} hitSlop={8} style={{ paddingVertical: 8, borderBottomWidth: 3, borderBottomColor: src === t.value ? c.accent : "transparent" }}>
                <AppText variant="callout" numberOfLines={1} style={{ fontWeight: "800", color: src === t.value ? c.accentText : c.textMuted }}>{t.label}</AppText>
              </Pressable>
            ))}
          </View>
        </View>
        {/* 圖像／列表切換（杜杜龍 2026-12-19）：兩顆並排，選中的是深綠底。 */}
        <View accessibilityRole="radiogroup" style={{ flexDirection: "row", borderRadius: radius.pill, backgroundColor: c.accentSoft, padding: 3 }}>
          {(["grid", "list"] as const).map((v) => (
            <Pressable key={v} accessibilityRole="radio" accessibilityState={{ checked: view === v }} accessibilityLabel={v === "grid" ? "圖像模式" : "列表模式"} onPress={() => setView(v)} style={{ width: 46, height: 34, borderRadius: 17, alignItems: "center", justifyContent: "center", backgroundColor: view === v ? c.accent : "transparent" }}>
              <Icon name={v === "grid" ? "grid-outline" : "list-outline"} size={18} color={view === v ? c.textOnAccent : c.accentText} />
            </Pressable>
          ))}
        </View>
      </View>
    </View>
  );
  const body = (rows: FileItem[]) =>
    view === "grid" ? (
      w ? <LockerGrid items={rows} width={w} baseCols={cols} canEdit={manage} dateBy="up" onPick={tap} onLongPick={longTap} picked={sel} badgeOf={fileBadge} levelIconOf={levelOf} iconOf={fileTileIcon} showName footerOf={footerOf} /> : null
    ) : (
      <Card style={{ paddingVertical: 4, gap: 0 }}>
        {rows.map((it) => {
          const yt = lockerYoutubeId(it);
          const src = yt ? youtubeThumbUrl(yt) : it.thumbUrl ? resolveUrl(it.thumbUrl) : null;
          const on = !!sel?.has(it.id);
          const names = it.brandIds.map((b) => brands.find((x) => x.id === b)?.name).filter(Boolean).join("、");
          return (
            <CompactRow
              key={it.id}
              titleLines={2}
              title={it.name}
              highlight={on}
              onPress={() => tap(it)}
              onLongPress={longTap ? () => longTap(it) : undefined}
              leading={
                <View style={{ width: 56, height: 56, borderRadius: radius.sm, overflow: "hidden", backgroundColor: c.surfaceMuted, alignItems: "center", justifyContent: "center" }}>
                  {src ? <Image source={{ uri: src }} style={{ width: "100%", height: "100%" }} resizeMode="cover" /> : <Icon name={fileTileIcon(it)} size={26} color={c.textMuted} />}
                  {sel ? <View style={{ position: "absolute", right: 3, bottom: 3, width: 20, height: 20, borderRadius: 10, borderWidth: 2, borderColor: "#fff", backgroundColor: on ? "#2e7d32" : "rgba(0,0,0,0.3)", alignItems: "center", justifyContent: "center" }}>{on ? <Icon name="checkmark" size={13} color="#fff" /> : null}</View> : null}
                </View>
              }
              meta={
                <AppText variant="caption" tone="muted" numberOfLines={1}>
                  {[it.inText ? "內容符合" : "", it.srcName, fileBadge(it) ?? FILE_TYPE_LABEL[it.ftype], it.durationSec ? durationText(it.durationSec) : it.pages ? `${it.pages} 頁` : "", sizeOf(it.bytes), dateOnly(it.createdAt), names].filter(Boolean).join(" · ")}
                </AppText>
              }
              actions={manage ? <Icon name={levelOf(it) as never} size={18} color={c.textMuted} /> : undefined}
            />
          );
        })}
      </Card>
    );

  return (
    <View style={{ flex: 1 }}>
      <Screen gap={space.md}>
        {header}
        <View style={{ gap: space.md }} onLayout={(e) => setW(Math.floor(e.nativeEvent.layout.width))}>
          {sel ? <SelectToolbar count={picked.length} allOn={picker.allOn(ids)} canAll={ids.length > 0} busy={busy} acts={acts} onAll={() => picker.all(ids)} onCancel={exitPick} /> : search}
          {listing ? (
            <>
              {/* 品牌頁的標題列：品牌名稱＋幾個檔案＋訂閱鈕（訂閱＝這個品牌有新素材時通知我，同一天併成一則）。 */}
              {curBrand ? (
                <View style={{ flexDirection: "row", alignItems: "center", gap: space.md }}>
                  <BrandLogo b={curBrand} size={44} />
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <AppText variant="headline" numberOfLines={1}>{curBrand.name}</AppText>
                    <AppText variant="caption" tone="muted">{curBrand.count} 個檔案</AppText>
                  </View>
                  <Pressable accessibilityRole="button" accessibilityLabel={curBrand.subscribed ? `已訂閱${curBrand.name}，點一下取消` : `訂閱${curBrand.name}`} onPress={() => void toggleSub(curBrand)} style={{ minHeight: 40, flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: 14, borderRadius: radius.pill, borderWidth: 2, borderColor: c.accent, backgroundColor: curBrand.subscribed ? c.surface : c.accent }}>
                    <Icon name={curBrand.subscribed ? "notifications" : "notifications-outline"} size={18} color={curBrand.subscribed ? c.accent : c.textOnAccent} />
                    <AppText style={{ fontWeight: "800", color: curBrand.subscribed ? c.accent : c.textOnAccent }}>{curBrand.subscribed ? "已訂閱" : "訂閱"}</AppText>
                  </Pressable>
                </View>
              ) : null}
              {/* 資料夾頁（第三批）：路徑、資料夾名稱與設定、子資料夾。 */}
              {fview ? (
                <>
                  <FolderCrumbs view={fview} />
                  <FolderHead view={fview} manage={manage} onMenu={() => setSheet("folderMenu")} />
                  <FolderRows folders={fview.children} manage={manage} />
                </>
              ) : null}
              {tools}
              {list.error && !list.items.length ? <ErrorView message={list.error} onRetry={list.reload} /> : null}
              {!list.fresh || (list.loading && !list.items.length) ? <LoadingLadybug /> : null}
              {list.fresh && !list.loading && !list.items.length && !list.error ? <EmptyState icon="folder-open-outline" title={qNow ? `找不到「${qNow}」` : type === "all" ? (fview?.children.length ? "這一層沒有檔案，請點上面的資料夾" : "這裡還沒有檔案") : `還沒有${FILE_TYPE_LABEL[type]}`} body={manage && !qNow ? "按右下角的＋上傳檔案。" : undefined} /> : null}
              {list.fresh && list.items.length ? body(list.items) : null}
              <NearEnd onNear={list.more} active={!!list.next} />
              {list.next ? list.loading ? <LoadingLadybug /> : WEB ? null : <Button variant="secondary" label="載入更多" onPress={list.more} fullWidth /> : null}
            </>
          ) : (
            <>
              {/* 品牌磚：一列 2 個（平板電腦依寬度增加），每個顯示 logo、名稱、看得到幾個檔案。 */}
              {(() => {
                // 品牌與分類兩大類（杜杜龍 2026-12-20）：沒有任何檔案的標籤不顯示（管理員也一樣；要貼標籤到檔案頁或上傳時貼）。
                const n = w >= 1000 ? 5 : w >= 760 ? 4 : w >= 520 ? 3 : 2;
                const tw = w ? Math.floor((w - space.sm * (n - 1)) / n) : 0;
                if (!tw) return null;
                const tile = (key: string, name: string, count: number, logo: React.ReactNode, href = filesHref(key)) => (
                  <Pressable key={key} accessibilityRole="button" accessibilityLabel={`${name}，${count} 個檔案`} onPress={() => router.push(href as never)} style={({ pressed }) => ({ width: tw, minHeight: 64, flexDirection: "row", alignItems: "center", gap: space.sm, padding: 10, borderRadius: radius.md, backgroundColor: c.surface, borderWidth: 1, borderColor: c.border, opacity: pressed ? 0.7 : 1 })}>
                    {logo}
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <AppText numberOfLines={2} style={{ fontWeight: "700", lineHeight: 19 }}>{name}</AppText>
                      <AppText variant="caption" tone="muted">{count} 個</AppText>
                    </View>
                  </Pressable>
                );
                const round = (icon: "albums-outline" | "help-circle-outline") => <View style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: c.accentSoft, alignItems: "center", justifyContent: "center" }}><Icon name={icon} size={24} color={c.accentText} /></View>;
                const grid = (items: React.ReactNode[]) => <View style={{ flexDirection: "row", flexWrap: "wrap", gap: space.sm }}>{items}</View>;
                const used = brands.filter((b) => b.count > 0);
                const cats = used.filter((b) => b.kind === "cat");
                return (
                  <>
                    {grid([tile("all", "全部檔案", home.data.total, round("albums-outline")), ...used.filter((b) => b.kind !== "cat").map((b) => tile(b.id, b.name, b.count, <BrandLogo b={b} size={44} />, brandHref(b))), ...(manage && home.data.unfiled ? [tile(FM_NO_BRAND, FM_NO_BRAND_NAME, home.data.unfiled, round("help-circle-outline"))] : [])])}
                    {cats.length ? <AppText variant="headline">分類</AppText> : null}
                    {cats.length ? grid(cats.map((b) => tile(b.id, b.name, b.count, <BrandLogo b={b} size={44} />, brandHref(b)))) : null}
                  </>
                );
              })()}
              {home.data.folders?.length ? (
                <>
                  <AppText variant="headline">資料夾</AppText>
                  <FolderRows folders={home.data.folders} manage={manage} />
                </>
              ) : null}
              {home.data.recent.length ? (
                <>
                  <AppText variant="headline">最近上傳</AppText>
                  {w ? <LockerGrid items={home.data.recent} width={w} baseCols={cols} canEdit={manage} dateBy="up" onPick={tap} onLongPick={longTap} picked={sel} badgeOf={fileBadge} levelIconOf={levelOf} iconOf={fileTileIcon} showName footerOf={footerOf} /> : null}
                </>
              ) : (
                !member ? (
                // 沒登入（杜杜龍 2026-12-21）：檔案只給登入的會員看，說清楚並附登入按鈕。
                <>
                  <EmptyState icon="lock-closed-outline" title="登入後才看得到檔案" body="檔案只提供給會員下載，請先登入（第一次登入就會自動完成註冊）。" />
                  <LoginPrompt />
                </>
              ) : <EmptyState icon="folder-open-outline" title={`${FM_NAME}還沒有檔案`} body={manage ? "按右下角的＋上傳第一個檔案；課程裡已經上傳過的檔案，可以到「設定 › 檔案下載管理」按「舊檔盤點」一次收進來。" : "管理員上傳素材後會出現在這裡。"} />
              )}
              {manage && home.data.stats ? (
                <Card>
                  <AppText variant="headline">管理</AppText>
                  <AppText tone="muted">共 {home.data.stats.files} 個檔案，實際佔用 {sizeOf(home.data.stats.bytes) || "0"}{home.data.stats.saved ? `；不重複儲存省下 ${sizeOf(home.data.stats.saved)}` : ""}；回收桶 {home.data.stats.trash} 個。</AppText>
                  <Button variant="secondary" label="回收桶、舊檔盤點" icon="settings-outline" onPress={() => router.push("/admin/files" as never)} fullWidth />
                </Card>
              ) : null}
            </>
          )}
        </View>
      </Screen>
      {manage && !sel ? <AddMaterialFab kinds={brandKey ? ["upload", "link"] : ["upload", "link", "folder"]} onPick={(k) => (k === "upload" ? void pick() : k === "folder" ? setSheet("newFolder") : setSheet("link"))} /> : null}
      {files ? <FileUploadSheet files={files} brands={brands} defaultBrands={curBrand ? [curBrand.id] : []} folder={fview ? { id: fview.self.id, aud: fview.self.aud, rule: fview.self.rule } : undefined} onClose={() => setFiles(null)} onDone={refresh} /> : null}
      {sheet === "link" ? <NameSheet title="新增連結" label="名稱（可不填）" max={200} withUrl note="YouTube 影片、網頁都可以；同一個網址只會存一次。" saveLabel="新增" onClose={() => setSheet(null)} onSave={async (name, url) => (await api("POST", "/files/links", { url, name, brands: curBrand ? [curBrand.id] : [], ...(fview ? { folder: fview.self.id } : {}) }), flashText("已新增連結"), refresh())} /> : null}
      {sheet === "newFolder" ? <NameSheet title={fview ? `在「${fview.self.name}」裡新增資料夾` : "新增資料夾"} label="資料夾名稱" max={40} note={fview ? "誰看得到，預設跟這個資料夾一樣。" : "預設全部會員看得到；建立後可以在資料夾的「設定」裡改。"} saveLabel="新增" onClose={() => setSheet(null)} onSave={async (name) => (await api("POST", "/files/folders", { name, parent: fview?.self.id ?? "" }), flashText("已新增資料夾"), refresh())} /> : null}
      {sheet === "folderMenu" && fview ? <FolderMenu view={fview} onClose={() => setSheet(null)} onChanged={refresh} /> : null}
      {sheet === "rename" && picked[0] ? <NameSheet title="重新命名" label="名稱" initial={picked[0].name} max={ITEM_MAX} onClose={() => setSheet(null)} onSave={async (name) => (await api("PUT", `/locker/items/${picked[0]!.id}`, { name }), flashText("已改名"), exitPick(), refresh())} /> : null}
      {sheet === "moveTo" ? <FolderPickSheet title={`${picked.length} 個檔案搬到哪個資料夾？`} rootLabel="不放在資料夾裡" onClose={() => setSheet(null)} onPick={(id, path) => void doBatch({ folder: id }, id ? `已搬到「${path}」` : "已移出資料夾")} /> : null}
      {sheet === "aud" ? <AudSheet title={`${picked.length} 個檔案誰看得到？`} onClose={() => setSheet(null)} onPick={(a, rule) => (setSheet(null), void doBatch({ aud: a, rule }, `已把 ${picked.length} 個檔案改成「${audTitle(a)}」`))} /> : null}
      {sheet === "brand" ? <BrandSheet title={`${picked.length} 個檔案加上標籤`} brands={brands} initial={[]} hint="選的品牌、分類會加到選取的檔案上（原本的標籤不變）。" onClose={() => setSheet(null)} onSave={async (b) => doBatch({ addBrands: b }, "已加上標籤")} /> : null}
    </View>
  );
}

/** 品牌 logo（圓形，底色用品牌設定的顏色）；沒有 logo 顯示代表圖示 emoji（杜杜龍 2026-12-21），也沒有就顯示名稱的第一個字。 */
function BrandLogo({ b, size }: { b: FileBrand; size: number }) {
  const { c, scheme } = useTheme();
  const bg = (scheme === "dark" ? b.bgColorDark : b.bgColor) ?? c.accentSoft;
  return (
    <View style={{ width: size, height: size, borderRadius: size / 2, overflow: "hidden", backgroundColor: bg, alignItems: "center", justifyContent: "center" }}>
      {b.logoUrl ? <Image source={{ uri: resolveUrl(b.logoUrl) }} style={{ width: size * 0.78, height: size * 0.78 }} resizeMode="contain" /> : b.emoji ? <AppText style={{ fontSize: Math.round(size * 0.5), lineHeight: Math.round(size * 0.62) }}>{b.emoji}</AppText> : <AppText style={{ fontWeight: "800", color: c.accentText }}>{b.name.slice(0, 1)}</AppText>}
    </View>
  );
}
