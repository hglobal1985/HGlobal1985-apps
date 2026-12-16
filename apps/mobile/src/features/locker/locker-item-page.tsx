import { sizeText } from "@/features/format";
import { router, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { Pressable, View } from "react-native";
import { LOCKER_KIND_LABEL, LOCKER_NAME, resolveUrl, type LockerItemPage } from "@/api/client";
import { CommentBoard } from "@/features/comments/comment-board";
import { EdmLightbox } from "@/features/courses/edm-viewer";
import { AddToListSheet } from "@/features/my-lists/add-to-list";
import { shareLink } from "@/lib/share";
import { useApi, useSession } from "@/state/session";
import { useTheme } from "@/theme/theme";
import { radius, space } from "@/theme/tokens";
import { AppText, Button, Card, EmptyState, Icon, LoadingView, Screen } from "@/ui";
import { flashText } from "@/ui/flash-notice";
import { HeaderSlotScreen } from "@/ui/header-slot";
import { SafeImage as Image } from "@/ui/safe-image";
import { VideoViewer } from "@/ui/video-viewer";
import { PersonCardBySub } from "@/features/people/person-card";
import { dateOnly, durationText, fileIcon, itemHref, itemShareHref, linkHost, lockerHref, openItemFile } from "./locker-util";

/**
 * Line儲存櫃的單一檔案頁（杜杜龍 2026-12-11）：每個檔案自己的永久分享網址 /f/編號（搬資料夾、改名都不會變），「我的最愛」裡的儲存櫃檔案也連到這裡。
 * 照片＝大圖（點了全螢幕）；影片＝預覽圖＋播放；連結＝開啟；其他檔案＝下載。下面有分享、加入清單、到這位會員的儲存櫃看更多。
 */
export function LockerItemScreen({ id, linkToken, shareToken }: { id: string; linkToken?: string; /** 單一檔案分享連結的分享碼（網址 ?t=…，杜杜龍 2026-12-16）。 */ shareToken?: string }) {
  const { c } = useTheme();
  const { member } = useSession();
  const { data, error, loading, reload } = useApi<LockerItemPage>(id ? `/locker/item/${encodeURIComponent(id)}?${[linkToken ? `k=${encodeURIComponent(linkToken)}` : "", shareToken ? `t=${encodeURIComponent(shareToken)}` : ""].filter(Boolean).join("&")}` : null);
  const [zoom, setZoom] = useState(false);
  const [play, setPlay] = useState(false);
  const [addList, setAddList] = useState(false);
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
  const it = data.item;
  // 靠分享碼進來的人再分享出去：沿用同一個分享碼，對方一樣看得到（杜杜龍 2026-12-16：拿到連結的人都可以看）。
  const href = data.viaShare && shareToken && !itemShareHref(it).includes("?t=") ? `${itemShareHref(it)}?t=${shareToken}` : itemShareHref(it);
  const share = () => void shareLink(it.name, href, [`${data.ownerName}的${LOCKER_NAME}`, data.folderName, it.name.replace(/\.txt$/i, "")]).then((r) => (r === "copied" ? flashText("已複製連結") : undefined), () => undefined);
  const ratio = it.width && it.height ? Math.min(1.6, Math.max(0.5, it.height / it.width)) : 0.66;
  return (
    <Screen>
      {head}
      {shareMode ? (
        <View style={{ flexDirection: "row", alignItems: "center", gap: space.xs, justifyContent: "center" }}>
          <Icon name="share-social-outline" size={18} color={c.accentText} />
          <AppText variant="callout" style={{ color: c.accentText, fontWeight: "700" }} numberOfLines={1}>
            {data.ownerName} 分享給你的檔案
          </AppText>
        </View>
      ) : null}
      <Card>
        {it.kind === "image" || it.kind === "video" ? (
          <Pressable accessibilityRole="button" accessibilityLabel={it.kind === "image" ? "看大圖" : "播放影片"} onPress={() => (it.kind === "image" ? setZoom(true) : setPlay(true))} style={{ width: "100%", aspectRatio: 1 / ratio, borderRadius: radius.md, overflow: "hidden", backgroundColor: c.surfaceMuted, alignItems: "center", justifyContent: "center" }}>
            {(it.kind === "image" ? it.url : it.thumbUrl) ? <Image source={{ uri: resolveUrl((it.kind === "image" ? it.url : it.thumbUrl)!) }} style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0 }} resizeMode="contain" accessibilityIgnoresInvertColors /> : null}
            {it.kind === "video" ? <Icon name="play-circle" size={72} color="#fff" /> : null}
          </Pressable>
        ) : (
          <View style={{ alignItems: "center", paddingVertical: space.lg }}>
            <Icon name={fileIcon(it)} size={64} color={c.accent} />
          </View>
        )}
        {/* 檔案名稱和下面兩行灰色小字同一個字級、同一個顏色（杜杜龍 2026-12-12）。 */}
        <AppText variant="callout" tone="muted">{it.name}</AppText>
        <AppText variant="callout" tone="muted">
          {[LOCKER_KIND_LABEL[it.kind], it.kind === "link" ? linkHost(it.url) : sizeText(it.bytes), durationText(it.durationSec), dateOnly(it.createdAt)].filter(Boolean).join("・")}
        </AppText>
        <AppText variant="callout" tone="muted">
          {data.ownerName}的{LOCKER_NAME}
          {data.folderName ? ` › ${data.folderName}` : ""}
        </AppText>
        {it.kind === "link" ? <Button label="開啟連結" icon="open-outline" onPress={() => openItemFile(it)} fullWidth /> : it.kind === "video" ? <Button label="播放影片" icon="play" onPress={() => setPlay(true)} fullWidth /> : it.kind === "file" ? <Button label="下載檔案" icon="download-outline" onPress={() => openItemFile(it)} fullWidth /> : null}
        <View style={{ flexDirection: "row", gap: space.sm }}>
          <View style={{ flex: 1 }}>
            <Button variant="secondary" label="分享" icon="share-outline" onPress={share} fullWidth />
          </View>
          <View style={{ flex: 1 }}>
            <Button variant="secondary" label="加入清單" icon="list-outline" onPress={() => (member ? setAddList(true) : flashText("登入後才能加入清單"))} fullWidth />
          </View>
        </View>
        {it.kind === "image" || it.kind === "video" ? <Button variant="ghost" label="下載" icon="download-outline" onPress={() => openItemFile(it)} fullWidth /> : null}
      </Card>
      {/* 分享者的個人資訊卡（杜杜龍 2026-12-16）：和「認識他」頁同一個模組 PersonCard，樣式永遠一致；點名字到他的「認識他」頁。 */}
      {shareMode ? (
        <Card>
          <AppText variant="caption" tone="muted" style={{ fontWeight: "700" }}>分享者</AppText>
          <PersonCardBySub sub={it.ownerSub} />
        </Card>
      ) : null}
      {/* 檔案留言板（杜杜龍 2026-12-12 選款式一：檔案卡下面直接接留言板）：看得到檔案的人就能留言（完全公開的檔案訪客也可以），每一則都通知上傳者。
          只靠分享連結看到的人不顯示留言板（留言屬於儲存櫃裡的討論，杜杜龍 2026-12-16）。 */}
      {data.viaShare ? null : <CommentBoard
        courseId={`locker-${it.id}`}
        focusId={typeof focus === "string" ? focus : undefined}
        board={{ list: `/locker/items/${encodeURIComponent(it.id)}/comments`, base: "/locker/comments", note: member?.sub === it.ownerSub ? "有人留言時會通知你" : `你的留言會通知上傳者 ${data.ownerName}`, modNote: "你可以管理這個儲存櫃" }}
      />}
      {/* 進不了整個儲存櫃的人（只拿到這個檔案的連結）：按鈕保持顯示、灰色（杜杜龍 2026-12-11）。 */}
      <Button variant="secondary" label={`看${data.ownerName}的其他檔案`} icon="file-tray-full-outline" disabled={!data.canOpenLocker} onPress={() => router.push(lockerHref(it.ownerSub, linkToken) as never)} fullWidth />
      {data.canOpenLocker ? null : (
        <AppText variant="caption" tone="muted" style={{ textAlign: "center" }}>
          {data.viaShare ? "這是單一檔案的分享連結，只能看這一個檔案。" : "這個儲存櫃沒有公開，只能看這一個檔案。"}
        </AppText>
      )}
      {zoom ? <EdmLightbox uri={it.url} title={it.name} onClose={() => setZoom(false)} /> : null}
      {play ? <VideoViewer uri={resolveUrl(it.url)} title={it.name} onClose={() => setPlay(false)} /> : null}
      {addList ? <AddToListSheet target={{ kind: "locker", ref: it.id }} title={it.name} onClose={() => setAddList(false)} /> : null}
    </Screen>
  );
}
