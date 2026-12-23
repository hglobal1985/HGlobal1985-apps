import { UniversityIcon } from "@/ui/university-icon";
import { sizeText } from "@/features/format";
import { router, useLocalSearchParams } from "expo-router";
import { openTab } from "@/lib/open-tab";
import { useEffect, useMemo, useState } from "react";
import * as Clipboard from "expo-clipboard";
import { Linking, Platform, Pressable, View, useWindowDimensions } from "react-native";
import { LOCKER_KIND_LABEL, LOCKER_NAME, api, lockerShareMedia, gjIdOf, isLockerAudio, lockerYoutubeId, resolveUrl, itemTypeOf, FILE_TYPE_LABEL as FILE_TYPE_NAME, type FileFacts, type LockerItem, type LockerItemPage } from "@/api/client";
import { CommentBoard } from "@/features/comments/comment-board";
import { EdmLightbox } from "@/features/courses/edm-viewer";
import { OfficeViewer, isOfficeItem } from "./office-view";
import { PdfViewer } from "./pdf-view";
import { SvgViewer, ZipViewer, isSvgItem, isZipItem } from "./file-view";
import { PageHeader } from "@/features/page-header";
import { PersonCardBySub } from "@/features/people/person-card";
import { useApi, useSession } from "@/state/session";
import { useTheme } from "@/theme/theme";
import { space } from "@/theme/tokens";
import { AppText, Button, Card, EmptyState, Icon, LoadingView, NoticeBox, Screen, SheetRow, useStageProgress, type IconName } from "@/ui";
import { flashText } from "@/ui/flash-notice";
import { HeaderSlotScreen } from "@/ui/header-slot";
import { channelTitle } from "./channel-title";
import { SegmentTabs } from "@/ui/segment-tabs";
import { TopBarButton } from "@/ui/top-bar";
import { BottomSheet } from "@/ui/bottom-sheet";
import { ItemPreview, PREVIEW_RATIO } from "./item-preview";
import { DocTextCard } from "./doc-text-card";
import { useStageHeight } from "@/ui/stage-frame";
import { useLayout } from "@/theme/layout";
import { lockerTrack } from "./item-track";
import { engine } from "@/features/player/engine";
import { lockerUploadSupported, pickLockerFiles, uploadLockerFiles } from "./locker-upload";
import { useUiConfig } from "@/state/ui-config";
import { ITEM_MAX, LEVEL_TITLE, LevelSheet, MoveSheet, NameSheet, levelIcon, run } from "./locker-sheets";
import { dateOnly, itemHref, itemShareHref, linkHost, lockerHref } from "./locker-util";
import { minSecText, useMediaDuration } from "./media-duration";
import { factRows, formatName, originRows, sizeDetail } from "./file-facts";
import { TextViewSheet, isTextItem } from "./text-sheet";
import { ParaSheet, TEXT_TIGHT, TranscriptCard } from "./transcript-card";
import { FM_NAME } from "@/api/client";
import { CoverAiPicker } from "@/features/cover-ai/cover-ai-picker";
import { EditSheet } from "@/features/course-edit/edit-sheet";
import { LibrarySharerChips, LibraryTagChips, LibraryMenuRows, LibrarySheets, LibraryUses, libraryInfoRows, type LibSheet } from "@/features/files/file-detail";
import { BrandSheet, audIcon, audTitle } from "@/features/files/file-sheets";
import type { FileHome } from "@/api/client";

/**
 * Line儲存櫃的單一檔案頁（杜杜龍 2026-12-11）：每個檔案自己的永久分享網址 /f/編號（搬資料夾、改名都不會變），「我的最愛」裡的儲存櫃檔案也連到這裡。
 * 版面（杜杜龍 2026-12-17 定案，規則見 docs/rules/line-locker.md「檔案分享頁」）：
 * 上半部＝預覽區（ItemPreview，固定佔螢幕一半、不跟著捲動）；下半部往上捲＝檔名 → 分享者名片 → 四個分頁「留言｜摘要｜逐字稿｜資訊」→ 內容。
 * 編輯模式（上方工具列右邊的「編輯／完成」，杜杜龍 2026-12-17 改）：下面的內容和瀏覽時一模一樣，只多出每個欄位旁的小編輯鈕；
 * 管理功能（誰看得到、重新命名、搬資料夾、刪除）收在工具列「設定」的上拉選單。
 */
