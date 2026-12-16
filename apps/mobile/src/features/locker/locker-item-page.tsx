import { sizeText } from "@/features/format";
import { router, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { Pressable, View } from "react-native";
import { LOCKER_KIND_LABEL, LOCKER_NAME, lockerYoutubeId, resolveUrl, youtubeThumbUrl, type LockerItemPage } from "@/api/client";
import { CommentBoard } from "@/features/comments/comment-board";
import { EdmLightbox } from "@/features/courses/edm-viewer";
import { PageHeader } from "@/features/page-header";
import { useApi, useSession } from "@/state/session";
import { useTheme } from "@/theme/theme";
import { radius, space } from "@/theme/tokens";
import { AppText, Button, Card, EmptyState, Icon, LoadingView, Screen } from "@/ui";
import { HeaderSlotScreen } from "@/ui/header-slot";
import { SafeImage as Image } from "@/ui/safe-image";
import { VideoViewer } from "@/ui/video-viewer";
import { PersonCardBySub } from "@/features/people/person-card";
import { useMediaDuration, minSecText } from "./media-duration";
import { TranscriptCard } from "./transcript-card";
import { YouTubeViewer } from "./youtube-viewer";
import { useLockerCaptions } from "./use-locker-captions";
import { dateOnly, fileIcon, itemHref, itemShareHref, linkHost, lockerHref, openItemFile } from "./locker-util";

/**
 * Line儲存櫃的單一檔案頁（杜杜龍 2026-12-11）：每個檔案自己的永久分享網址 /f/編號（搬資料夾、改名都不會變），「我的最愛」裡的儲存櫃檔案也連到這裡。
 * 版面（杜杜龍 2026-12-16）：上方工具列右邊＝「清單」「邀請」（PageHeader）；最上面分享者名片＋「開啟某某的儲存櫃」；檔案卡（照片、影片、音檔＝播放＋下載同一列，只有上傳者能下載）；留言板。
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
  return <ItemBody data={data} linkToken={linkToken} shareToken={shareToken} shareMode={shareMode} focus={typeof focus === "string" ? focus : undefined} />;
}

/** 檔案頁內容（拆出來才能放「量影片長度」這類 hook）。 */
function ItemBody({ data, linkToken, shareToken, shareMode, focus }: { data: LockerItemPage; linkToken?: string; shareToken?: string; shareMode: boolean; focus?: string }) {
  const { c } = useTheme();
  const { member } = useSession();
  const [zoom, setZoom] = useState(false);
  const [play, setPlay] = useState(false);
  const it0 = data.item;
  const captions = useLockerCaptions(play ? it0.id : null, linkToken, shareToken); // CC 字幕：按播放才抓
  const duration = useMediaDuration(resolveUrl(it0.url), it0.durationSec, it0.kind === "video" || (it0.kind === "file" && it0.mime.startsWith("audio/")));
  const it = data.item;
  // 靠分享碼進來的人再分享出去：沿用同一個分享碼，對方一樣看得到（杜杜龍 2026-12-16：拿到連結的人都可以看）。
  const href = data.viaShare && shareToken && !itemShareHref(it).includes("?t=") ? `${itemShareHref(it)}?t=${shareToken}` : itemShareHref(it);
  const ratio = it.width && it.height ? Math.min(1.6, Math.max(0.5, it.height / it.width)) : 0.66;
  const audio = it.kind === "file" && it.mime.startsWith("audio/");
  const media = it.kind === "video" || audio;
  // YouTube 影片連結（杜杜龍 2026-12-16）：像影片一樣有縮圖，直接在站內播放。
  const ytId = lockerYoutubeId(it);
  // 只有上傳者本人可以下載照片、影片、音檔（杜杜龍 2026-12-16）；不能下載時按鈕照樣顯示、灰色。
  const canDownload = !!data.isUploader && !!(it.downloadUrl ?? it.url);
  return (
    <Screen>
      {/* 上方工具列右邊＝全站統一的「清單」「邀請」（PageHeader，杜杜龍 2026-12-16）：沒有自己邀請碼的人（沒登入等），邀請網址沿用上傳者的邀請碼。 */}
      <PageHeader title={shareMode ? "分享的檔案" : LOCKER_NAME} shareTitle={it.name} path={href} shareParts={[`${data.ownerName}的${LOCKER_NAME}`, data.folderName, it.name.replace(/\.txt$/i, "")]} addToList={{ kind: "locker", ref: it.id }} backTo={shareMode ? "/" : lockerHref(it.ownerSub, linkToken)} inviteFallback={data.uploaderInvite} />
      {/* 最上面＝分享者的個人名片資訊卡（共用 PersonCard，點了到「認識他」頁看他填的資料，訪客也可以）＋「開啟某某的儲存櫃」（杜杜龍 2026-12-16）。 */}
      <Card>
        <AppText variant="caption" tone="muted" style={{ fontWeight: "700" }}>分享者</AppText>
        <PersonCardBySub sub={it.ownerSub} />
        <Button variant="secondary" label={`開啟${data.ownerName}的儲存櫃`} icon="file-tray-full-outline" disabled={!data.canOpenLocker} onPress={() => router.push(lockerHref(it.ownerSub, linkToken) as never)} fullWidth />
        {data.canOpenLocker ? null : (
          <AppText variant="caption" tone="muted" style={{ textAlign: "center" }}>
            {data.viaShare ? "這是單一檔案的分享連結，只能看這一個檔案。" : "這個儲存櫃沒有公開，只能看這一個檔案。"}
          </AppText>
        )}
      </Card>
      <Card>
        {ytId ? (
          <Pressable accessibilityRole="button" accessibilityLabel="播放影片" onPress={() => setPlay(true)} style={{ width: "100%", aspectRatio: 16 / 9, borderRadius: radius.md, overflow: "hidden", backgroundColor: "#000", alignItems: "center", justifyContent: "center" }}>
            <Image source={{ uri: youtubeThumbUrl(ytId) }} style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0 }} resizeMode="cover" accessibilityIgnoresInvertColors />
            <Icon name="play-circle" size={72} color="#fff" />
          </Pressable>
        ) : it.kind === "image" || it.kind === "video" ? (
          <Pressable accessibilityRole="button" accessibilityLabel={it.kind === "image" ? "看大圖" : "播放影片"} onPress={() => (it.kind === "image" ? setZoom(true) : setPlay(true))} style={{ width: "100%", aspectRatio: 1 / ratio, borderRadius: radius.md, overflow: "hidden", backgroundColor: c.surfaceMuted, alignItems: "center", justifyContent: "center" }}>
            {(it.kind === "image" ? it.url : it.thumbUrl) ? <Image source={{ uri: resolveUrl((it.kind === "image" ? it.url : it.thumbUrl)!) }} style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0 }} resizeMode="contain" accessibilityIgnoresInvertColors /> : null}
            {it.kind === "video" ? <Icon name="play-circle" size={72} color="#fff" /> : null}
          </Pressable>
        ) : (
          <View style={{ alignItems: "center", paddingVertical: space.lg }}>
            <Icon name={fileIcon(it)} size={64} color={c.accent} />
          </View>
        )}
        {/* 檔案名稱和下面兩行灰色小字同一個字級、同一個顏色（杜杜龍 2026-12-12）。影片、音檔在檔案大小旁邊同一列顯示長度（幾分幾秒）（杜杜龍 2026-12-16 改：大小和長度都要）。 */}
        <AppText variant="callout" tone="muted">{it.name}</AppText>
        <AppText variant="callout" tone="muted">
          {[ytId ? "YouTube 影片" : audio ? "音檔" : LOCKER_KIND_LABEL[it.kind], ytId ? "" : it.kind === "link" ? linkHost(it.url) : sizeText(it.bytes), media ? minSecText(duration) : ytId ? minSecText(it.durationSec) : "", dateOnly(it.createdAt)].filter(Boolean).join("・")}
        </AppText>
        <AppText variant="callout" tone="muted">
          {data.ownerName}的{LOCKER_NAME}
          {data.folderName ? ` › ${data.folderName}` : ""}
        </AppText>
        {/* AI 摘要（杜杜龍 2026-12-17）：逐字稿完成後自動寫的 200 字摘要，不用展開、看得到這一頁的人（含訪客）都看得到。 */}
        {data.transcriptSummary ? (
          <View style={{ gap: 2, borderLeftWidth: 3, borderLeftColor: c.accent, paddingLeft: space.sm }}>
            <AppText variant="caption" tone="muted" style={{ fontWeight: "700" }}>AI 摘要</AppText>
            <AppText selectable style={{ lineHeight: 24 }}>{data.transcriptSummary}</AppText>
          </View>
        ) : null}
        {ytId ? (
          // YouTube 影片：站內播放＋到 YouTube 開啟，同一列左右各半。
          <View style={{ flexDirection: "row", gap: space.sm }}>
            <View style={{ flex: 1 }}>
              <Button label="播放影片" icon="play" onPress={() => setPlay(true)} fullWidth />
            </View>
            <View style={{ flex: 1 }}>
              <Button label="到 YouTube" icon="logo-youtube" disabled={!data.isUploader} onPress={() => openItemFile(it)} fullWidth />
            </View>
          </View>
        ) : it.kind === "link" ? (
          <Button label="開啟連結" icon="open-outline" onPress={() => openItemFile(it)} fullWidth />
        ) : it.kind === "file" && !audio ? (
          <Button label="下載檔案" icon="download-outline" onPress={() => openItemFile(it)} fullWidth />
        ) : (
          // 照片、影片、音檔：播放（看大圖）和下載同一個樣式、強制同一列左右各半（杜杜龍 2026-12-16）。
          <View style={{ flexDirection: "row", gap: space.sm }}>
            <View style={{ flex: 1 }}>
              <Button label={it.kind === "image" ? "看大圖" : it.kind === "video" ? "播放影片" : "播放音檔"} icon={it.kind === "image" ? "expand-outline" : "play"} onPress={() => (it.kind === "image" ? setZoom(true) : setPlay(true))} fullWidth />
            </View>
            <View style={{ flex: 1 }}>
              <Button label="下載" icon="download-outline" disabled={!canDownload} onPress={() => openItemFile(it)} fullWidth />
            </View>
          </View>
        )}
        {/* 原始 YouTube 網址只有上傳者本人拿得到（杜杜龍 2026-12-16：設成私密的影片網址不可外流）；其他人按鈕照樣顯示、灰色。 */}
        {ytId && !data.isUploader ? <AppText variant="caption" tone="muted" style={{ textAlign: "center" }}>只有上傳者本人可以到 YouTube 開啟</AppText> : null}
        {it.kind === "file" && !audio ? null : it.kind === "link" || canDownload ? null : (
          <AppText variant="caption" tone="muted" style={{ textAlign: "center" }}>只有上傳者本人可以下載</AppText>
        )}
      </Card>
      {/* AI 逐字稿（杜杜龍 2026-12-16）：影片、音檔才有；上傳者可以開關，打開後看得到檔案的人都能展開閱讀、下載、分享。 */}
      {media || ytId ? <TranscriptCard itemId={it.id} name={it.name} isUploader={!!data.isUploader} transcript={data.transcript ?? null} quota={data.transcribeQuota} durationSec={duration} fromAudio={!!ytId} /> : null}
      {/* 檔案留言板（杜杜龍 2026-12-12 選款式一：檔案卡下面直接接留言板）：看得到檔案的人就能留言（完全公開的檔案訪客也可以），每一則都通知上傳者。
          只靠分享連結看到的人不顯示留言板（留言屬於儲存櫃裡的討論，杜杜龍 2026-12-16）。 */}
      {data.viaShare ? null : <CommentBoard
        courseId={`locker-${it.id}`}
        focusId={focus}
        board={{ list: `/locker/items/${encodeURIComponent(it.id)}/comments`, base: "/locker/comments", note: member?.sub === it.ownerSub ? "有人留言時會通知你" : `你的留言會通知上傳者 ${data.ownerName}`, modNote: "你可以管理這個儲存櫃" }}
      />}
      {zoom ? <EdmLightbox uri={it.url} title={it.name} onClose={() => setZoom(false)} /> : null}
      {play ? ytId ? <YouTubeViewer videoId={ytId} title={it.name} captions={captions} onClose={() => setPlay(false)} /> : <VideoViewer uri={resolveUrl(it.url)} title={it.name} captions={captions} onClose={() => setPlay(false)} /> : null}
    </Screen>
  );
}
