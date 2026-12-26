/**
 * 照片牆：點了放大、長按開始複選、兩指打開或捏起來換一列幾張（選單裡也可以）。
 *   const wall = useWall({ shots, ratio, album: "here", more });
 *   <Screen footer={wall.footer}>{wall.view}</Screen>
 * also＝接在下面、另外有標題的一批（搜尋的「意思相近的」）；放大時左右滑、複選，兩批算在一起。
 */
import { useCallback, useState, type ReactNode } from "react";
import { View } from "react-native";
import { useRoom, useTheme } from "@kit/theme";
import { useLayer } from "@kit/layers";
import { kv } from "@kit/store";
import { Button, lazyPart, List, type MenuItem, saveImages, Section, Text, usePinch } from "@kit/ui";
import type { AlbumShot } from "@shared/walk/album.ts";
import { did } from "../achieve/did.ts";
import { Thumb } from "./parts.tsx";
import type { ViewShot } from "./viewer.tsx";

export const PhotoViewer = lazyPart(() => import("./viewer.tsx"));
/** 這張照片在哪一本相簿。 */
export const albumOf = (x: AlbumShot): string => x.path.split("/").slice(0, 4).join("/");
/** w＝縮圖用多寬顯示：放大時先墊著那一張。 */
export const viewShot = (x: AlbumShot, w: number): ViewShot => ({ id: x.id, src: x.pic.src, title: [x.title, x.on?.replaceAll("-", "/")].filter(Boolean).join("　"), video: x.video, w, path: x.path });
const KEY = "album:size";
const NONE: readonly AlbumShot[] = [];
type WallProps = {
  shots: readonly AlbumShot[];
  ratio: number;
  /** 放大後按「縮圖檢視」：here＝就是這一頁；沒給＝打開那一張所在的相簿。 */
  album?: "here";
  /** 網址指到的那一張：一進來就放大。 */
  open?: string | null;
  more?: (() => void) | null;
  empty?: ReactNode;
  also?: { title: string; shots: readonly AlbumShot[] };
};
export function useWall({ shots: first, ratio, album, open, more, empty, also }: WallProps): { view: ReactNode; footer: ReactNode; tools: MenuItem[] } {
  const { sp } = useTheme();
  const room = useRoom("wide");
  const base = Math.max(3, Math.floor(room / sp(ratio < 1 ? 122 : 116)));
  // 比預設多幾張、少幾張；記在這台裝置。
  const [step, setStep] = useState(() => Number(kv.get(KEY)) || 0);
  const cols = Math.min(base + 3, Math.max(1, base + step));
  const resize = useCallback(
    (by: 1 | -1) =>
      setStep((old) => {
        const next = Math.min(3, Math.max(1 - base, old - by));
        kv.set(KEY, String(next));
        return next;
      }),
    [base],
  );
  const pinch = usePinch(resize);
  const next = also?.shots ?? NONE;
  const shots = next.length ? [...first, ...next] : first;
  // undefined＝還沒動過：網址有指到某一張就先放大那一張。
  const [zoom, setZoom] = useState<string | null>();
  const [picked, setPicked] = useState<ReadonlySet<string> | null>(null);
  useLayer(!!picked, () => setPicked(null));
  const toggle = (id: string) =>
    setPicked((old) => {
      const next = new Set(old);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  const at = shots.findIndex((x) => x.id === (zoom === undefined ? open : zoom));
  const chosen = picked ? shots.filter((x) => picked.has(x.id)) : [];
  const w = Math.round(room / cols);
  const wall = (items: readonly AlbumShot[], last: boolean) => (
    <List
      items={items}
      keyOf={(x) => x.id}
      columns={cols}
      gap={4}
      rowHeight={w / ratio}
      more={last ? more : undefined}
      empty={last ? empty : undefined}
      render={(x) => <Thumb x={x} w={w} ratio={ratio} picked={picked ? picked.has(x.id) : undefined} onPress={() => (picked ? toggle(x.id) : setZoom(x.id))} onLongPress={() => toggle(x.id)} />}
    />
  );
  const tools: MenuItem[] = [
    { label: "照片大一點", icon: "add-circle-outline", why: cols <= 1 ? "已經最大了" : undefined, onPress: () => resize(1) },
    { label: "照片小一點", icon: "remove-circle-outline", why: cols >= base + 3 ? "已經最小了" : undefined, onPress: () => resize(-1) },
    { label: "選好幾張來下載", sub: "也可以長按一張照片", icon: "checkmark-circle-outline", why: shots.length ? undefined : "這裡沒有照片", onPress: () => setPicked(new Set()) },
  ];
  return {
    tools,
    view: (
      <View {...pinch} style={{ gap: sp(14) }}>
        {first.length || !next.length ? wall(first, !next.length) : null}
        {also && next.length ? (
          <Section title={also.title} icon="ph-sparkle-fill" look="plain" gap={6}>
            {wall(next, true)}
          </Section>
        ) : null}
        {at >= 0 ? (
          <PhotoViewer
            shots={shots.map((x) => viewShot(x, w))}
            start={at}
            album={album ?? albumOf(shots[at]!)}
            onIndex={(i) => {
              setZoom(shots[i]!.id);
              if (i > shots.length - 8) more?.();
            }}
            onClose={() => setZoom(null)}
          />
        ) : null}
      </View>
    ),
    footer: picked ? (
      <View style={{ flexDirection: "row", alignItems: "center", gap: sp(8) }}>
        <Button size="small" variant="cancel" label="取消" onPress={() => setPicked(null)} />
        <Text center bold style={{ flex: 1 }}>{`已選 ${chosen.length} 張`}</Text>
        <Button size="small" variant="secondary" label={chosen.length === shots.length ? "全不選" : "全選"} onPress={() => setPicked(new Set(chosen.length === shots.length ? [] : shots.map((x) => x.id)))} />
        <Button
          size="small"
          icon="download-outline"
          label="下載"
          disabled={!chosen.length}
          onPress={() => {
            did("download_image");
            void saveImages(chosen.map((x) => ({ url: x.video ?? x.pic.src, name: x.title }))).then((ok) => ok && setPicked(null));
          }}
        />
      </View>
    ) : null,
  };
}
