import { sizeText } from "@/features/format";
import { router, useLocalSearchParams } from "expo-router";
import { useMemo, useState } from "react";
import { Platform, View, useWindowDimensions } from "react-native";
import { LOCKER_KIND_LABEL, LOCKER_NAME, api, isLockerAudio, lockerYoutubeId, resolveUrl, type LockerItemPage } from "@/api/client";
import { CommentBoard } from "@/features/comments/comment-board";
import { confirmDanger } from "@/features/confirm";
import { EdmLightbox } from "@/features/courses/edm-viewer";
import { OfficeViewer, isOfficeItem } from "./office-view";
import { PdfViewer } from "./pdf-view";
import { SvgViewer, ZipViewer, isSvgItem, isZipItem } from "./file-view";
import { PageHeader } from "@/features/page-header";
import { PersonCardBySub } from "@/features/people/person-card";
import { useApi, useSession } from "@/state/session";
import { useTheme } from "@/theme/theme";
import { space } from "@/theme/tokens";
import { AppText, Button, Card, EmptyState, Icon, LoadingView, Screen, SheetRow, useStageProgress, type IconName } from "@/ui";
import { flashText } from "@/ui/flash-notice";
import { HeaderSlotScreen } from "@/ui/header-slot";
import { SegmentTabs } from "@/ui/segment-tabs";
import { TopBarButton } from "@/ui/top-bar";
import { ItemPreview, PREVIEW_RATIO } from "./item-preview";
import { useStageHeight } from "@/ui/stage-frame";
import { useLayout } from "@/theme/layout";
import { lockerTrack } from "./item-track";
import { ITEM_MAX, LEVEL_TITLE, LevelSheet, MoveSheet, NameSheet, levelIcon, run } from "./locker-sheets";
import { dateOnly, itemHref, itemShareHref, linkHost, lockerHref } from "./locker-util";
import { minSecText, useMediaDuration } from "./media-duration";
import { TextViewSheet, isTextItem } from "./text-sheet";
import { TranscriptCard } from "./transcript-card";

/**
 * Line儲存櫃的單一檔案頁（杜杜龍 2026-12-11）：每個檔案自己的永久分享網址 /f/編號（搬資料夾、改名都不會變），「我的最愛」裡的儲存櫃檔案也連到這裡。
 * 版面（杜杜龍 2026-12-17 定案，規則見 docs/rules/line-locker.md「檔案分享頁」）：
 * 上半部＝預覽區（ItemPreview，固定佔螢幕一半、不跟著捲動）；下半部往上捲＝檔名 → 分享者名片 → 四個分頁「留言｜摘要｜逐字稿｜資訊」→ 內容。
 * 上傳者的管理工具只在「編輯模式」出現（上方工具列右邊的「編輯／完成」）。
 */
