/** 縮在角落的樣子。小圓球：分享者的照片轉圈圈，按一下展開成小視窗。小視窗：黃＝縮成圓球、綠＝回到那一頁、紅＝關掉，點畫面＝播放或暫停。 */
import { useEffect, useState } from "react";
import { View } from "react-native";
import { go } from "@kit/layers";
import { useTheme } from "@kit/theme";
import { video } from "@kit/theme/tokens.ts";
import { Icon, type IconName, Img, Press, ProgressRing } from "@kit/ui";
import { Ladybug } from "@kit/ui/ladybug";
import { Cover, useClock } from "./controls.tsx";
import { setSmall } from "./look.ts";
import { Mask, SMALL_MASK } from "./mask.tsx";
import { BALL, MINI_BAR, type Small } from "./place.ts";
import { player, playing } from "./store.ts";
import { isSound, isYt, type Track } from "./types.ts";

const FILL = { position: "absolute", top: 0, right: 0, bottom: 0, left: 0 } as const;
/** 三顆按鈕的顏色照 Mac 的視窗（杜杜龍 2026-11-24 指定）。 */
const DOTS: readonly { key: string; color: string; icon: IconName; label: string }[] = [
  { key: "ball", color: video.ball, icon: "remove", label: "縮成小圓球" },
  { key: "back", color: video.back, icon: "expand", label: "回到播放的那一頁" },
  { key: "close", color: video.close, icon: "close", label: "關掉" },
];

/** still＝剛縮小、剛拖完：這一下不算點到。 */
export function Mini({ kind, still }: { kind: Small; still: () => boolean }) {
  const n = playing.use();
  const { track } = n;
  if (!track) return null;
  const busy = n.phase === "waiting" || n.phase === "loading";
  const paused = !busy && n.phase !== "playing";
  const press = (act: () => void) => () => still() || act();
  if (kind === "ball")
    return (
      <Press label="展開成小視窗（按住可以拖）" squeeze="none" onPress={press(() => setSmall("mini"))} style={[FILL, { borderRadius: BALL / 2, overflow: "hidden", backgroundColor: "black" }]}>
        <Face track={track} going={!paused} />
        {paused || busy ? <Middle size={30} busy={busy} /> : null}
        <Round />
      </Press>
    );
  const act: Record<string, () => void> = { ball: () => setSmall("ball"), back: () => go(track.href), close: player.close };
  return (
    <View style={FILL}>
      <View style={{ height: MINI_BAR, flexDirection: "row", alignItems: "center", paddingLeft: 2, backgroundColor: video.strip }}>
        {DOTS.map((x) => (
          <Press key={x.key} label={x.label} onPress={press(act[x.key]!)} style={{ width: 42, height: MINI_BAR, alignItems: "center", justifyContent: "center" }}>
            <View style={{ width: 26, height: 26, borderRadius: 13, backgroundColor: x.color, alignItems: "center", justifyContent: "center" }}>
              <Icon name={x.icon} size={15} color="rgba(0,0,0,.65)" fixed />
            </View>
          </Press>
        ))}
      </View>
      <Press label={paused ? "播放（按住可以拖）" : "暫停（按住可以拖）"} squeeze="none" sound={false} onPress={press(player.toggle)} style={{ flex: 1 }}>
        {isSound(track.source) || !n.moved ? <Cover track={track} /> : null}
        {isYt(track.source) && n.moved && (busy || (n.mark && !paused)) ? (
          <View style={[FILL, { alignItems: "center", justifyContent: "center" }]}>
            <Mask size={SMALL_MASK} busy={busy} />
          </View>
        ) : paused || busy ? (
          <Middle size={40} busy={busy} />
        ) : null}
      </Press>
    </View>
  );
}
function Middle({ size, busy }: { size: number; busy: boolean }) {
  const { c } = useTheme();
  return (
    <View style={[FILL, { alignItems: "center", justifyContent: "center", backgroundColor: "rgba(0,0,0,.35)", pointerEvents: "none" }]}>
      {busy ? <Ladybug size={size} /> : <Icon name="play" size={size} color={c.textOnAccent} fixed />}
    </View>
  );
}
/** 圓球外圈：看到哪裡。 */
function Round() {
  const { c } = useTheme();
  const { ratio } = useClock();
  return (
    <View style={[FILL, { pointerEvents: "none" }]}>
      <ProgressRing value={ratio} size={BALL} stroke={4} color={c.gold} />
    </View>
  );
}
const TURN_MS = 4000;
/** 圓球裡面：分享者的照片輪流；沒有照片放封面。播放時慢慢轉圈。 */
function Face({ track, going }: { track: Track; going: boolean }) {
  const list = track.faces.length ? track.faces : track.pic ? [track.pic.src] : [];
  const [i, setI] = useState(0);
  useEffect(() => {
    if (list.length < 2 || !going) return;
    const t = setTimeout(() => setI(i + 1), TURN_MS);
    return () => clearTimeout(t);
  }, [list.length, going, i]);
  const src = list[i % (list.length || 1)] ?? null;
  return (
    <View {...({ dataSet: { spin: going ? "on" : "off" } } as object)} style={FILL}>
      <Img src={src} fill w={160} eager />
    </View>
  );
}