export function LockerItemScreen({ id, linkToken, shareToken }: { id: string; linkToken?: string; /** 單一檔案分享連結的分享碼（網址 ?t=…，杜杜龍 2026-12-16）。 */ shareToken?: string }) {
  const { member } = useSession();
  const { data, error, loading, reload } = useApi<LockerItemPage>(id ? `/locker/item/${encodeURIComponent(id)}?${[linkToken ? `k=${encodeURIComponent(linkToken)}` : "", shareToken ? `t=${encodeURIComponent(shareToken)}` : ""].filter(Boolean).join("&")}` : null);
  // 從留言通知進來（/f/編號?focus=留言）：那一則淡綠底並捲到畫面中間。
  const { focus } = useLocalSearchParams<{ focus?: string }>();
  // 分享專用展示頁（杜杜龍 2026-12-16）：拿分享連結進來、或進不了整個儲存櫃的人＝只看這一個檔案，標題改「分享的檔案」，返回回首頁。
  const shareMode = !!data && !data.library && (!!data.viaShare || !data.canOpenLocker);
  const head = <HeaderSlotScreen title={data?.library ? FM_NAME : shareMode ? "分享的檔案" : channelTitle(data?.ownerName)} backTo={data?.library ? "/files" : shareMode ? "/" : "/finder"} />;
  if (error && !data)
    return (
      <Screen>
        {head}
        <EmptyState icon="lock-closed-outline" title="看不到這個檔案" body={error} />
        {member ? <Button variant="secondary" label="重新整理" icon="refresh-outline" onPress={reload} fullWidth /> : <Button label="登入" icon="log-in-outline" onPress={() => openTab({ pathname: "/me", params: { next: itemHref(id) } })} fullWidth />}
      </Screen>
    );
  if (!data) return <Screen>{head}{loading ? <LoadingView /> : null}</Screen>;
  return <ItemBody data={data} linkToken={linkToken} shareToken={shareToken} shareMode={shareMode} focus={typeof focus === "string" ? focus : undefined} reload={reload} />;
}

type Tab = "comments" | "summary" | "transcript" | "info";

