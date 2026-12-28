/**
 * 一份清單的內容：主人和朋友看到的是同一頁（杜杜龍 2026-12-09 定的）。
 * 順序：名片 → 封面 → 名稱、副標題 → 內容。主人按「編輯」才會出現修改的東西（edit.tsx，用到才下載）。
 */
import { useEffect, useState } from "react";
import { View } from "react-native";
import { api, errorText, useApi } from "@kit/data";
import { go } from "@kit/layers";
import { TileLine } from "@kit/content";
import { useLayout, useRoom, useTheme } from "@kit/theme";
import { BottomSheet, Button, EmptyState, ErrorView, flashText, lazyPart, List, ListRow, Screen, shareIcon, SkeletonRows, Text, TopBarButton, undoBar, type UndoInfo } from "@kit/ui";
import { loginSay, useSession } from "@kit/session";
import type { ListHead, ListItem, ListPage } from "@shared/walk/list.ts";
import { NameCard } from "@/features/me/name-card.tsx";
import { ShareButton } from "@/features/share/share-button.tsx";
import { AddButton, freshLists } from "./add.tsx";
import { ListCoverView } from "./cover.tsx";
import { cameFrom } from "./from";

const Edit = lazyPart(() => import("./edit.tsx"));
export function ListView({ id, up }: { id: string; up: string }) {
  const url = `/lists/${id}`;
  const { sp } = useTheme();
  const { large } = useLayout();
  const cols = useRoom("wide") >= 900 ? 2 : 1;
  const { data: d, fail, reload } = useApi<ListPage>(url, { fresh: 10 });
  const [edit, setEdit] = useState(false);
  const [need, setNeed] = useState(false);
  // 被打開一次就算一次點閱（主人自己看不算，伺服器會分）。
  useEffect(() => void api("POST", `${url}/hit`, { ref: cameFrom() }).catch(() => undefined), [url]);
  if (!d)
    return (
      <Screen title="清單" up={up}>
        {fail ? <ErrorView fail={fail} onRetry={reload} /> : <SkeletonRows count={6} picture />}
      </Screen>
    );
  const { list, mine, by, items } = d;
  const share = list.path ? (
    <ShareButton title={list.title} url={list.path} onShare={mine ? () => void api("POST", `${url}/share`).catch(() => undefined) : undefined} />
  ) : (
    <TopBarButton icon={shareIcon()} label="分享" onPress={() => setNeed(true)} />
  );
  const cover = <ListCoverView cover={list.cover} w={large ? 520 : 390} radius={16} eager />;
  const words = (
    <View style={{ gap: sp(4) }}>
      <Text variant="display" role="heading" aria-level={1} lines={3}>
        {list.title}
      </Text>
      {list.sub ? <Text tone="muted">{list.sub}</Text> : null}
    </View>
  );
  const card = by ? <NameCard who={by} /> : null;
  return (
    <Screen
      title={mine ? "我的收藏" : "清單"}
      pageTitle={list.title}
      up={up}
      width="wide"
      onRefresh={reload}
      right={
        <>
          {mine ? <TopBarButton icon={edit ? "checkmark" : "create-outline"} label={edit ? "完成" : "編輯"} onPress={() => setEdit(!edit)} /> : null}
          {share}
        </>
      }
    >
      {edit ? (
        <Edit page={d} url={url} />
      ) : (
        <>
          {large ? (
            <View style={{ flexDirection: "row", gap: sp(24), alignItems: "center" }}>
              <View style={{ width: "44%" }}>{cover}</View>
              <View style={{ flex: 1, gap: sp(16) }}>
                {card}
                {words}
              </View>
            </View>
          ) : (
            <>
              {card}
              {cover}
              {words}
            </>
          )}
          {items.some((x) => x.tile && (x.kind === "lesson" || x.kind === "course")) ? <Button variant="secondary" icon="headset-outline" label="整份用聽的" href={`/listen?list=${d.list.id}`} /> : null}
          <List
            items={items}
            keyOf={(x) => x.id}
            columns={cols}
            gap={cols > 1 ? sp(12) : 0}
            rowHeight={86}
            empty={
              <EmptyState
                compact
                icon="ph-bookmark-simple-bold"
                title="這份清單還是空的"
                body={mine ? "在課程、教材、系列、中心或食譜按「收藏」，就能放進來。" : undefined}
                action={mine ? <Button label="去找課" icon="search" onPress={() => go("/find")} /> : undefined}
              />
            }
            render={(x) => <Row item={x} mine={mine} onOpen={() => void api("POST", `${url}/hit`, { item: x.id }).catch(() => undefined)} />}
          />
          {!mine && items.length ? <Copy url={url} /> : null}
        </>
      )}
      {need ? <NeedCode onClose={() => setNeed(false)} /> : null}
    </Screen>
  );
}
function Row({ item: { tile, note, kind, ref }, mine, onOpen }: { item: ListItem; mine: boolean; onOpen: () => void }) {
  if (!tile) return mine ? <ListRow icon="eye-off-outline" title="已下架的內容" subtitle="朋友看不到這一列；按「編輯」可以拿掉" /> : null;
  return <TileLine tile={tile} note={note} onPress={onOpen} action={mine ? undefined : <AddButton what={{ kind, id: ref, on: tile.on ?? undefined }} title={tile.title} />} />;
}
/** 朋友可以整份複製成自己的（放在最下面、低調）。 */
function Copy({ url }: { url: string }) {
  const { viewer } = useSession();
  const [busy, setBusy] = useState(false);
  const copy = async () => {
    setBusy(true);
    try {
      const r = await api<{ list: ListHead; undo: UndoInfo }>("POST", `${url}/copy`);
      await freshLists();
      undoBar(r.undo, freshLists);
      go(`/me/lists/${r.list.id}`);
    } catch (e) {
      flashText(errorText(e), "bad");
    } finally {
      setBusy(false);
    }
  };
  return (
    <View style={{ alignItems: "center" }}>
      <Button variant="ghost" icon="copy-outline" label="複製到我的收藏" loading={busy} disabled={!viewer} why={viewer ? undefined : loginSay("登入後就能複製")} onPress={() => void copy()} />
    </View>
  );
}
/** 分享的網址裡有會員編號，還沒填的先請他填（杜杜龍 2026-12-10）。 */
function NeedCode({ onClose }: { onClose: () => void }) {
  return (
    <BottomSheet title="分享前先填會員編號" onClose={onClose}>
      <Text>你的清單網址裡會用到安麗會員編號，填一次就好，之後都能直接分享。</Text>
      <Button label="去填會員編號" icon="create-outline" onPress={() => { onClose(); go("/me/settings/profile"); }} />
    </BottomSheet>
  );
}
