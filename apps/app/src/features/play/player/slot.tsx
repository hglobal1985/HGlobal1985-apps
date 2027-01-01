/**
 * 頁面最上面留給播放器的那一格（課程頁）。剛打開是課程的封面（沒有大按鈕、沒有時間），選了哪一堂才是那一堂的畫面和大按鈕（杜杜龍 2026-12-29）；
 * 按了以後，待在 App 最外層的播放器會剛好蓋在這一格上面（host.web.tsx）。
 */
import { type ReactNode, useLayoutEffect, useRef } from "react";
import { type HostInstance, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import type { Pic } from "@shared/content.ts";
import { clock as clockText } from "@shared/time.ts";
import type { ArtReel } from "@shared/walk/center.ts";
import { pressBack } from "@kit/layers";
import { SkinPart } from "@kit/skin";
import { PLAY_SIZE } from "@kit/skin/types.ts";
import { through, useLayout, useTheme } from "@kit/theme";
import { useVisible } from "@kit/theme/visible";
import { fromPic, Icon, IconButton, Img, Press, Text, TextCover } from "@kit/ui";
import { Reel } from "@/features/centers/reel.tsx";
import { needNow } from "@/shell/slots.ts";
import { EditCourse } from "../course/edit-key.tsx";
import { Blur, useClock } from "./controls.tsx";
import { spot } from "./look.ts";
import { stageHeight } from "./place.ts";
import { playing } from "./store.ts";

export type SlotProps = {
  /** 哪一門課的頁面。 */
  course: string;
  title: string;
  /** 這門課的名稱：沒有封面時寫在正中間；有大按鈕就寫在按鈕上面。 */
  name: string;
  up: string;
  edit: string | null;
  pic: Pic | null;
  /** 影片的比例；直的影片這一格會比較高。 */
  ratio: number | null;
  /** 按大按鈕要播的那一筆：編號、多長、看到第幾成。沒有可以播的是 null（只放封面）。 */
  ready: { lesson: string; seconds: number; pct: number } | null;
  onPlay: () => void;
  /** 海報有好幾張（或沒有影片、有活動照片）的課：還沒選哪一堂以前，封面、海報一起輪播，和中心封面同一套。 */
  reel?: ArtReel | null;
  /** 不能看：蓋上半透明的鎖、原因和按鈕。 */
  lock?: ReactNode;
  /** 剛打開、還沒選哪一堂：整張封面可以按，放大看海報（沒有海報就放大封面）。 */
  zoom?: { label: string; onPress: (at: number) => void } | null;
};

export function PlayerSlot({ course, title, name, up, edit, pic, ratio, ready, onPlay, reel, lock, zoom }: SlotProps) {
  const { c } = useTheme();
  const safe = useSafeAreaInsets();
  const { width } = useLayout();
  const { height: see } = useVisible();
  const box = useRef<HostInstance>(null);
  // 正在這一格播的影片比例，要等播放器真的讀到才知道。
  const now = playing.use((n) => (n.on && n.track?.place === course ? n.ratio : null));
  // 播放器已經蓋在上面：底下這一層按不到，報讀也不要再唸一次。
  const under = playing.use((n) => n.on && n.track?.place === course);
  useLayoutEffect(() => {
    const mine = { el: box.current, course, up, edit };
    spot.set(mine);
    needNow("player");
    return () => spot.set((s) => (s === mine ? null : s));
  }, [course, up, edit]);
  const tall = stageHeight(width, see, now ?? ratio);
  return (
    <View style={{ backgroundColor: "black", paddingTop: safe.top }}>
      <View ref={box} collapsable={false} style={{ [lock ? "minHeight" : "height"]: tall, overflow: "hidden", backgroundColor: "black" }}>
        <Blur src={pic?.src ?? null} />
        <Img {...fromPic(pic)} fill fit={pic?.rect ? "cover" : "contain"} w={Math.min(960, width)} eager clear fallback={<TextCover title={lock ? "" : name} w={Math.min(960, width)} h={220} side={44} {...(ready ? { top: 6, bottom: tall / 2 + PLAY_SIZE / 2 + 16 } : { top: 24, bottom: 24 })} />} />
        {reel && !lock && !ready ? (
          <View style={{ position: "absolute", top: 0, right: 0, left: 0 }}>
            <Reel shots={reel.shots} show={reel.show} ratio={Math.round((width / tall) * 100) / 100} w={Math.min(960, width)} lead label={`${name}的海報`} press={zoom?.label} onPress={zoom?.onPress} />
          </View>
        ) : null}
        {lock}
        {zoom && !lock && !ready ? <Zoom {...zoom} under={!!reel} /> : null}
        {ready && !lock ? (
          <Ready {...ready} under={under} title={title} onPlay={onPlay} lead={<IconButton icon="chevron-back" label="返回" color={c.textOnAccent} onPress={() => pressBack(up)} />} controls={edit ? <EditCourse href={edit} /> : null} />
        ) : (
          <View style={[{ position: "absolute", top: 2, left: 4, right: 4, flexDirection: "row", justifyContent: "space-between" }, through]}>
            <Round>
              <IconButton icon="chevron-back" label="返回" color={c.textOnAccent} onPress={() => pressBack(up)} />
            </Round>
            {edit ? <EditCourse href={edit} /> : null}
          </View>
        )}
      </View>
    </View>
  );
}
/** 蓋滿封面的按鈕，右下角一顆小膠囊告訴他可以按。放在返回、編輯的下面一層，不會擋住它們。under＝下面輪播的每一張自己可以按，這裡只畫膠囊。 */
function Zoom({ label, onPress, under }: NonNullable<SlotProps["zoom"]> & { under: boolean }) {
  const { c } = useTheme();
  const box = { position: "absolute", inset: 0, alignItems: "flex-end", justifyContent: "flex-end", padding: 10 } as const;
  const pill = (
      <View style={{ height: 32, flexDirection: "row", alignItems: "center", gap: 5, paddingHorizontal: 11, borderRadius: 99, backgroundColor: "rgba(0,0,0,.66)" }}>
        <Icon name="expand" size={16} fixed color={c.textOnAccent} />
        <Text bold fixed lines={1} style={{ fontSize: 14, lineHeight: 20, color: c.textOnAccent }}>
          {label}
        </Text>
      </View>
  );
  return under ? (
    <View aria-hidden style={[box, through]}>
      {pill}
    </View>
  ) : (
    <Press label={label} squeeze="none" onPress={() => onPress(0)} style={box}>
      {pill}
    </Press>
  );
}
/** 封面是淺色時，白色的箭頭也要看得到。 */
const Round = ({ children }: { children: ReactNode }) => <View style={{ borderRadius: 99, backgroundColor: "rgba(0,0,0,.35)" }}>{children}</View>;

/** 還沒按播放：大按鈕、上次看到哪裡。播放器準備好以後，時間換成真的。 */
function Ready({ lesson, seconds, pct, title, onPlay, lead, controls, under }: NonNullable<SlotProps["ready"]> & { under: boolean; title: string; onPlay: () => void; lead: ReactNode; controls: ReactNode }) {
  const mine = playing.use((n) => n.track?.key === `lesson:${lesson}`);
  const x = useClock();
  const total = mine && x.total ? x.total : seconds;
  const now = mine && x.total ? x.now : (seconds * Math.min(99, pct)) / 100;
  return (
    <View aria-hidden={under} style={[{ position: "absolute", inset: 0 }, through]}>
      <SkinPart part="player" title={title} progress={total ? now / total : 0} buffered={0} time={now >= 1 ? clockText(now) : ""} total={total ? clockText(total) : ""} playing={false} waiting={false} idle showControls onToggle={onPlay} onSeek={onPlay} lead={lead} controls={controls} />
    </View>
  );
}
