import { sizeText } from "@/features/format";
import { router } from "expo-router";
import { useState } from "react";
import { Pressable, View } from "react-native";
import { LOCKER_KIND_LABEL, LOCKER_NAME, resolveUrl, type LockerItemPage } from "@/api/client";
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
import { dateOnly, durationText, fileIcon, itemHref, itemShareHref, linkHost, lockerHref, openItemFile } from "./locker-util";

/**
 * Line儲存櫃的單一檔案頁（杜杜龍 2026-12-11）：每個檔案自己的永久分享網址 /f/編號（搬資料夾、改名都不會變），「我的清單」裡的儲存櫃檔案也連到這裡。
 * 照片＝大圖（點了全螢幕）；影片＝預覽圖＋播放；連結＝開啟；其他檔案＝下載。下面有分享、加入清單、到這位會員的儲存櫃看更多。
 */
export function LockerItemScreen({ id, linkToken }: { id: string; linkToken?: string }) {
  const { c } = useTheme();
  const { member } = useSession();
  const { data, error, loading, reload } = useApi<LockerItemPage>(id ? `/locker/item/${encodeURIComponent(id)}${linkToken ? `?k=${encodeURIComponent(linkToken)}` : ""}` : null);
  const [zoom, setZoom] = useState(false);
  const [play, setPlay] = useState(false);
  const [addList, setAddList] = useState(false);
  const head = <HeaderSlotScreen title={LOCKER_NAME} backTo="/finder" />;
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
  const share = () => void shareLink(it.name, itemShareHref(it), [`${data.ownerName}的${LOCKER_NAME}`, data.folderName, it.name.replace(/\.txt$/i, "")]).then((r) => (r === "copied" ? flashText("已複製連結") : undefined), () => undefined);
  const ratio = it.width && it.height ? Math.min(1.6, Math.max(0.5, it.height / it.width)) : 0.66;
  return (
    <Screen>
      {head}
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
        <AppText variant="title">{it.name}</AppText>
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
      {/* 進不了整個儲存櫃的人（只拿到這個檔案的連結）：按鈕保持顯示、灰色（杜杜龍 2026-12-11）。 */}
      <Button variant="secondary" label={`看${data.ownerName}的其他檔案`} icon="file-tray-full-outline" disabled={!data.canOpenLocker} onPress={() => router.push(lockerHref(it.ownerSub, linkToken) as never)} fullWidth />
      {data.canOpenLocker ? null : (
        <AppText variant="caption" tone="muted" style={{ textAlign: "center" }}>
          這個儲存櫃沒有公開，只能看這一個檔案。
        </AppText>
      )}
      {zoom ? <EdmLightbox uri={it.url} title={it.name} onClose={() => setZoom(false)} /> : null}
      {play ? <VideoViewer uri={resolveUrl(it.url)} title={it.name} onClose={() => setPlay(false)} /> : null}
      {addList ? <AddToListSheet target={{ kind: "locker", ref: it.id }} title={it.name} onClose={() => setAddList(false)} /> : null}
    </Screen>
  );
}