export function LockerItemScreen({ id, linkToken, shareToken }: { id: string; linkToken?: string; /** 單一檔案分享連結的分享碼（網址 ?t=…，杜杜龍 2026-12-16）。 */ shareToken?: string }) {
  const { member } = useSession();
  const { data, error, loading, reload } = useApi<LockerItemPage>(id ? `/locker/item/${encodeURIComponent(id)}?${[linkToken ? `k=${encodeURIComponent(linkToken)}` : "", shareToken ? `t=${encodeURIComponent(shareToken)}` : ""].filter(Boolean).join("&")}` : null);
  // 從留言通知進來（/f/編號?focus=留言）：那一則淡綠底並捲到畫面中間。
  const { focus } = useLocalSearchParams<{ focus?: string }>();
  // 分享專用展示頁（杜杜龍 2026-12-16）：拿分享連結進來、或進不了整個儲存櫃的人＝只看這一個檔案，標題改「分享的檔案」，返回回首頁。
  const shareMode = !!data && (!!data.viaShare || !data.canOpenLocker);
  const head = <HeaderSlotScreen title={shareMode ? "分享的檔案" : LOCKER_NAME} backTo={shareMode ? "/" : "/finder"} />;
  if (error && !data)
    return (
      <Screen>
        {head}
        <EmptyState icon="lock-closed-outline" title="看不到這個檔案" body={error} />
        {member ? <Button variant="secondary" label="重新整理" icon="refresh-outline" onPress={reload} fullWidth /> : <Button label="登入" icon="log-in-outline" onPress={() => router.push({ pathname: "/me", params: { next: itemHref(id) } })} fullWidth />}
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
  const [sheet, setSheet] = useState<null | "level" | "rename" | "move">(null);
  const it = data.item;
  const ytId = lockerYoutubeId(it);
  const audio = isLockerAudio(it);
  const media = it.kind === "video" || audio;
  const duration = useMediaDuration(resolveUrl(it.url), it.durationSec, media);
  // 靠分享碼進來的人再分享出去：沿用同一個分享碼，對方一樣看得到（杜杜龍 2026-12-16：拿到連結的人都可以看）。
  const href = data.viaShare && shareToken && !itemShareHref(it).includes("?t=") ? `${itemShareHref(it)}?t=${shareToken}` : itemShareHref(it);
  // 全站播放器的播放軌（影片、聲音檔、YouTube 才有）：小視窗按「放大」回到這一頁時帶著原本的分享碼。
  const query = [linkToken ? `k=${encodeURIComponent(linkToken)}` : "", shareToken ? `t=${encodeURIComponent(shareToken)}` : ""].filter(Boolean).join("&");
  const track = useMemo(() => lockerTrack(data, `${itemHref(it.id)}${query ? `?${query}` : ""}`, query), [it.id, it.url, it.name, it.thumbUrl, data.ownerName, query]); // eslint-disable-line react-hooks/exhaustive-deps
  const canEdit = data.can.edit;
  const trText = data.transcript?.enabled ? (data.transcript.text ?? "") : "";
  // 四個分頁永遠都在；這個檔案用不到的分頁變灰，點了說明原因（杜杜龍 2026-12-11：不能用的保持顯示、灰色）。
  const tabs: { key: Tab; label: string; off?: string }[] = [
    { key: "comments", label: "留言", off: data.viaShare ? "用分享連結打開的頁面不開放留言" : undefined },
    { key: "summary", label: "摘要", off: data.transcriptSummary ? undefined : media || ytId ? "逐字稿完成後才會有 AI 摘要" : "只有影片、聲音檔才有 AI 摘要" },
    { key: "transcript", label: "逐字稿", off: trText ? undefined : media || ytId ? "這個檔案還沒有逐字稿" : "只有影片、聲音檔才有逐字稿" },
    { key: "info", label: "資訊" },
  ];
  const [picked, setPicked] = useState<Tab | null>(focus ? "comments" : null);
  const tab = picked && !tabs.find((t) => t.key === picked)?.off ? picked : tabs.find((t) => !t.off)!.key;
  const del = async () => {
    if (!(await confirmDanger("刪除這個檔案？", `「${it.name}」會從儲存櫃永久刪除，分享出去的連結也會失效，無法復原。`, "刪除"))) return;
    await run(() => api("DELETE", `/locker/items/${it.id}`), () => router.replace(lockerHref(it.ownerSub, linkToken) as never), "已刪除");
  };
  const lead = (n: IconName, danger = false) => <Icon name={n} size={22} color={danger ? c.danger : c.accent} />;
  const info: [string, string][] = [
    ["類型", ytId ? "YouTube 影片" : audio ? "聲音檔" : isTextItem(it) ? "純文字" : LOCKER_KIND_LABEL[it.kind]],
    ...(it.kind === "link" ? ([["來源", ytId ? "YouTube" : linkHost(it.url)]] as [string, string][]) : ([["大小", sizeText(it.bytes)]] as [string, string][])),
    ...(media || ytId ? ([["長度", minSecText(media ? duration : it.durationSec) || "—"]] as [string, string][]) : []),
    ["日期", dateOnly(it.createdAt)],
    ["位置", `${data.ownerName}的${LOCKER_NAME}${data.folderName ? ` › ${data.folderName}` : ""}`],
  ];
  return (
    <Screen stageCollapse={{ full: Math.max(stageMin, Math.round(winH * PREVIEW_RATIO)), min: stageMin }} stage={<ItemPreview data={data} track={track} onZoom={() => setZoom(true)} onReadText={() => setReadText(true)} onReadPdf={() => setReadPdf(true)} />} tight gap={space.md}>
      {/* 上方工具列右邊＝全站統一的「清單」「邀請」（PageHeader）；可以管理的人多一顆「編輯／完成」，編輯中不顯示清單與邀請（全站統一）。 */}
      <PageHeader
        title={shareMode ? "分享的檔案" : LOCKER_NAME}
        shareTitle={it.name}
        path={href}
        shareParts={[`${data.ownerName}的${LOCKER_NAME}`, data.folderName, it.name.replace(/\.txt$/i, "")]}
        addToList={{ kind: "locker", ref: it.id }}
        backTo={shareMode ? "/" : lockerHref(it.ownerSub, linkToken)}
        inviteFallback={data.uploaderInvite}
        editing={editing}
        extra={canEdit ? <TopBarButton label={editing ? "完成" : "編輯"} onPress={() => setEditing((x) => !x)} /> : undefined}
      />
      <AppText variant="headline" selectable>{it.name.replace(/\.txt$/i, "")}</AppText>
      {editing ? (
        <>
          {/* 編輯模式：上傳者的管理工具都在這裡（按了就生效；只有刪除要打字確認）。 */}
          <Card>
            <SheetRow leading={lead(levelIcon(it.level))} title={`誰看得到：${LEVEL_TITLE(it.level)}`} onPress={() => setSheet("level")} />
            <SheetRow leading={lead("create-outline")} title="重新命名" onPress={() => setSheet("rename")} />
            <SheetRow leading={lead("folder-open-outline")} title="搬到資料夾" subtitle={data.folderName ? `目前在「${data.folderName}」` : "目前在最上層"} onPress={() => setSheet("move")} />
            <SheetRow leading={lead("trash-outline", true)} title="刪除" chevron={false} onPress={() => void del()} />
          </Card>
          {media || ytId ? (
            <TranscriptCard itemId={it.id} name={it.name} editable isUploader={!!data.isUploader} transcript={data.transcript ?? null} quota={data.transcribeQuota} durationSec={duration} fromAudio={!!ytId} />
          ) : (
            <Card>
              <SheetRow leading={<Icon name="document-text-outline" size={22} color={c.textMuted} />} title="AI 逐字稿" subtitle="只有影片、聲音檔、YouTube 影片可以轉逐字稿" chevron={false} disabled onPress={() => undefined} />
            </Card>
          )}
        </>
      ) : (
        <>
          {/* 往上捲時固定的位置（杜杜龍 2026-12-17 再改）：縮小的預覽區下面，「名片卡＋分頁列」一起黏住不動（檔名捲走）。
              名片卡是分享頁專用的縮小版（高 50），點了到「認識他」頁，訪客也可以。 */}
          <View style={[{ zIndex: 4, gap: space.sm, backgroundColor: c.background, marginHorizontal: -gutter, paddingHorizontal: gutter, paddingVertical: space.sm, marginVertical: -space.sm }, Platform.OS === "web" ? ({ position: "sticky", top: stageMin } as object) : null]}>
            <PersonCardBySub sub={it.ownerSub} compact />
            <ShrinkTabs options={tabs} value={tab} onChange={setPicked} />
          </View>
          {/* 內容再短也撐到一個畫面高，才捲得到「分頁列黏住」的位置。 */}
          <View style={{ gap: space.md, minHeight: Math.max(0, winH - stageMin - 280) }}>
          {tab === "comments" ? (
            // 看得到檔案的人就能留言（完全公開的檔案訪客也可以），每一則都通知上傳者。
            <CommentBoard courseId={`locker-${it.id}`} focusId={focus} board={{ list: `/locker/items/${encodeURIComponent(it.id)}/comments`, base: "/locker/comments", note: member?.sub === it.ownerSub ? "有人留言時會通知你" : `你的留言會通知上傳者 ${data.ownerName}`, modNote: "你可以管理這個儲存櫃" }} />
          ) : tab === "summary" ? (
            <Card>
              <AppText variant="caption" tone="muted" style={{ fontWeight: "700" }}>AI 摘要</AppText>
              <AppText selectable style={{ lineHeight: 26 }}>{data.transcriptSummary}</AppText>
            </Card>
          ) : tab === "transcript" ? (
            <TranscriptCard itemId={it.id} name={it.name} isUploader={false} transcript={data.transcript ?? null} durationSec={duration} fromAudio={!!ytId} />
          ) : (
            <Card>
              {info.map(([k, v]) => (
                <View key={k} style={{ flexDirection: "row", gap: space.md }}>
                  <AppText tone="muted" style={{ width: 48 }}>{k}</AppText>
                  <AppText selectable style={{ flex: 1 }}>{v}</AppText>
                </View>
              ))}
              <Button variant="secondary" label={`開啟${data.ownerName}的儲存櫃`} icon="file-tray-full-outline" disabled={!data.canOpenLocker} onPress={() => router.push(lockerHref(it.ownerSub, linkToken) as never)} fullWidth />
              {data.canOpenLocker ? null : <AppText variant="caption" tone="muted" style={{ textAlign: "center" }}>{data.viaShare ? "這是單一檔案的分享連結，只能看這一個檔案。" : "這個儲存櫃沒有公開，只能看這一個檔案。"}</AppText>}
            </Card>
          )}
          </View>
        </>
      )}
      {readPdf ? isSvgItem(it) ? <SvgViewer url={resolveUrl(it.downloadUrl ?? it.url)} title={it.name} onClose={() => setReadPdf(false)} /> : isZipItem(it) ? <ZipViewer url={resolveUrl(it.downloadUrl ?? it.url)} title={it.name} onClose={() => setReadPdf(false)} /> : isOfficeItem(it) ? <OfficeViewer url={resolveUrl(it.downloadUrl ?? it.url)} title={it.name} onClose={() => setReadPdf(false)} /> : <PdfViewer url={resolveUrl(it.downloadUrl ?? it.url)} title={it.name} onClose={() => setReadPdf(false)} /> : null}
      {zoom ? <EdmLightbox uri={it.url} title={it.name} onClose={() => setZoom(false)} /> : null}
      {readText ? <TextViewSheet item={it} onClose={() => setReadText(false)} /> : null}
      {sheet === "level" ? <LevelSheet name={it.name} level={it.level} onClose={() => setSheet(null)} onPick={(l) => (setSheet(null), void run(() => api("PUT", `/locker/items/${it.id}`, { level: l }), reload, `已改成「${LEVEL_TITLE(l)}」`))} /> : null}
      {sheet === "rename" ? <NameSheet title="重新命名" label="名稱" initial={it.name} max={ITEM_MAX} onClose={() => setSheet(null)} onSave={async (name) => (await api("PUT", `/locker/items/${it.id}`, { name }), reload())} /> : null}
      {sheet === "move" ? <MoveSheet owner={it.ownerSub} current={it.folderId} onClose={() => setSheet(null)} onPick={(fid) => (setSheet(null), void api("PUT", `/locker/items/${it.id}`, { folderId: fid }).then(() => (flashText("已搬過去"), reload()), (e: Error) => flashText(e.message)))} /> : null}
    </Screen>
  );
}

/** 標籤列跟著預覽區一起變矮（杜杜龍 2026-12-17）：預覽區全開時 46 高，往上捲、預覽區縮到最小時 32 高，中間照捲動距離慢慢變。 */
function ShrinkTabs<T extends string>(p: { options: { key: T; label: string; off?: string }[]; value: T; onChange: (k: T) => void }) {
  const progress = useStageProgress();
  const height = useMemo(() => progress?.interpolate({ inputRange: [0, 1], outputRange: [46, 32] }), [progress]);
  return <SegmentTabs {...p} height={height} />;
}
