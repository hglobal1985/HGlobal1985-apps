import { trackFeature } from "@/lib/feature-track";
import { showUrlAlias } from "@/lib/url-alias";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useEffect, useMemo, useState } from "react";
import { router } from "expo-router";
import { Platform, Pressable, StyleSheet, Switch, View } from "react-native";
import { api, HQ_UNIT, UNCATEGORIZED, type CourseSummary, type SeriesArt } from "@/api/client";
import { CoverSheet, HostField, SeriesApplySheet } from "@/features/admin-parts";
import { BroadcastZone } from "@/features/broadcast/broadcast-zone";
import { BroadcastComposer } from "@/features/broadcast/broadcast-composer";
import { AddMaterialFab } from "@/features/course-edit/add-material-fab";
import { PageHeader } from "@/features/page-header";
import { NewCourseSheet } from "@/features/admin-parts";
import { canCreateCourse, isSuperAdmin } from "@/lib/roles";
import { useApi, useSession } from "@/state/session";
import { portraitColumns, tileColumns } from "@/theme/layout";
import { useTheme } from "@/theme/theme";
import { minTouch, radius, space } from "@/theme/tokens";
import { Dropdown } from "@/ui/dropdown";
import { SHEET_TITLE_MODES, sheetTitleMode, type SheetTitleMode } from "./naming-modes";
import { AppText, Button, Card, EmptyState, ErrorView, Field, LoadingView, LoginPrompt, NoticeBox, Screen, SegmentTabs, SpecialRulesBanner } from "@/ui";
import { CollapseToggle } from "@/ui/collapse-toggle";
import { seriesSpecialRules } from "@/features/special-rules";
import { flashText } from "@/ui/flash-notice";
import { TopBarButton } from "@/ui/top-bar";
import { CenterHero } from "./center-hero";
import { UploadSheet } from "@/features/uploads/add-fab";
import { useCoverMedia } from "./cover-media";
import { CenterListCard, CenterMaterialsCard, useHasAmway, useHasFiles } from "./center-list";
import { stripText } from "./series-sheet";
import { VIEW_TAB_LABEL } from "./download-tab";
import { SeriesCardTile } from "./series-card-tile";
import { useSeriesSettings } from "./series-settings";

import { confirmSheet } from "@/features/confirm";
import { seriesOrdered } from "./sort";
import { useCoverStats } from "./cover-stats";

type View_ = "list" | "thumb" | "files" | "amway";
const GAP = space.md;

/**
 * 系列單頁（杜杜龍 2026-11-19 改版）：照片區（封面圖＋訂閱鈕＋點閱次數）→ 切換「清單／縮圖」→
 * 系列裡的「課程卡」與「清單卡」（兩種都有就分兩區）；內容是自動收集的，這裡不能手動新增教材或區塊，點卡片直接進該卡的詳細頁。
 * 超級管理員右上角「編輯」＝編輯模式（杜杜龍 2026-12-13 展示頁和編輯頁同一套版面，取代 2026-12-11「編輯只顯示設定」）：
 * 卡片和分頁照常顯示、位置不變，每張卡多「往前、往後（手動排序時才能按）、隱藏」鈕；上方多一個預設收起的「設定」。
 */