/** 檔案頁內容（拆出來才能放「量影片長度」這類 hook）。 */
function ItemBody({ data, linkToken, shareToken, shareMode, focus, reload }: { data: LockerItemPage; linkToken?: string; shareToken?: string; shareMode: boolean; focus?: string; reload: () => void }) {
  const { c } = useTheme();
  const stageMin = useStageHeight();
  const { gutter } = useLayout();
  const { height: winH } = useWindowDimensions();
  const { member } = useSession();
  const [zoom, setZoom] = useState(false);
  const [readPdf, setReadPdf] = useState(false);
  const [readText, setReadText] = useState(false);
  const [editing, setEditing] = useState(false);
  const [sheet, setSheet] = useState<null | "menu" | "tr" | "summary" | "srcSummary" | "level" | "rename" | "move" | "url" | "tags" | "cover">(null);
  const [swap, setSwap] = useState<string | null>(null); // 更換檔案的上傳進度文字
  // 檔案總管的檔案（杜杜龍 2026-12-19）：同一頁，多品牌訂閱、版本、哪裡在用；管理的人＝檔案總管的管理員。
  const lib = data.library;
  const [libSheet, setLibSheet] = useState<LibSheet | null>(null);
  const [newFiles, setNewFiles] = useState<File[] | null>(null);
  const openLib = (s: LibSheet) => (setSheet(null), setLibSheet(s));
  const pickNewVersion = async () => {
    setSheet(null);
    const fs = await pickLockerFiles();
    if (fs.length) (setNewFiles(fs.slice(0, 1)), setLibSheet("replace"));
  };
  const { config } = useUiConfig();
  const it = data.item;
  const ytId = lockerYoutubeId(it);
  const gjId = it.kind === "link" ? gjIdOf(it.url) : null; // 乾淨世界的影片（杜杜龍 2026-12-23）
  const audio = isLockerAudio(it);
  const media = it.kind === "video" || audio;
  const duration = useMediaDuration(resolveUrl(it.url), it.durationSec, media);
  // 靠分享碼進來的人再分享出去：沿用同一個分享碼，對方一樣看得到（杜杜龍 2026-12-16：拿到連結的人都可以看）。
  const href = data.viaShare && shareToken && !itemShareHref(it).includes("?t=") ? `${itemShareHref(it)}?t=${shareToken}` : itemShareHref(it);
  // 全站播放器的播放軌（影片、聲音檔、YouTube 才有）：小視窗按「放大」回到這一頁時帶著原本的分享碼。
  const query = [linkToken ? `k=${encodeURIComponent(linkToken)}` : "", shareToken ? `t=${encodeURIComponent(shareToken)}` : ""].filter(Boolean).join("&");
  const track = useMemo(() => lockerTrack(data, `${itemHref(it.id)}${query ? `?${query}` : ""}`, query), [it.id, it.url, it.name, it.thumbUrl, data.ownerName, data.bgAudio, query]); // eslint-disable-line react-hooks/exhaustive-deps
  // 正在播這一支、背景聲音檔才剛拿到（杜杜龍 2026-12-20）：交給播放器補上，縮小時才能改用聲音檔接著播（同一支不會重新載入）。
  const bgNow = track?.playback.kind === "youtube" ? track.playback.bgAudio : undefined;
  useEffect(() => {
    if (!track || !bgNow) return;
    if (engine.getSnapshot().track?.key === track.key) void engine.request(track);
  }, [bgNow]); // eslint-disable-line react-hooks/exhaustive-deps
  // 逐字稿檢視模式點文字＝跳到那一句的時間（杜杜龍 2026-12-17）：已經在播這一個就直接跳，還沒播就從那一秒開始播。
  const seekTo = (sec: number) => {
    if (!track) return;
    const cur = engine.getSnapshot().track;
    if (cur?.key === track.key && cur.fp === track.fp) engine.seek(sec);
    else void engine.request({ ...track, playback: { ...track.playback, resumeAt: sec } });
  };
  const canEdit = data.can.edit;
  const trText = data.transcript?.enabled ? (data.transcript.text ?? "") : "";
  // 四個分頁永遠都在；這個檔案用不到的分頁變灰，點了說明原因（杜杜龍 2026-12-11：不能用的保持顯示、灰色）。
  const tabs: { key: Tab; label: string; off?: string }[] = [
    { key: "comments", label: "留言", off: data.viaShare ? "用分享連結打開的頁面不開放留言" : undefined },
    { key: "summary", label: "摘要", off: data.transcriptSummary || data.sourceSummary ? undefined : media || ytId ? "逐字稿完成後才會有 AI 摘要" : gjId ? "乾淨世界的影片沒有 AI 摘要" : "只有影片、聲音檔才有 AI 摘要" },
    { key: "transcript", label: "逐字稿", off: trText || data.docText || (!!data.isUploader && (media || !!ytId)) ? undefined : media || ytId ? "這個檔案還沒有逐字稿" : gjId ? "乾淨世界的影片用它自己的字幕，沒有逐字稿" : "只有影片、聲音檔、簡報、文件、PDF 才有逐字稿" },
    { key: "info", label: "資訊" },
  ];
  const trCan = !!data.isUploader && (media || !!ytId);
  const [picked, setPicked] = useState<Tab | null>(focus ? "comments" : null);
  const tab = picked && !tabs.find((t) => t.key === picked)?.off ? picked : tabs.find((t) => !t.off)!.key;
  // 更換檔案（杜杜龍 2026-12-17）：選新檔 → 先照一般上傳存成私密的暫存檔 → 換進這個檔案（編號、分享網址、留言都不變）。
  const swapFile = async () => {
    const f = (await pickLockerFiles())[0];
    if (!f) return;
    const up = await uploadLockerFiles(it.ownerSub, it.folderId, [f], config.app.lockerFileMaxMb, (s) => setSwap(s ? `${s.label}${s.pct == null ? "" : `（${s.pct}%）`}` : null), "private");
    if (!up.ids[0]) return flashText(up.errors[0] ?? "上傳沒有成功，請再試一次");
    await api("POST", `/locker/items/${it.id}/replace`, { fromId: up.ids[0] }).then(() => (flashText("已更換檔案"), reload()), (e: Error) => flashText(e.message));
  };
  const del = async () => {
    // 刪除＝丟進回收桶，30 天內可以救回（檔案總管 2026-12-19；雲頻道也一樣，杜杜龍 2026-12-20 共用回收桶），所以不用再打字確認；永久刪除在回收桶裡才要。
    if (lib) return void run(() => api("DELETE", `/locker/items/${it.id}`), () => router.replace("/files" as never), "已丟進回收桶（30 天內可以還原）");
    await run(() => api("DELETE", `/locker/items/${it.id}`), () => router.replace(lockerHref(it.ownerSub, linkToken) as never), "已移到回收桶，30 天內可以在「我的空間」救回");
  };
  const lead = (n: IconName, danger = false) => <Icon name={n} size={22} color={danger ? c.danger : c.accent} />;
  // 「資訊」分頁的詳細資訊（像素尺寸、編碼、頁數…，杜杜龍 2026-12-22）：打開這個分頁才讀；欄位怎麼排全部在 file-facts.ts。
  const facts = useApi<FileFacts>(tab === "info" ? `/locker/item/${encodeURIComponent(it.id)}/facts${query ? `?${query}` : ""}` : null);
  const slide = itemTypeOf(it) === "slide";
  const more = (has: string[] = []) => factRows(it, facts.data, { audio, slide, sec: media ? duration : 0, size: sizeText, has }) as [string, string][];
  const fmt = it.kind === "link" ? "" : formatName(it);
  const withFmt = (t: string) => (fmt ? `${t}（${fmt}）` : t);
  const len: [string, string][] = (media || ytId || gjId) && minSecText(media ? duration : it.durationSec) ? [["長度", minSecText(media ? duration : it.durationSec)]] : [];
  const origin = originRows(facts.data?.origin);
  const fromSph = new Set(origin.map(([k]) => k));
  const libRows = lib ? libraryInfoRows(data, lib, openLib) : [];
  const info: [string, string, (() => void)?][] = lib ? libRows.flatMap((r) => (r[0] === "類型" ? [[r[0], withFmt(r[1]), r[2]] as [string, string, (() => void)?], ...len, ...(it.kind === "link" ? more(libRows.map((x) => x[0])) : [])] : r[0] === "大小" ? [["大小", sizeDetail(it.bytes, sizeText) || r[1]] as [string, string], ...more(libRows.map((x) => x[0]))] : [r])) : [
    ...(canEdit ? ([["權限", LEVEL_TITLE(it.level), () => setSheet("level")]] as [string, string, () => void][]) : []),
    ["類型", ytId ? "YouTube 影片" : gjId ? "乾淨世界影片" : withFmt(audio ? "聲音檔" : isTextItem(it) ? "純文字" : it.kind === "file" ? FILE_TYPE_NAME[itemTypeOf(it)] ?? LOCKER_KIND_LABEL.file : LOCKER_KIND_LABEL[it.kind])],
    ...(it.kind === "link" ? ([["來源", ytId ? "YouTube" : gjId ? "乾淨世界" : linkHost(it.url)]] as [string, string][]) : ([["大小", sizeDetail(it.bytes, sizeText)]] as [string, string][])),
    ...len,
    ...origin,
    ...more(),
    ["日期", dateOnly(it.createdAt)],
    // 個人頻道的檔案也能貼標籤（杜杜龍 2026-12-21）：用來分類與推薦同類內容；視頻號的 #標籤會自動貼上（2026-12-22）。
    ...(canEdit || data.tags?.length ? ([["標籤", data.tags?.length ? data.tags.map((t) => t.name).join("、") : "未貼標籤", canEdit ? () => setSheet("tags") : undefined]] as [string, string, (() => void)?][]) : []),
    ["位置", `${data.ownerName}的${LOCKER_NAME}${data.folderName ? ` › ${data.folderName}` : ""}`, () => setSheet("move")],
  ];
  const labelW = Math.max(...info.map(([k]) => k.length)) > 3 ? 76 : 64; // 欄位名稱同寬，內容才會對齊
  return (
    <Screen stageCollapse={{ full: Math.max(stageMin, Math.round(winH * PREVIEW_RATIO)), min: stageMin }} stage={<ItemPreview data={data} track={track} onZoom={() => setZoom(true)} onReadText={() => setReadText(true)} onReadPdf={() => setReadPdf(true)} />} tight gap={space.md}>
      {/* 上方工具列右邊＝全站統一的「清單」「邀請」（PageHeader）；可以管理的人多一顆「編輯／完成」，編輯中不顯示清單與邀請（全站統一）。 */}
      <PageHeader
        title={lib ? FM_NAME : shareMode ? "分享的檔案" : channelTitle(data.ownerName)}
        shareTitle={it.name}
        path={href}
        shareParts={[it.name.replace(/\.txt$/i, "")]}
        shareMedia={lockerShareMedia(it)}
        addToList={{ kind: "locker", ref: it.id }}
        backTo={lib ? "/files" : shareMode ? "/" : lockerHref(it.ownerSub, linkToken)}
        inviteFallback={data.uploaderInvite}
        editing={editing}
        extra={
          canEdit ? (
            <>
              {editing ? <TopBarButton label="設定" onPress={() => setSheet("menu")} /> : null}
              <TopBarButton label={editing ? "完成" : "編輯"} onPress={() => (editing && reload(), setEditing((x) => !x))} />
            </>
          ) : undefined
        }
      />
      {/* 編輯模式和瀏覽時下面的內容一模一樣（杜杜龍 2026-12-17）：只是標題、每個欄位旁邊多一顆小編輯鈕；管理功能收在上方工具列「設定」。 */}
      {/* 檔名（杜杜龍 2026-12-17）：左右、上下都置中，全站同款綠色，最多兩行，超過用…。 */}
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "center", gap: space.sm }}>
        <AppText variant="headline" selectable numberOfLines={2} style={{ flex: 1, textAlign: "center", color: c.accent }}>{it.name.replace(/\.txt$/i, "")}</AppText>
        {/* 觀看次數（杜杜龍 2026-12-21 選第 3 款：淡綠圓角小卡，超過一千用 k）。 */}
        {data.views ? (
          <View style={{ alignItems: "center", backgroundColor: c.accentSoft, borderRadius: 10, paddingHorizontal: 7, paddingVertical: 4 }}>
            <AppText style={{ fontSize: 14, fontWeight: "800", color: c.accent }}>{data.views >= 1000 ? `${Math.round(data.views / 100) / 10}k` : data.views}</AppText>
            <AppText style={{ fontSize: 9, color: c.accent }}>觀看次數</AppText>
          </View>
        ) : null}
        {editing ? <EditDot label="重新命名" onPress={() => setSheet("rename")} /> : null}
      </View>
      {it.grab ? <GrabCard it={it} canEdit={canEdit} reload={reload} /> : null}
      {swap ? <AppText tone="muted" style={{ textAlign: "center" }}>{swap}</AppText> : null}
      {(
        <>
          {/* 往上捲時固定的位置（杜杜龍 2026-12-17 再改）：縮小的預覽區下面，「名片卡＋分頁列」一起黏住不動（檔名捲走）。
              名片卡是分享頁專用的縮小版（高 50），點了到「認識他」頁，訪客也可以。 */}
          <View style={[{ zIndex: 4, gap: space.sm, backgroundColor: c.background, marginHorizontal: -gutter, paddingHorizontal: gutter, paddingVertical: space.sm, marginVertical: -space.sm }, Platform.OS === "web" ? ({ position: "sticky", top: stageMin } as object) : null]}>
            {lib ? null : <PersonCardBySub sub={it.ownerSub} compact itemId={it.id} />}
            <ShrinkTabs options={tabs} value={tab} onChange={setPicked} />
          </View>
          {/* 內容再短也撐到一個畫面高，才捲得到「分頁列黏住」的位置。 */}
          {/* 摘要分頁例外（杜杜龍 2026-12-17）：直式手機一頁放得下就不要出現上下捲軸，所以不撐高。 */}
          <View style={{ gap: space.md, minHeight: tab === "summary" ? undefined : Math.max(0, winH - stageMin - 280) }}>
          {tab === "comments" ? (
            // 看得到檔案的人就能留言（完全公開的檔案訪客也可以），每一則都通知上傳者。
            <CommentBoard courseId={`locker-${it.id}`} focusId={focus} board={{ list: `/locker/items/${encodeURIComponent(it.id)}/comments`, base: "/locker/comments", note: lib ? "看得到這個檔案的人都可以留言" : member?.sub === it.ownerSub ? "有人留言時會通知你" : `你的留言會通知上傳者 ${data.ownerName}`, modNote: lib ? "你是檔案下載的管理員" : "你可以管理這個儲存櫃" }} />
          ) : tab === "summary" ? (
            <>
              {/* 視頻號的原始說明直接放在摘要（杜杜龍 2026-12-22）；之後做了逐字稿有 AI 摘要，兩個都顯示，才加小標分辨。 */}
              {data.sourceSummary ? <SummaryCard title={data.transcriptSummary ? "視頻號原始說明" : undefined} text={data.sourceSummary} onEdit={editing ? () => setSheet("srcSummary") : undefined} /> : null}
              {data.transcriptSummary ? <SummaryCard text={data.transcriptSummary} onEdit={editing ? () => setSheet("summary") : undefined} /> : null}
            </>
          ) : tab === "transcript" && data.docText ? (
            <DocTextCard name={it.name} doc={data.docText} />
          ) : tab === "transcript" ? (
            <TranscriptCard key={editing ? "edit" : "view"} trackKey={track?.key} captionsPath={track?.origin?.captions} onSeek={track ? seekTo : undefined} itemId={it.id} name={it.name} editable={editing} isUploader={!!data.isUploader} transcript={data.transcript ?? null} quota={data.transcribeQuota} durationSec={duration} fromAudio={!!ytId} />
          ) : (
            <Card>
              {info.map(([k, v, on]) => (
                <View key={k} style={{ flexDirection: "row", alignItems: "center", gap: space.md }}>
                  <AppText tone="muted" style={{ width: labelW }}>{k}</AppText>
                  {/* 可訂閱的標籤（品牌＋分類）集中在資訊分頁這一列（杜杜龍 2026-12-21）。 */}
                  {lib && k === "標籤" ? <LibraryTagChips lib={lib} itemId={it.id} onChanged={reload} /> : lib && k === "上台者" ? <LibrarySharerChips lib={lib} /> : k === "原始連結" || (k === "網址" && !ytId) ? <AppText accessibilityRole="link" onPress={() => void Linking.openURL(v)} style={{ flex: 1, textDecorationLine: "underline", color: c.accent }}>{v}</AppText> : <AppText selectable style={{ flex: 1 }}>{v}</AppText>}
                  {/* 編輯模式：每個欄位一顆小編輯鈕；系統自動算出來的欄位改不了＝灰色，點了說明原因（不能用的保持顯示、灰色）。 */}
                  {editing ? <EditDot label={`修改${k}`} off={!on} onPress={on ?? (() => flashText(fromSph.has(k) ? `「${k}」是從視頻號帶進來的，不能修改` : `「${k}」是系統自動算出來的，不能修改`))} /> : null}
                </View>
              ))}
              {lib ? (
                <>
                  {/* Keynote／Pages／Numbers（杜杜龍 2026-12-19 定案）：封面只有第一頁，內容要下載後用原本的 App 開。 */}
                  {lib.iwork ? <AppText tone="muted">這是 {lib.iwork} 檔案：這裡只顯示第一頁當封面，完整內容請按「下載」後用 {lib.iwork} 開啟。</AppText> : null}
                  <LibraryUses lib={lib} />
                  <Button variant="secondary" label={`回到${FM_NAME}`} icon="folder-open-outline" onPress={() => router.push("/files" as never)} fullWidth />
                </>
              ) : <Button variant="secondary" label={`開啟${data.ownerName}的儲存櫃`} icon="file-tray-full-outline" disabled={!data.canOpenLocker} onPress={() => router.push(lockerHref(it.ownerSub, linkToken) as never)} fullWidth />}
              {lib || data.canOpenLocker ? null : <AppText variant="caption" tone="muted" style={{ textAlign: "center" }}>{data.viaShare ? "這是單一檔案的分享連結，只能看這一個檔案。" : "這個儲存櫃沒有公開，只能看這一個檔案。"}</AppText>}
            </Card>
          )}
          </View>
        </>
      )}
      {sheet === "menu" ? (
        <BottomSheet onClose={() => setSheet(null)}>
          <AppText variant="headline">設定</AppText>
          {lib && lib.uses.length ? <SheetRow leading={<UniversityIcon size={22} color={c.accent} active />} title="誰看得到：跟著課程設定" subtitle={`依「${lib.uses[0].title}」的瀏覽權限`} onPress={lib.uses[0].href ? () => router.push(lib.uses[0].href as never) : undefined} /> : lib ? <SheetRow leading={lead(audIcon(lib.aud) as IconName)} title={`誰看得到：${audTitle(lib.aud)}`} onPress={() => openLib("aud")} /> : <SheetRow leading={lead(levelIcon(it.level))} title={`誰看得到：${LEVEL_TITLE(it.level)}`} onPress={() => setSheet("level")} />}
          <SheetRow leading={lead("create-outline")} title="重新命名" onPress={() => setSheet("rename")} />
          {lib ? <LibraryMenuRows lib={lib} isLink={it.kind === "link"} canUpload={lockerUploadSupported} open={openLib} onReplace={() => void pickNewVersion()} /> : <SheetRow leading={lead("folder-open-outline")} title="搬到資料夾" subtitle={data.folderName ? `目前在「${data.folderName}」` : "目前在最上層"} onPress={() => setSheet("move")} />}
          {/* AI 逐字稿的管理（啟用、取得聲音、重新辨識）：設定完成後瀏覽時不再顯示，要改從這裡進（杜杜龍 2026-12-17）。不能用的保持顯示、灰色。 */}
          <SheetRow leading={<Icon name="document-text-outline" size={22} color={trCan ? c.accent : c.textMuted} />} title="AI 逐字稿" subtitle={trCan ? undefined : data.isUploader || lib ? "只有影片、聲音檔、YouTube 影片可以轉逐字稿" : "只有上傳者本人可以設定"} disabled={!trCan} onPress={() => setSheet("tr")} />
          {/* AI 挑封面（杜杜龍 2026-12-21：雲頻道的影片也要能 5 選 1）：只有上傳的影片檔能挑；不能用的保持顯示、灰色。 */}
          <SheetRow leading={<Icon name="images-outline" size={22} color={it.kind === "video" ? c.accent : c.textMuted} />} title="AI 挑封面（5 選 1）" subtitle={it.kind === "video" ? undefined : "只有上傳的影片檔可以挑封面"} disabled={it.kind !== "video"} onPress={() => setSheet("cover")} />
          {/* 更換內容（杜杜龍 2026-12-17）：連結換網址、檔案換成另一個檔案；分享網址、留言、讚都不變。 */}
          {it.kind === "link" ? (
            <SheetRow leading={lead("swap-horizontal-outline")} title={ytId || gjId ? "更換影片連結" : "更換連結"} subtitle="分享網址、留言都不變" onPress={() => setSheet("url")} />
          ) : lib ? null : (
            <SheetRow leading={<Icon name="swap-horizontal-outline" size={22} color={lockerUploadSupported ? c.accent : c.textMuted} />} title="更換檔案" subtitle={lockerUploadSupported ? "分享網址、留言都不變" : "請用網頁版更換檔案"} disabled={!lockerUploadSupported} onPress={() => (setSheet(null), void swapFile())} />
          )}
          <SheetRow leading={lead("trash-outline", true)} title={lib ? "刪除（丟進回收桶）" : "刪除"} subtitle={lib ? "30 天內可以還原" : undefined} chevron={false} onPress={() => (setSheet(null), void del())} />
          {/* 所有上拉選單一致：底部固定「關閉」鈕。 */}
          <Button variant="cancel" label="關閉" onPress={() => setSheet(null)} fullWidth />
        </BottomSheet>
      ) : null}
      {sheet === "cover" ? (
        // 杜杜龍 2026-12-21：點縮圖先看大圖，關閉右邊的「儲存」才套用（有沒存的選擇時關閉／上一頁會先詢問）。
        <EditSheet title="AI 挑封面（5 選 1）" onClose={() => (setSheet(null), reload())}>
          <CoverAiPicker target={`item:${it.id}`} onChanged={reload} />
        </EditSheet>
      ) : null}
      {sheet === "tr" ? (
        <BottomSheet onClose={() => (setSheet(null), reload())}>
          <TranscriptCard itemId={it.id} name={it.name} manage="only" isUploader transcript={data.transcript ?? null} quota={data.transcribeQuota} durationSec={duration} fromAudio={!!ytId} />
        </BottomSheet>
      ) : null}
      {sheet === "srcSummary" ? <ParaSheet title="修改摘要" label="摘要" hint="這是從視頻號帶進來的說明。" done="已修改摘要" initial={data.sourceSummary ?? ""} onClose={() => setSheet(null)} onSave={async (v) => (await api("PUT", `/locker/items/${it.id}`, { sourceSummary: v }), reload())} /> : null}
      {sheet === "summary" ? <ParaSheet title="修改摘要" label="摘要" hint="只改文字，不會重新產生摘要。" done="已修改摘要" initial={data.transcriptSummary ?? ""} onClose={() => setSheet(null)} onSave={async (v) => (await api("POST", `/locker/items/${it.id}/transcript/summary`, { text: v }), reload())} /> : null}
      {readPdf ? isSvgItem(it) ? <SvgViewer url={resolveUrl(it.downloadUrl ?? it.url)} title={it.name} onClose={() => setReadPdf(false)} /> : isZipItem(it) ? <ZipViewer url={resolveUrl(it.downloadUrl ?? it.url)} title={it.name} onClose={() => setReadPdf(false)} /> : isOfficeItem(it) ? <OfficeViewer url={resolveUrl(it.downloadUrl ?? it.url)} title={it.name} onClose={() => setReadPdf(false)} /> : <PdfViewer url={resolveUrl(it.downloadUrl ?? it.url)} title={it.name} onClose={() => setReadPdf(false)} /> : null}
      {zoom ? <EdmLightbox uri={it.url} title={it.name} onClose={() => setZoom(false)} /> : null}
      {readText ? <TextViewSheet item={it} onClose={() => setReadText(false)} /> : null}
      {sheet === "tags" ? <ChannelTagSheet itemId={it.id} initial={(data.tags ?? []).map((t) => t.id)} onClose={() => setSheet(null)} onSaved={reload} /> : null}
      {lib ? <LibrarySheets data={data} lib={lib} sheet={libSheet} files={newFiles} onClose={() => (setLibSheet(null), setNewFiles(null))} reload={reload} /> : null}
      {sheet === "level" ? <LevelSheet name={it.name} level={it.level} ruleFrom={`item=${it.id}`} onClose={() => setSheet(null)} onPick={(l, rule) => (setSheet(null), void run(() => api("PUT", `/locker/items/${it.id}`, { level: l, rule }), reload, `已改成「${LEVEL_TITLE(l)}」`))} /> : null}
      {sheet === "url" ? <NameSheet title={ytId || gjId ? "更換影片連結" : "更換連結"} label="網址" initial={it.url ?? ""} max={2000} onClose={() => setSheet(null)} onSave={async (url) => (await api("POST", `/locker/items/${it.id}/replace`, { url }), flashText("已更換連結"), reload())} /> : null}
      {sheet === "rename" ? <NameSheet title="重新命名" label="名稱" initial={it.name} max={ITEM_MAX} onClose={() => setSheet(null)} onSave={async (name) => (await api("PUT", `/locker/items/${it.id}`, { name }), reload())} /> : null}
      {sheet === "move" ? <MoveSheet owner={it.ownerSub} current={it.folderId} onClose={() => setSheet(null)} onPick={(fid) => (setSheet(null), void api("PUT", `/locker/items/${it.id}`, { folderId: fid }).then(() => (flashText("已搬過去"), reload()), (e: Error) => flashText(e.message)))} /> : null}
    </Screen>
  );
}

