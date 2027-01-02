/** 動態牆的一張卡片：大的（16:9，下面有主人和按鈕）、直的小格（標題疊在圖上）。點圖進檔案頁，點頭像看他是誰。 */
import { memo, useRef } from "react";
import { type HostInstance, View } from "react-native";
import { takeVoice } from "@kit/feel";
import { createStore } from "@kit/store";
import { useTheme } from "@kit/theme";
import { Avatar, BY_WORD, byWord, Icon, IconButton, Img, personHref, Press, shareIcon, Text } from "@kit/ui";
import { fileKind } from "@shared/links.ts";
import type { ChannelCard } from "@shared/locker.ts";
import { count } from "@shared/text.ts";
import { agoText, clock } from "@shared/time.ts";
import { AddButton } from "../lists/add.tsx";
import { filePath } from "../locker/core.ts";
import { useLiked } from "../social/like.ts";
import { fileIcon } from "../studio/pics.ts";
import { Preview } from "./preview";
import { live, useSeen } from "./seen";
import { tell } from "./tell.ts";

/** 有沒有聲音：打開過一次，接下來每一支都有聲音，直到自己關掉。 */
const loud = createStore(false);
let quiet: (() => void) | undefined;
function setLoud(on: boolean): void {
  quiet?.();
  quiet = on ? takeVoice("channel", () => setLoud(false)) : undefined;
  loud.set(on);
}
export type CardActs = { onLike: (x: ChannelCard, on: boolean) => void; onTalk: (x: ChannelCard) => void; onShare: (x: ChannelCard) => void };
const opened = (x: ChannelCard) => tell({ id: x.id, kind: "open" });

