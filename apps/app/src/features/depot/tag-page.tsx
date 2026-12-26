/** 一個標籤的檔案（/tag/短網址 或 /tag/編號）：可以訂閱，有新檔案會通知。 */
import { useState } from "react";
import { View } from "react-native";
import { useLocalSearchParams } from "expo-router";
import { useApi } from "@kit/data";
import { useStay } from "@kit/layers";
import { useViewer } from "@kit/session";
import { useTheme } from "@kit/theme";
import { Check, ErrorView, Field, Loading, Screen, shareIcon, Text, TopBarButton } from "@kit/ui";
import type { DepotFiles, DepotHome } from "@shared/depot.ts";
import { canPage } from "@shared/pages/index.ts";
import { KIND_WORD } from "../admin/files/part.ts";
import { TagPic } from "../admin/files/pics.tsx";
import { FollowButton } from "../find/follow.tsx";
import { useSettled } from "../find/settled.ts";
import { ShareSheet } from "../share/share-button.tsx";
import { usePut } from "./add-menu.tsx";
import { useFiles } from "./files.tsx";

type Tag = NonNullable<DepotFiles["tag"]>;
export default function TagRoute() {
  const { path } = useLocalSearchParams<{ path: string[] }>();
  return <TagPage tag={([] as string[]).concat(path ?? []).join("/")} />;
}
export function TagPage({ tag }: { tag: string }) {
  const { sp } = useTheme();
  const edit = canPage(useViewer(), "files");
  const folders = useApi<DepotHome>(edit ? "/depot" : null, { fresh: 60 }).data?.folders ?? [];
  const [text, setText] = useStay("q", "");
  const q = useSettled(text.trim(), 350);
  const shelf = useFiles({ tag, q: q || undefined }, { edit, folders });
  const [share, setShare] = useState(false);
  const t = shelf.first?.tag;
  const put = usePut({ folder: "", folders, tag: t?.no });
  if (!t)
    return (
      <Screen title="檔案" up="/files" width="wide">
        {shelf.fail ? <ErrorView fail={shelf.fail} onRetry={shelf.reload} /> : <Loading />}
      </Screen>
    );
  return (
    <Screen
      title={t.name}
      up="/files"
      width="wide"
      onRefresh={shelf.reload}
      footer={shelf.footer}
      right={
        <>
          <TopBarButton icon={shareIcon()} label="分享" onPress={() => setShare(true)} />
          {edit ? <TopBarButton icon="add" label="放東西進來" onPress={put.open} /> : null}
        </>
      }
    >
      <View style={{ flexDirection: "row", alignItems: "center", gap: sp(14) }}>
        <TagPic t={t} w={76} />
        <View style={{ flex: 1, minWidth: 0, gap: sp(2) }}>
          <Text role="heading" variant="title" lines={2}>
            {t.name}
          </Text>
          <Text tone="muted">{`${KIND_WORD[t.kind]}・${t.n} 個檔案`}</Text>
        </View>
        <FollowButton kind={t.sub.kind} id={t.sub.id} follow={t.follow} path={shelf.url} paint={(d: DepotFiles, follow) => ({ ...d, tag: d.tag && { ...d.tag, follow } })} />
      </View>
      <Field kind="search" icon="search" value={text} onChange={setText} placeholder={`在「${t.name}」裡面找`} clearable max={60} />
      {shelf.body}
      {share ? <TagShare t={t} onClose={() => setShare(false)} /> : null}
      {put.node}
    </Screen>
  );
}
/** 短網址好記，但是名稱可以改；印在紙上的用編號的，永遠不會變。 */
function TagShare({ t, onClose }: { t: Tag; onClose: () => void }) {
  const [forever, setForever] = useState(false);
  return (
    <ShareSheet title={`${t.name}的檔案（寰宇行動大學）`} url={forever ? `/tag/${t.no}` : t.path} onClose={onClose}>
      {t.slug ? <Check label="改用永久網址" sub="印在紙上、做成海報時用這個" value={forever} onChange={setForever} /> : null}
    </ShareSheet>
  );
}