/** 視頻號連結自動下載成影片（杜杜龍 2026-12-22）：下載中每 5 秒看一次，好了這一頁直接換成影片；沒成功寫明原因，能管理的人可以按「重新下載」。 */
function GrabCard({ it, canEdit, reload }: { it: LockerItem; canEdit: boolean; reload: () => void }) {
  const [busy, setBusy] = useState(false);
  const doing = it.grab === "doing";
  useEffect(() => {
    if (!doing) return;
    // 只問狀態（不算瀏覽次數），做完了才重新讀這一頁。
    const id = setInterval(() => void api<{ doing: boolean }>("GET", `/locker/items/${encodeURIComponent(it.id)}/grab`).then((r) => (r.doing ? undefined : reload()), () => undefined), 5000);
    return () => clearInterval(id);
  }, [doing, it.id, reload]);
  if (doing) return <NoticeBox text="正在把這支視頻號影片下載成 MP4，通常幾分鐘內完成；好了這一頁會自動換成影片，不用重新整理。" />;
  if (!canEdit) return null;
  const again = () => {
    setBusy(true);
    void api("POST", `/locker/items/${encodeURIComponent(it.id)}/grab`).then(reload, (e: Error) => flashText(e.message)).finally(() => setBusy(false));
  };
  return (
    <View style={{ gap: space.sm }}>
      <NoticeBox tone="warning" text={`影片沒有下載成功，先保留連結。原因：${it.grabNote || "請再試一次"}`} />
      <Button variant="secondary" label={busy ? "處理中…" : "重新下載"} icon="refresh-outline" disabled={busy} onPress={again} fullWidth />
    </View>
  );
}