export function SeriesPage({ series, path }: { series: string; path: string }) {
  const { c } = useTheme();
  const { member } = useSession();
  const admin = isSuperAdmin(member);
  const settings = useSeriesSettings();
  const { data, error, loading, reload } = useApi<CourseSummary[]>("/courses");
  const artList = useApi<SeriesArt[]>("/series-art");
  const adminList = useApi<CourseSummary[]>(member?.courseRights ? "/admin/courses" : null);
  const [view, setView] = useState<View_>("thumb"); // 每次進入系列頁一律從「縮圖」開始，不記住上次選擇（杜杜龍 2026-11-21）
  const [editing, setEditing] = useState(false);
  // 右下角＋預設隱藏、按「編輯」才出現（杜杜龍 2026-12-10）：看得到＋的人（超級管理員、有新增教材卡權限）都有「編輯」鈕；
  // 但排序、隱藏卡片、編輯系列卡這些只有超級管理員能用（adminEdit），其他人進編輯模式只多出＋。
  const canAdd = admin || canCreateCourse(member);
  const adminEdit = admin && editing;
  const [coverOpen, setCoverOpen] = useState(false);
  const [uploadOpen, setUploadOpen] = useState(false);
  const cm = useCoverMedia("series", series);
  const [applyOpen, setApplyOpen] = useState(false);
  const [composeOpen, setComposeOpen] = useState(false);
  const [newOpen, setNewOpen] = useState(false);
  const [bcTick, setBcTick] = useState(0);
  const [boxW, setBoxW] = useState(0);
  const shownTitle = settings.titleOf(series);
  const [titleDraft, setTitleDraft] = useState<string | null>(null);
  const [stripDraft, setStripDraft] = useState<string | null>(null);
  const [hostDraft, setHostDraft] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false); // 編輯模式的「設定」預設收起（和課程頁同一套）
  useEffect(() => {
    trackFeature("series_page");
  }, [series]); // eslint-disable-line react-hooks/exhaustive-deps
  const all = useMemo(() => {
    const pub = (data ?? []).filter((x) => x.status === "published" && x.viewScope !== "link_login" && x.viewScope !== "link_guest");
    const ids = new Set(pub.map((x) => x.id));
    return [...pub, ...(adminList.data ?? []).filter((x) => x.status === "draft" && !ids.has(x.id))].filter((x) => x.series === series);
  }, [data, adminList.data, series]);
  // 排序與隱藏：先直接換畫面、背景存檔，失敗還原（杜杜龍 2026-11-17 永久指示：編輯動作要瞬間反應）。
  const [hiddenOver, setHiddenOver] = useState<Record<string, boolean>>({});
  useEffect(() => {
    setHiddenOver({});
  }, [data]);
  const withHidden = useMemo(() => all.map((x) => (x.id in hiddenOver ? { ...x, seriesHidden: hiddenOver[x.id]! } : x)), [all, hiddenOver]);
  const shown = adminEdit ? withHidden : withHidden.filter((x) => !x.seriesHidden);
  const sheetOpt = settings.sheetOf(series);
  const [titleModeOpen, setTitleModeOpen] = useState(false);
  // 手動排序：先換畫面、背景存檔（/admin/series-order），失敗還原。
  const [orderOver, setOrderOver] = useState<string[] | null>(null);
  useEffect(() => setOrderOver(null), [data]);
  const withOrder = (items: CourseSummary[]) => (orderOver ? items.map((x) => ({ ...x, seriesOrder: orderOver.indexOf(x.id) + 1 })) : items);
  const manualList = seriesOrdered(withOrder(withHidden), sheetOpt.order);
  /** 在畫面上同一組卡片（課程卡或清單卡）裡，和旁邊那張交換位置。 */
  const moveCard = (group: CourseSummary[], i: number, d: -1 | 1) => {
    const other = group[i + d];
    if (!other) return;
    const ids = manualList.map((x) => x.id);
    const a = ids.indexOf(group[i]!.id);
    const b = ids.indexOf(other.id);
    if (a < 0 || b < 0) return;
    [ids[a], ids[b]] = [ids[b]!, ids[a]!];
    setOrderOver(ids);
    api("POST", "/admin/series-order", { series, ids }).then(() => reload(), (e: Error) => (setOrderOver(null), flashText(e.message)));
  };
  const ordered = (items: CourseSummary[]) => seriesOrdered(withOrder(items), sheetOpt.order); // 預設日期最新在上，可在編輯系列卡改成遞增（杜杜龍 2026-12-04，不再手動排序）
  const courseCards = useMemo(() => ordered(shown.filter((x) => !x.isList)), [shown, sheetOpt.order, orderOver]); // eslint-disable-line react-hooks/exhaustive-deps
  const listCards = useMemo(() => ordered(shown.filter((x) => x.isList)), [shown, sheetOpt.order, orderOver]); // eslint-disable-line react-hooks/exhaustive-deps
  // 系列只有一張卡（杜杜龍 2026-12-06）：一般會員直接略過系列頁、進那張卡（用取代，按上一頁不會又彈回系列頁）；超級管理員要用系列頁管理，不略過。
  const soloCard = !admin && !editing && !!data && !adminList.loading && courseCards.length + listCards.length === 1 ? (courseCards[0] ?? listCards[0])! : null;
  useEffect(() => {
    if (soloCard) router.replace(`/course/${soloCard.id}`);
  }, [soloCard?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const toggleHide = (x: CourseSummary) => {
    const next = !x.seriesHidden;
    setHiddenOver((o) => ({ ...o, [x.id]: next }));
    api("POST", "/admin/series-hide", { id: x.id, hidden: next })
      .then(() => reload())
      .catch((e: Error) => {
        setHiddenOver((o) => {
          const n = { ...o };
          delete n[x.id];
          return n;
        });
        flashText(e.message);
      });
  };
  const saveSettings = async (body: { title?: string; showInAll?: boolean; sheetTitle?: SheetTitleMode; sheetOrder?: "desc" | "asc" | "manual"; sheetStrip?: string; guidanceUnit?: string; hostUnit?: string }, done: string) => {
    setBusy(true);
    try {
      await api("PUT", "/admin/series-settings", { series, ...body });
      settings.reload();
      flashText(done);
    } catch (e) {
      flashText((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const stats = useCoverStats("series", series, path); // 封面的訂閱鈕與點閱次數（封面統計模組，全站同一套）
  // 分享網址一律用系列短網址（/Beauty-Starry），沒設定才用 /series/名稱（杜杜龍 2026-11-17）；網頁版網址列也換成短網址。
  const links = useApi<{ kind: string; value: string; slug: string }[]>("/short-links");
  const slug = links.data?.find((l) => l.kind === "series" && l.value === series)?.slug;
  const sharePath = slug ? `/${slug}` : path;
  useEffect(() => {
    if (Platform.OS === "web" && slug && typeof window !== "undefined" && window.location.pathname !== sharePath) showUrlAlias(sharePath + window.location.search); // 導覽套件仍記原網址，避免「上一頁」事件後紀錄被重設（lib/url-alias.ts）
  }, [slug, sharePath]);
  const art = artList.data?.find((x) => x.series === series);
  const pick = (v: View_) => setView(v);
  // 「檔案」分類標籤（杜杜龍 2026-12-08，全站同一套）：這個系列的卡片裡有檔案／連結教材才顯示，沒有內容就隱藏。
  const fileCardIds = useMemo(() => shown.map((x) => x.id), [shown]);
  const hasFiles = useHasFiles(fileCardIds, shown);
  const hasAmway = useHasAmway(fileCardIds); // 「安麗行動大學」分類（杜杜龍 2026-12-11）：有這個網域的連結才出現
  const colsOf = (n: number) => Math.max(1, n);
  const courseCols = colsOf(portraitColumns(boxW)); // 課程卡：直式 3:4，手機一列三張，大螢幕依寬度增加
  const listCols = colsOf(tileColumns(boxW)); // 清單卡：橫式 4:3，手機一列兩張，大螢幕依寬度增加
  const tileW = (cols: number) => (boxW ? Math.floor((boxW - GAP * (cols - 1)) / cols) : 0);
  const hiddenFromMember = series === UNCATEGORIZED && !admin; // 「未分類」只有超級管理員看得到
  const section = (_title: string, _n: number) => null; // 杜杜龍 2026-11-20：只剩「教材卡」一種，不再分「課程卡／清單卡」兩區標題（版型仍依內容自動排）
  const manual = sheetOpt.order === "manual";
  const ctrl = (x: CourseSummary, group: CourseSummary[], i: number) => (
    <View style={styles.orderRow}>
      {(["up", "down"] as const).map((d) => {
        const off = !manual || (d === "up" ? i === 0 : i === group.length - 1);
        return (
          <Pressable key={d} accessibilityRole="button" accessibilityLabel={`${x.title} ${d === "up" ? "往上移" : "往下移"}`} disabled={off} onPress={() => moveCard(group, i, d === "up" ? -1 : 1)} style={[styles.mini, { borderColor: c.border, backgroundColor: c.surface, opacity: off ? 0.35 : 1 }]}>
            <Ionicons name={d === "up" ? "chevron-up" : "chevron-down"} size={20} color={c.accentText} />
          </Pressable>
        );
      })}
      <Pressable accessibilityRole="button" accessibilityLabel={x.seriesHidden ? `顯示 ${x.title}` : `隱藏 ${x.title}`} onPress={() => toggleHide(x)} style={[styles.mini, { borderColor: c.border, backgroundColor: c.surface }]}>
        <Ionicons name={x.seriesHidden ? "eye-off-outline" : "eye-outline"} size={20} color={c.accentText} />
      </Pressable>
    </View>
  );
  // 「清單」＝與中心頁「清單」同一個模組 CenterListCard（杜杜龍 2026-11-21）；編輯模式右側換成排序／隱藏鈕。
  // 列表上的課程名稱拿掉和系列重複的字（杜杜龍 2026-12-13：「第4屆海外旅遊特攻營」→「第4屆」、「銅章會議2026年11月」→「2026年11月」）：
  // 系列名稱、系列顯示標題，加上編輯系列卡「上拉選單要移除的文字」；全部被拿光就保留原名。只改這裡的顯示，課程本身名稱不動。
  const listStrip = [series, shownTitle, sheetOpt.strip].filter(Boolean).join("、");
  const listBlock = (_title: string, items: CourseSummary[]) => (items.length ? <CenterListCard courses={items} titleOf={(x) => stripText(x.title, listStrip)} trailing={adminEdit ? (x, i) => ctrl(x, items, i) : undefined} /> : null);
  const gridBlock = (title: string, items: CourseSummary[], cols: number) =>
    items.length ? (
      <View style={{ gap: space.sm }}>
        {section(title, items.length)}
        {/* 點一張卡＝直接進該課程的詳細頁（和清單點標題一樣，杜杜龍 2026-12-05；不再原地展開教材）；編輯模式多排序／隱藏鈕 */}
        <View style={styles.grid}>
          {tileW(cols)
            ? items.map((x, i) => <SeriesCardTile key={x.id} course={x} width={tileW(cols)} editing={adminEdit} canBack={manual && i > 0} canForward={manual && i < items.length - 1} onMove={(d) => moveCard(items, i, d)} onToggleHide={() => toggleHide(x)} />)
            : null}
        </View>
      </View>
    ) : null;
  return (
    <View style={{ flex: 1 }}>
      <PageHeader
        title={shownTitle}
        addToList={{ kind: "series", ref: series }}
        path={sharePath}
        permPath={path} // 永久網址（備用）：短網址改了也永遠有效（杜杜龍 2026-12-09 共用邀請做法）
        editing={editing}
        extra={canAdd ? <TopBarButton label={editing ? "完成" : "編輯"} accessibilityLabel={editing ? "完成編輯系列" : "編輯系列"} iconName={editing ? "checkmark-circle-outline" : "create-outline"} onPress={() => setEditing((v) => !v)} /> : undefined}
      />
      <Screen wide header={false} hero={<CenterHero art={art} media={cm.items} stats={stats} title={shownTitle} onEditCover={adminEdit && series !== UNCATEGORIZED ? () => setCoverOpen(true) : undefined} />} heroFooter={<BroadcastZone flush series={series} title={`${shownTitle}公告`} reloadKey={bcTick} />}>
        {/* 系列公告緊貼封面下方（杜杜龍 2026-11-21）；課程頁、各中心頁各有自己的公告橫條。 */}
        <LoginPrompt />
        {error && !data ? <ErrorView message={error} onRetry={reload} /> : null}
        {(loading && !data) || soloCard ? <LoadingView /> : null}
        {hiddenFromMember ? <EmptyState icon="library-outline" title="找不到這個系列" /> : null}
        {admin && editing ? (
          // 編輯模式的「設定」預設收起，按右側「展開」才看到（和課程頁同一套，杜杜龍 2026-12-13）；下方卡片照常顯示。
          <View style={{ gap: space.sm }}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: space.sm }}>
              <AppText variant="title" accessibilityRole="header" style={{ flex: 1 }}>
                設定
              </AppText>
              <CollapseToggle open={settingsOpen} onPress={() => setSettingsOpen((v) => !v)} label="設定" />
            </View>
            {/* 第一行：本卡特殊規則（杜杜龍 2026-12-09，有特殊才顯示、只能看；設定收起時也看得到） */}
            <SpecialRulesBanner rules={seriesSpecialRules({ guidanceUnit: settings.guidanceOf(series), hostUnit: settings.hostOf(series) })} />
            {settingsOpen ? (
          <Card style={{ gap: space.md }}>
            {series === UNCATEGORIZED ? (
              <NoticeBox tone="info" text="「未分類」放的是還沒指定系列的教材卡，只有超級管理員看得到。把課程的「系列」改成其他系列，它就會移到那個系列。" />
            ) : (
              <>
                <View style={styles.switchRow}>
                  <View style={{ flex: 1 }}>
                    <AppText variant="callout" style={{ fontWeight: "700" }}>
                      顯示在「所有系列」
                    </AppText>
                    <AppText variant="caption" tone="muted">
                      關掉後，一般會員在寰宇大學首頁看不到這張系列卡（仍可用網址進入）。
                    </AppText>
                  </View>
                  <Switch value={settings.showInAll(series)} disabled={busy} onValueChange={(v) => saveSettings({ showInAll: v }, v ? "已顯示在所有系列" : "已從所有系列隱藏")} trackColor={{ true: c.accent, false: c.border }} accessibilityLabel="顯示在所有系列" />
                </View>
                <View style={{ flexDirection: "row", alignItems: "center", gap: space.md }}>
                  <View style={{ flex: 1, gap: 2 }}>
                    <AppText variant="callout" style={{ fontWeight: "700" }}>
                      整個系列的指導單位：寰宇總部
                    </AppText>
                    <AppText variant="caption" tone="muted">
                      打開後，這個系列新舊所有課程的指導單位一律是「寰宇總部」，課程自己改不掉（也會用系列短網址）。
                    </AppText>
                  </View>
                  <Switch value={settings.guidanceOf(series) === HQ_UNIT} disabled={busy} onValueChange={(v) => saveSettings({ guidanceUnit: v ? HQ_UNIT : "" }, v ? "整個系列指導單位已設為寰宇總部" : "已取消系列指導單位（課程各自設定）")} trackColor={{ true: c.accent, false: c.border }} accessibilityLabel="整個系列的指導單位：寰宇總部" />
                </View>
                {/* 整個系列的主辦單位（杜杜龍 2026-12-08）：設定後系列新舊教材卡一律跟系列、教材卡改不掉；全部取消＝不管（教材卡各自設定）。 */}
                <HostField title="整個系列的主辦單位" value={hostDraft ?? settings.hostOf(series)} fixed="" onChange={setHostDraft} />
                <AppText variant="caption" tone="muted">
                  設定後，這個系列新舊所有教材卡的主辦單位一律跟系列，教材卡自己改不掉；全部不勾＝不統一（教材卡各自設定，已改過的不會變回來）。
                </AppText>
                {hostDraft !== null && hostDraft !== settings.hostOf(series) ? (
                  <Button
                    label="儲存系列主辦單位"
                    disabled={busy}
                    onPress={async () => {
                      const v = hostDraft.split(/[、,，]+/).map((x) => x.trim()).filter(Boolean).join("、");
                      if (v && !(await confirmSheet({ title: "統一整個系列的主辦單位？", message: `「${settings.titleOf(series)}」系列所有教材卡（${all.length} 張）的主辦單位都會改成「${v}」，之後教材卡不能各自修改。`, confirmLabel: "統一修改" }))) return;
                      await saveSettings({ hostUnit: v }, v ? `整個系列的主辦單位已設為「${v}」` : "已取消系列主辦單位（教材卡各自設定）");
                      setHostDraft(null);
                    }}
                    fullWidth
                  />
                ) : null}
                <Field label="系列標題（只改顯示的名稱）" value={titleDraft ?? shownTitle} onChange={setTitleDraft} placeholder={series} />
                {titleDraft !== null && titleDraft.trim() !== shownTitle ? <Button label="儲存標題" disabled={busy} onPress={() => saveSettings({ title: titleDraft.trim() === series ? "" : titleDraft.trim() }, "已儲存標題").then(() => setTitleDraft(null))} fullWidth /> : null}
                {/* 下拉展開時這一層要壓在後面欄位之上（杜杜龍 2026-12-11 回報選項被下面的欄位文字蓋住）。 */}
                <View style={{ gap: space.xs, zIndex: titleModeOpen ? 50 : 0 }}>
                  <AppText variant="callout">上拉選單的標題</AppText>
                  {/* 和「子課程網址最末端」共用同一套命名規則（naming-modes.ts，杜杜龍 2026-12-09），一樣用下拉選單 */}
                  <Dropdown flow options={SHEET_TITLE_MODES.map((x) => ({ value: x.key, label: `${x.label}（${x.example}）` }))} value={sheetOpt.title} label={`${sheetTitleMode(sheetOpt.title).label}（${sheetTitleMode(sheetOpt.title).example}）`} disabled={busy} open={titleModeOpen} onOpenChange={setTitleModeOpen} onPick={(v) => saveSettings({ sheetTitle: v as SheetTitleMode }, `上拉選單標題改用「${sheetTitleMode(v as SheetTitleMode).label}」`)} />
                  <AppText variant="caption" tone="muted">依序數字＝依活動日期先後編第 1、2…梯。日期固定一列，太長會自動縮小字體。</AppText>
                </View>
                <Field label="上拉選單要移除的文字（例如系列名稱；多個用「、」分開）" value={stripDraft ?? sheetOpt.strip} onChange={setStripDraft} placeholder="例如：海外旅遊特攻營" />
                {stripDraft !== null && stripDraft.trim() !== sheetOpt.strip ? <Button label="儲存移除文字" disabled={busy} onPress={() => saveSettings({ sheetStrip: stripDraft.trim() }, "已儲存").then(() => setStripDraft(null))} fullWidth /> : null}
                <View style={{ gap: space.xs }}>
                  <AppText variant="callout">梯次排序</AppText>
                  <SegmentTabs options={[{ key: "desc" as const, label: "新→舊" }, { key: "asc" as const, label: "舊→新" }, { key: "manual" as const, label: "手動排序" }]} value={sheetOpt.order} onChange={(v) => saveSettings({ sheetOrder: v }, v === "desc" ? "改為新→舊" : v === "asc" ? "改為舊→新" : "改為手動排序，可在下面用上下箭頭排")} />
                </View>
              </>
            )}
            <Button variant="secondary" icon="images-outline" label={cm.items.length ? `封面（輪播相簿 ${cm.items.length}）` : "封面"} onPress={() => setCoverOpen(true)} fullWidth />
            {series !== UNCATEGORIZED ? <Button variant="secondary" icon="copy-outline" label="套用設定到全系列課程" onPress={() => setApplyOpen(true)} fullWidth /> : null}
            <AppText variant="caption" tone="muted">每張卡的排序與隱藏：在下方卡片上直接按（「梯次排序」選「手動排序」才能移動）。隱藏＝只是不在這個系列頁顯示。</AppText>
          </Card>
            ) : null}
          </View>
        ) : null}
        {data && !hiddenFromMember && !all.length ? <EmptyState icon="library-outline" title="這個系列目前沒有內容" /> : null}
        {!hiddenFromMember && shown.length ? (
          <SegmentTabs options={[{ key: "list" as const, label: VIEW_TAB_LABEL.list }, { key: "thumb" as const, label: VIEW_TAB_LABEL.thumb }, ...(hasFiles ? [{ key: "files" as const, label: VIEW_TAB_LABEL.file }] : []), ...(hasAmway ? [{ key: "amway" as const, label: VIEW_TAB_LABEL.amway }] : [])]} value={(view === "files" && !hasFiles) || (view === "amway" && !hasAmway) ? "thumb" : view} onChange={pick} />
        ) : null}
        {adminEdit && shown.length && !manual ? <AppText variant="caption" tone="muted">要調整卡片順序：設定 › 梯次排序選「手動排序」。</AppText> : null}
        {!hiddenFromMember && view === "files" && hasFiles ? <CenterMaterialsCard courseIds={fileCardIds} only="files" /> : null}
        {!hiddenFromMember && view === "amway" && hasAmway ? <CenterMaterialsCard courseIds={fileCardIds} only="amway" /> : null}
        {!hiddenFromMember && view === "list" ? (
          <View style={{ gap: space.md }}>
            {listBlock("課程卡", courseCards)}
            {listBlock("清單卡", listCards)}
          </View>
        ) : null}
        {!hiddenFromMember && (view === "thumb" || (view === "files" && !hasFiles)) ? (
          <View style={{ gap: space.lg }} onLayout={(e) => setBoxW(Math.floor(e.nativeEvent.layout.width))}>
            {gridBlock("課程卡", courseCards, courseCols)}
            {gridBlock("清單卡", listCards, listCols)}
          </View>
        ) : null}
        {canAdd && editing ? <View style={{ height: 64 }} /> : null}
      </Screen>
      {/* 系列封面往下滑縮成迷你小視窗（杜杜龍 2026-11-24；與影片迷你小視窗同規格）。 */}
      {/* 右下角「＋」（杜杜龍 2026-11-23：除了中心卡，每個頁面都要有新增鈕；2026-12-10 改：預設隱藏，按上方「編輯」才出現）：有新增權限的人可新增教材卡（系列預先選好目前這個系列）；超級管理員另可新增公告（目前這個系列，或首頁公告）。 */}
      {canAdd && editing ? <AddMaterialFab kinds={[...(canCreateCourse(member) ? (["course"] as const) : []), ...(admin ? (["cover"] as const) : []), ...(admin && series !== UNCATEGORIZED ? (["announce"] as const) : [])]} onPick={(k) => (k === "announce" ? setComposeOpen(true) : k === "cover" ? setUploadOpen(true) : setNewOpen(true))} /> : null}
      {/* 上傳封面照片（杜杜龍 2026-12-09：上傳一律走右下角＋，共用 UploadSheet）。 */}
      {uploadOpen ? <UploadSheet title={`上傳${shownTitle}封面照片`} hint="放進封面輪播相簿（也會出現在相簿頁的系列資料夾）。" kind="series" ownerKey={series} onClose={() => setUploadOpen(false)} onDone={() => undefined} /> : null}
      {newOpen ? <NewCourseSheet onClose={() => setNewOpen(false)} defaultSeries={series !== UNCATEGORIZED ? series : undefined} /> : null}
      {composeOpen ? (
        <BroadcastComposer
          targets={[...(series !== UNCATEGORIZED ? [{ scope: "series" as const, name: series, label: `${shownTitle}系列公告` }] : [])]}
          onClose={() => setComposeOpen(false)}
          onDone={() => setBcTick((n) => n + 1)}
        />
      ) : null}
      {applyOpen ? <SeriesApplySheet series={series} title={shownTitle} courses={all.filter((x) => !x.isList)} onClose={() => setApplyOpen(false)} /> : null}
      {coverOpen ? (
        <CoverSheet kind="series" series={series} title={shownTitle} edmUrl={art?.edmUrl} onClose={() => setCoverOpen(false)} onChanged={() => (artList.reload(), cm.reload())} />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  toggle: { alignSelf: "flex-end", flexDirection: "row", borderWidth: 1, borderRadius: radius.md, overflow: "hidden", height: minTouch, marginBottom: space.sm },
  orderRow: { flexDirection: "row", alignItems: "center", gap: space.xs },
  arrows: { gap: 4 },
  arrow: { width: 40, height: 40, borderRadius: radius.md, borderWidth: 1, alignItems: "center", justifyContent: "center" },
  // 列表右側的編輯鈕：和瀏覽時「加入清單、分享」差不多大，列高不變（杜杜龍 2026-12-13 展示頁和編輯頁同一套版面）
  mini: { width: 32, height: 30, borderRadius: radius.sm, borderWidth: 1, alignItems: "center", justifyContent: "center" },
  tbtn: { width: 48, height: "100%", alignItems: "center", justifyContent: "center" },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: GAP, rowGap: space.lg },
  switchRow: { flexDirection: "row", alignItems: "center", gap: space.md },
});