export const BigCard = memo(function BigCard({ card: x, w, acts }: { card: ChannelCard; w: number; acts: CardActs }) {
  const { c, sp } = useTheme();
  const box = useRef<HostInstance>(null);
  const plays = !!(x.play || x.ref);
  useSeen(box, x.id, plays);
  const on = live.use((id) => id === x.id);
  const sound = loud.use();
  const liked = useLiked("file", x.id, x.liked);
  return (
    <View ref={box} collapsable={false} style={{ flex: 1, minWidth: 0 }}>
      <Press squeeze="row" label={`${fileKind(x.kind).label}：${x.name}`} href={filePath(x.id)} onPress={() => opened(x)} style={{ borderRadius: 14, overflow: "hidden" }}>
        <Pic card={x} w={w} ratio={x.lock ? 16 / 5 : 16 / 9}>
          {on ? <Preview card={x} sound={sound} /> : null}
        </Pic>
      </Press>
      {x.seconds > 0 && !x.lock ? <Long sec={x.seconds} at={{ right: 8, top: (w * 9) / 16 - 32 }} /> : null}
      {on ? (
        <View style={{ position: "absolute", top: 6, right: 6, borderRadius: 99, backgroundColor: "rgba(0,0,0,.55)" }}>
          <IconButton icon={sound ? "volume-high" : "volume-mute"} label={sound ? "關聲音" : "開聲音"} color="white" onPress={() => setLoud(!sound)} />
        </View>
      ) : null}
      <View style={{ flexDirection: "row", gap: sp(9), paddingTop: sp(8) }}>
        <Avatar name={x.who.name} src={x.who.avatar} size={38} href={personHref(x.who)} />
        <Press squeeze="none" label={x.name} href={filePath(x.id)} onPress={() => opened(x)} style={{ flex: 1, minWidth: 0 }}>
          <Text bold lines={2} style={BY_WORD}>
            {byWord(x.name)}
          </Text>
          <Text variant="caption" tone="muted" lines={1}>
            {[x.who.name, agoText(x.at)].filter(Boolean).join("・")}
          </Text>
          {x.lock ? (
            <Text variant="caption" tone="warning">
              {x.lock}
            </Text>
          ) : null}
        </Press>
      </View>
      {x.lock ? null : (
        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "flex-end", gap: 2 }}>
        <Num icon={liked ? "thumbs-up" : "thumbs-up-outline"} n={x.likes} label={liked ? "收回讚" : "按讚"} on={liked} color={liked ? c.accentText : c.textMuted} onPress={() => acts.onLike(x, !liked)} />
        <Num icon="chatbubble-outline" n={x.comments} label="看留言" color={c.textMuted} onPress={() => acts.onTalk(x)} />
        <AddButton what={{ kind: "file", id: x.id }} title={x.name} />
        <IconButton icon={shareIcon()} label={`分享「${x.name}」`} onPress={() => acts.onShare(x)} />
        </View>
      )}
    </View>
  );
});
export const TallCard = memo(function TallCard({ card: x, w }: { card: ChannelCard; w: number }) {
  const box = useRef<HostInstance>(null);
  useSeen(box, x.id, false);
  return (
    <View ref={box} collapsable={false} style={{ flex: 1, minWidth: 0 }}>
      <Press squeeze="row" label={`${fileKind(x.kind).label}：${x.name}`} href={filePath(x.id)} onPress={() => opened(x)} style={{ borderRadius: 14, overflow: "hidden" }}>
        <Pic card={x} w={w} ratio={9 / 16} tall>
          <View style={{ position: "absolute", left: 0, right: 0, bottom: 0, padding: 10, paddingTop: 44, experimental_backgroundImage: "linear-gradient(to bottom, rgba(0,0,0,0), rgba(0,0,0,.78))" } as object}>
            <Text bold lines={2} style={[{ color: "white" }, BY_WORD]}>
              {byWord(x.name)}
            </Text>
            <Text variant="caption" lines={1} style={{ color: "white" }}>
              {x.who.name}
            </Text>
          </View>
          {x.seconds > 0 ? <Long sec={x.seconds} at={{ right: 8, top: 8 }} /> : null}
        </Pic>
      </Press>
    </View>
  );
});
/** 縮圖的一格：和其他區的「全部」一樣大小、一樣的字（find/gallery.tsx）；種類寫在照片上。 */
export const SmallCard = memo(function SmallCard({ card: x, w }: { card: ChannelCard; w: number }) {
  const { c, sp, look } = useTheme();
  const box = useRef<HostInstance>(null);
  useSeen(box, x.id, false);
  return (
    <View ref={box} collapsable={false} style={{ flex: 1, minWidth: 0 }}>
      <Press squeeze="row" label={`${fileKind(x.kind).label}：${x.name}`} href={filePath(x.id)} onPress={() => opened(x)} style={{ flex: 1, backgroundColor: c.surface, borderRadius: look.card.radius, borderWidth: look.card.line ? 1 : 0, borderColor: c.border, overflow: "hidden" }}>
        <Pic card={x} w={w} ratio={4 / 3} tall>
          {x.seconds > 0 && !x.lock ? <Long sec={x.seconds} at={{ right: 8, bottom: 8 }} /> : null}
        </Pic>
        <View style={{ padding: sp(w < 130 ? 7 : 10), gap: sp(4) }}>
          <Text bold variant={w < 130 ? "callout" : "body"} lines={2} style={BY_WORD}>
            {byWord(x.name)}
          </Text>
          <Text variant="caption" tone={x.lock ? "warning" : "muted"} lines={1}>
            {x.lock || x.who.name}
          </Text>
        </View>
      </Press>
    </View>
  );
});
export const SmallLine = memo(function SmallLine({ card: x }: { card: ChannelCard }) {
  const { c, sp, sz, tint } = useTheme();
  const box = useRef<HostInstance>(null);
  useSeen(box, x.id, false);
  const [icon, color] = fileIcon(x.kind);
  return (
    <View ref={box} collapsable={false} style={{ flex: 1, minWidth: 0 }}>
      <Press squeeze="row" label={`${fileKind(x.kind).label}：${x.name}`} href={filePath(x.id)} onPress={() => opened(x)} style={{ flex: 1, flexDirection: "row", alignItems: "center", gap: sp(8), minHeight: sp(70), padding: sp(6), borderRadius: 14, borderWidth: 1, borderColor: c.border, backgroundColor: c.surface }}>
        <Img src={x.image} w={sz(56)} ratio={1} radius={9} style={{ width: sz(56) }} fallback={<View style={{ width: sz(56), height: sz(56), alignItems: "center", justifyContent: "center", backgroundColor: c.surfaceMuted }}><Icon name={x.lock ? "lock-closed" : icon} size={26} color={x.lock ? c.textMuted : tint(color)} fixed /></View>} />
        <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
          <Text bold variant="callout" lines={2} style={BY_WORD}>
            {byWord(x.name)}
          </Text>
          <Text variant="tiny" tone={x.lock ? "warning" : "muted"} lines={1}>
            {x.lock || x.who.name}
          </Text>
        </View>
      </Press>
    </View>
  );
});
/** 大卡完整顯示（直的照片兩邊是霧掉的底圖），直的小格填滿。 */
function Pic({ card: x, w, ratio, tall, children }: { card: ChannelCard; w: number; ratio: number; tall?: boolean; children?: React.ReactNode }) {
  const { c, tint } = useTheme();
  const [icon, color] = fileIcon(x.kind);
  if (!x.image)
    return (
      <View style={{ aspectRatio: ratio, alignItems: "center", justifyContent: "center", gap: 6, backgroundColor: c.surfaceMuted, padding: 16 }}>
        <Icon name={x.lock ? "lock-closed" : icon} size={x.lock ? 34 : 52} color={x.lock ? c.textMuted : tint(color)} fixed />
        <Text tone="muted">{fileKind(x.kind).label}</Text>
        {children}
      </View>
    );
  const own = x.width && x.height ? x.width / x.height : 16 / 9;
  const whole = !tall && own < 1.2;
  return (
    <View style={{ aspectRatio: ratio, overflow: "hidden", backgroundColor: "black" }}>
      {whole ? <Img src={x.image} fill w={160} clear fallback="none" style={{ opacity: 0.55, transform: [{ scale: 1.2 }], filter: "blur(22px)" } as object} /> : null}
      <Img src={x.image} fill w={w} fit={whole ? "contain" : "cover"} clear={whole} alt={x.name} />
      {children}
    </View>
  );
}
const Long = ({ sec, at }: { sec: number; at: object }) => (
  <View style={[{ position: "absolute", borderRadius: 6, backgroundColor: "rgba(0,0,0,.72)", paddingHorizontal: 6, paddingVertical: 3, justifyContent: "center" }, at]}>
    <Text fixed="label" bold style={{ color: "white", fontSize: 12.5, lineHeight: 16 }}>
      {clock(sec)}
    </Text>
  </View>
);
function Num({ icon, n, label, on, color, onPress }: { icon: Parameters<typeof Icon>[0]["name"]; n: number; label: string; on?: boolean; color: string; onPress: () => void }) {
  return (
    <Press label={`${label}，現在 ${n}`} aria-pressed={on} onPress={onPress} style={{ flexDirection: "row", alignItems: "center", gap: 4, minHeight: 44, minWidth: 44, justifyContent: "center", paddingHorizontal: 8 }}>
      <Icon name={icon} size={21} color={color} fixed />
      {n ? (
        <Text fixed bold style={{ color, fontSize: 14, lineHeight: 19 }}>
          {count(n)}
        </Text>
      ) : null}
    </Press>
  );
}
