/** 播放器外框（樣品 classic-course）：中間實心黑色的大按鈕、邊上一圈黃色進度，下面一條黃色進度，頭是一隻往前爬的小瓢蟲。 */
import type { ReactNode } from "react";
import { View } from "react-native";
import { useTheme } from "../../theme/theme.tsx";
import { through } from "../../theme/through.ts";
import { video } from "../../theme/tokens.ts";
import { Icon } from "../../ui/icon";
import { IconButton } from "../../ui/icon-button.tsx";
import { Ladybug } from "../../ui/ladybug";
import { Press } from "../../ui/press";
import { ProgressRing } from "../../ui/progress.tsx";
import { Slider } from "../../ui/slider";
import { Text } from "../../ui/text.tsx";
import { PLAY_SIZE, type PlayerFrameProps } from "../types.ts";

const FILL = { position: "absolute", top: 0, right: 0, bottom: 0, left: 0 } as const;
/** 上面、下面暗一點，白色的字和按鈕才看得清楚；中間不蓋住畫面。 */
const SHADE = { backgroundImage: "linear-gradient(rgba(0,0,0,.42), rgba(0,0,0,0) 32%, rgba(0,0,0,0) 52%, rgba(0,0,0,.72))" } as object;
const GLOW = { textShadow: "0px 1px 3px rgba(0,0,0,.6)" } as object;

export default function Player(p: PlayerFrameProps) {
  return <PlayerView {...p} />;
}
/** 別款佈景可以改的：wreath 停著的時候大按鈕外面那一圈（按不到）、fill 進度條的顏色。 */
export function PlayerView({ wreath, fill, children, progress, buffered, time, total, playing, waiting, idle, onToggle, onSeek, onSkip, lead, controls, showControls, hold, center }: PlayerFrameProps & { wreath?: ReactNode; fill?: string }) {
  const { c } = useTheme();
  const white = c.textOnAccent;
  return (
    <View style={[FILL, through]}>
      {children}
      {showControls ? (
        <View {...({ dataSet: { in: "fade" } } as object)} style={[FILL, { justifyContent: "space-between" }, through]}>
          <View style={[FILL, { pointerEvents: "none" }, SHADE]} />
          <View style={[{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 4, paddingTop: 2, minHeight: 48 }, through]}>
            <View style={{ flexShrink: 1 }}>{lead}</View>
            <View style={{ flexDirection: "row", alignItems: "center" }}>{controls}</View>
          </View>
          <View style={[{ paddingHorizontal: 14, paddingBottom: 2 }, through]}>
            <View style={{ flexDirection: "row", justifyContent: "space-between", pointerEvents: "none", marginBottom: -6 }}>
              <Text variant="tiny" fixed style={[{ color: white, fontSize: 13, fontVariant: ["tabular-nums"] }, GLOW]}>
                {time}
              </Text>
              <Text variant="tiny" fixed style={[{ color: white, fontSize: 13, fontVariant: ["tabular-nums"] }, GLOW]}>
                {total}
              </Text>
            </View>
            <Slider value={progress} buffered={buffered} onChange={onSeek} label="播放進度" valueText={total ? `${time}，全部 ${total}` : time} color={fill ?? c.gold} thumb={<View style={{ transform: [{ rotate: "90deg" }] }}><Ladybug size={28} still /></View>} onDark />
          </View>
        </View>
      ) : null}
      <View style={[FILL, { alignItems: "center", justifyContent: "center", flexDirection: "row", gap: 22 }, through]}>
        {center ? (
          center
        ) : waiting ? (
          <View style={{ pointerEvents: "none" }}>
            <Ladybug size={56} />
          </View>
        ) : showControls || hold ? (
          <>
            {onSkip && !idle && showControls ? <IconButton icon="ph-arrow-counter-clockwise" label="倒退 10 秒" color={white} size={30} onPress={() => onSkip(-10)} /> : null}
            <Press label={playing ? "暫停" : "播放"} onPress={onToggle} sound={false}>
              {playing ? null : wreath}
              <View style={{ borderRadius: 99, backgroundColor: video.black }}>
                <ProgressRing value={progress < 0.01 ? 0 : progress} size={PLAY_SIZE} stroke={4} color={c.gold} track="transparent">
                  <View style={{ paddingLeft: playing ? 0 : 5 }}>
                    <Icon name={playing ? "pause" : "play"} size={34} color={white} />
                  </View>
                </ProgressRing>
              </View>
            </Press>
            {onSkip && !idle && showControls ? <IconButton icon="ph-arrow-clockwise" label="快轉 10 秒" color={white} size={30} onPress={() => onSkip(10)} /> : null}
          </>
        ) : null}
      </View>
    </View>
  );
}