/** 標籤列跟著預覽區一起變矮（杜杜龍 2026-12-17）：預覽區全開時 46 高，往上捲、預覽區縮到最小時 32 高，中間照捲動距離慢慢變。 */
function ShrinkTabs<T extends string>(p: { options: { key: T; label: string; off?: string }[]; value: T; onChange: (k: T) => void }) {
  const progress = useStageProgress();
  const height = useMemo(() => progress?.interpolate({ inputRange: [0, 1], outputRange: [46, 32] }), [progress]);
  return <SegmentTabs {...p} height={height} />;
}

/** 編輯模式每個欄位旁的小編輯鈕（和逐字稿段落同一個圖示）；off＝這個欄位改不了，灰色、點了說明原因。 */
function EditDot({ label, onPress, off }: { label: string; onPress: () => void; off?: boolean }) {
  const { c } = useTheme();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} hitSlop={10} onPress={onPress} style={({ pressed }) => ({ width: 32, height: 32, alignItems: "center", justifyContent: "center", opacity: pressed ? 0.5 : 1 })}>
      <Icon name="create-outline" size={20} color={off ? c.textMuted : c.accent} />
    </Pressable>
  );
}

/** 摘要卡片：AI 摘要、視頻號原始說明共用。 */
function SummaryCard({ title, text, onEdit }: { title?: string; text: string; onEdit?: () => void }) {
  const { c } = useTheme();
  return (
    <Card>
      {title ? <AppText variant="caption" tone="muted">{title}</AppText> : null}
      {/* 不顯示「AI 摘要」小標（杜杜龍 2026-12-17）；編輯模式的小編輯鈕在右上角。 */}
      {/* 文字繞著右上角的按鈕排（杜杜龍 2026-12-17）：按鈕靠右浮動、放在文字前面，前幾行讓開按鈕，下面的行排滿整個寬度（網頁用 float；App 版維持左右並排）。 */}
      <View style={Platform.OS === "web" ? ({ display: "block" } as object) : { flexDirection: "row-reverse", alignItems: "flex-start", gap: space.sm }}>
        <View style={Platform.OS === "web" ? ({ float: "right", marginLeft: space.sm, marginBottom: 2 } as object) : null}>
          {onEdit ? <EditDot label="修改摘要" onPress={onEdit} /> : (
            // 複製摘要（杜杜龍 2026-12-17）：右上角只放圖示、沒有文字，位置和逐字稿的分享鈕一樣。
            <Pressable accessibilityRole="button" accessibilityLabel="複製摘要" hitSlop={6} onPress={() => void Clipboard.setStringAsync(text).then(() => flashText("已複製摘要"), () => flashText("無法複製，請長按文字自行複製"))} style={({ pressed }) => ({ width: 44, height: 44, marginTop: -10, marginRight: -8, alignItems: "center", justifyContent: "center", opacity: pressed ? 0.5 : 1 })}>
              <Icon name="copy-outline" size={26} color={c.accent} />
            </Pressable>
          )}
        </View>
        <AppText selectable style={[{ lineHeight: TEXT_TIGHT }, Platform.OS === "web" ? null : { flex: 1 }]}>{text}</AppText>
      </View>
    </Card>
  );
}

/** 個人頻道檔案的貼標籤面板（和課程檔案下載同一個 BrandSheet）。 */
function ChannelTagSheet({ itemId, initial, onClose, onSaved }: { itemId: string; initial: string[]; onClose: () => void; onSaved: () => void }) {
  const home = useApi<FileHome>("/files/home");
  if (!home.data) return null;
  return <BrandSheet title="這個檔案貼哪些標籤？" sourceItem={itemId} brands={home.data.brands} initial={initial} hint="標籤用來分類，也會推薦給喜歡同類內容的人；誰看得到仍照你頻道的設定。" onClose={onClose} onSave={async (ids) => (await api("PUT", `/locker/items/${itemId}`, { brands: ids }), onSaved(), onClose())} />;
}
