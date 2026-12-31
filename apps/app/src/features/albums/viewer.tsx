/**
 * 放大看照片（全站共用）：左右換張、縮圖檢視、照片資訊、存到手機、分享、喜歡、長按的功能表。短片直接播。
 * 工具列的順序照杜杜龍 2026-12-09 定案：左上角關閉，右邊縮圖檢視、資訊、下載、分享。
 */
import { type ReactNode, useEffect, useState } from "react";
import { View } from "react-native";
import { api, mutate, useApi } from "@kit/data";
import { go } from "@kit/layers";
import { useSession } from "@kit/session";
import { useTheme } from "@kit/theme";
import { askLogin, BottomSheet, flashFail, fullUrl, type HoldItem, IconButton, lazyPart, Lightbox, Menu, type MenuItem, saveImage, shareIcon, Text } from "@kit/ui";
import { count } from "@shared/text.ts";
import type { ShotInfo } from "@shared/walk/album.ts";
import { did } from "../achieve/did.ts";
import { player } from "../play/player/store.ts";
import { AddSheet } from "../lists/add.tsx";
import { ShareSheet } from "../share/share-button.tsx";

const Info = lazyPart(() => import("./info"));
const Forward = lazyPart(() => import("../chat/forward.tsx"));

export type ViewShot = { id: string; src: string; title: string; video?: string | null; /** 剛剛用多寬顯示它（先墊著，不會黑一下）。 */ w?: number; /** 這一張自己的網址（相簿裡的位置）；有給才能分享。 */ path?: string };
/** 不在相簿裡的照片（人物照）沒有編號：能放大、存、分享，沒有照片資訊、收藏、喜歡。 */
export type LooseShot = Omit<ViewShot, "id"> & { id?: string };
const inAlbum = (s: LooseShot): s is ViewShot => !!s.id;
export type PhotoViewerProps = {
  shots: readonly LooseShot[];
  start?: number;
  onClose: () => void;
  onIndex?: (i: number) => void;
  /** 有權限的人多出來的「⋯」（改日期、刪除）。 */
  more?: (shot: ViewShot) => (MenuItem | null | false)[];
  /** 下面「喜歡」左邊多放的東西（看重播）。 */
  under?: (shot: ViewShot) => ReactNode;
  /** 「縮圖檢視」打開哪一本相簿；"here"＝後面那一頁就是這一本，關掉就好。沒給就在原地排成一格一格。 */
  album?: string;
};
export default function PhotoViewer({ shots, start, onClose, onIndex, more, under, album }: PhotoViewerProps) {
  const [at, setAt] = useState(start ?? 0);
  const [open, setOpen] = useState<Open>(null);
  const { viewer } = useSession();
  const video = !!shots[at]?.video;
  // 全站同時只有一個在播：看短片時，正在播的課先停。
  useEffect(() => {
    if (video) player.pause();
  }, [video]);
  return (
    <Lightbox
      items={shots.map((s) => ({ url: s.src, caption: s.title, video: s.video, w: s.w }))}
      start={start}
      onClose={onClose}
      onIndex={(i) => {
        setAt(i);
        onIndex?.(i);
      }}
      onGrid={album === "here" ? onClose : album ? () => go(album) : undefined}
      menu={(_, i) => {
        const s = shots[i]!;
        const alone = s.path ? undefined : "這一張沒有自己的網址";
        return [
          { key: "save", label: "存到手機", icon: "download-outline", stay: true, act: () => save(s) },
          { key: "share", label: "分享", icon: shareIcon(), why: alone, act: () => setOpen("share") },
          { key: "send", label: "傳給好友", icon: "arrow-redo-outline", why: alone, act: () => (viewer ? setOpen("send") : void askLogin("登入後就能傳給好友")) },
          ...(s.id ? ([{ key: "list", label: "收藏", icon: "ph-bookmark-simple", act: () => setOpen("list") }, { key: "info", label: "照片資訊", icon: "information-circle-outline", act: () => setOpen("info") }] as const) : []),
          ...((inAlbum(s) && more?.(s)) || []).flatMap((x): HoldItem[] => (x ? [{ key: x.label, label: x.label, icon: x.icon ?? "ellipsis-horizontal", why: x.why, danger: x.danger, act: () => x.onPress?.() }] : [])),
        ];
      }}
      actions={(_, i) => (shots[i] ? <Tools key={shots[i].id ?? shots[i].src} shot={shots[i]} more={(inAlbum(shots[i]) && more?.(shots[i])) || []} open={open} setOpen={setOpen} /> : null)}
      foot={(_, i) =>
        shots[i] ? (
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            {inAlbum(shots[i]) ? under?.(shots[i]) : null}
            {inAlbum(shots[i]) ? <Like key={shots[i].id} id={shots[i].id} /> : null}
          </View>
        ) : null
      }
    />
  );
}
type Open = "info" | "share" | "send" | "list" | null;
function save(s: LooseShot): void {
  did("download_image");
  void saveImage(s.video ?? s.src, s.title);
}
/** 右上角那幾顆，和它們（長按的功能表也是）打開的小面板。 */
function Tools({ shot, more, open, setOpen }: { shot: LooseShot; more: (MenuItem | null | false)[]; open: Open; setOpen: (x: Open) => void }) {
  const { c } = useTheme();
  const { data } = useApi<ShotInfo>(shot.id ? `/photos/${shot.id}` : null);
  useEffect(() => {
    if (shot.id) void api("POST", "/view", { kind: "photo", id: shot.id }).catch(() => undefined);
  }, [shot.id]);
  const items = [shot.id ? { label: "收藏", icon: "ph-bookmark-simple" as const, onPress: () => setOpen("list") } : null, ...more].filter(Boolean);
  return (
    <View style={{ flexDirection: "row" }}>
      {shot.id ? <IconButton icon="information-circle-outline" label="照片資訊" color={c.textOnAccent} onPress={() => setOpen("info")} /> : null}
      <IconButton icon="download-outline" label="存到手機" color={c.textOnAccent} onPress={() => save(shot)} />
      {shot.path ? <IconButton icon={shareIcon()} label="分享" color={c.textOnAccent} onPress={() => setOpen("share")} /> : null}
      {items.length ? <Menu items={items} color={c.textOnAccent} /> : null}
      {open === "info" ? (
        <BottomSheet title="照片資訊" onClose={() => setOpen(null)}>
          <Info data={data} />
        </BottomSheet>
      ) : null}
      {open === "list" && shot.id ? <AddSheet what={{ kind: "photo", id: shot.id }} title={shot.title} onClose={() => setOpen(null)} /> : null}
      {open === "send" && shot.path ? <Forward items={[{ text: `${shot.title}\n${fullUrl(shot.path)}` }]} onClose={() => setOpen(null)} /> : null}
      {open === "share" && shot.path ? <ShareSheet title={shot.title} url={shot.path} onClose={() => setOpen(null)} /> : null}
    </View>
  );
}
function Like({ id }: { id: string }) {
  const { c } = useTheme();
  const { viewer } = useSession();
  const url = `/photos/${id}`;
  const { data } = useApi<ShotInfo>(url);
  const like = () => {
    if (!viewer) return void askLogin("登入後就能按喜歡");
    const on = !data?.liked;
    void mutate<ShotInfo, unknown>(url, (d) => ({ ...d, liked: on, likes: Math.max(0, d.likes + (on ? 1 : -1)) }), () => api("POST", "/like", { kind: "photo", id, on })).catch(flashFail);
  };
  return (
    <View style={{ flexDirection: "row", alignItems: "center" }}>
      {data?.likes ? <Text style={{ color: c.textOnAccent }}>{count(data.likes)}</Text> : null}
      <IconButton icon={data?.liked ? "heart" : "heart-outline"} label={data?.liked ? "取消喜歡" : "喜歡"} color={data?.liked ? c.danger : c.textOnAccent} onPress={like} />
    </View>
  );
}
