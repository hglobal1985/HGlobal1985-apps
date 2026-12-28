/**
 * 影片上面看得到的（課程頁上、鋪滿畫面時都用它）：封面、讀取中、控制列、播完接下一堂、播不出來的說明。
 * 影片本身在最下面一層，手指點不到，所以 YouTube 自己的按鈕不會被按到；它的標題、標誌都裁在畫面外（tube.ts）。
 * 它只有兩樣東西會露在正中間：剛開始播那 4 秒的暫停鈕、讀取中的白圈圈，各由我們黑色的按鈕、小瓢蟲蓋住。
 */
import { useEffect, useState } from "react";
import { View } from "react-native";
import { clock as clockText } from "@shared/time.ts";
import { openOutside, pressBack } from "@kit/layers";
import { SkinPart } from "@kit/skin";
import { createStore } from "@kit/store";
import { through, useTheme } from "@kit/theme";
import { video } from "@kit/theme/tokens.ts";
import { Button, Icon, IconButton, Img, Press, Text, TextCover } from "@kit/ui";
import { Ladybug } from "@kit/ui/ladybug";
import { goEdit } from "../course/edit.ts";
import { canHear, listenTo } from "../listen/start.ts";
import { cc, setCc } from "./captions.tsx";
import { canFloat, float } from "./float";
import { bars, spot, wide } from "./look.ts";
import { Mask } from "./mask.tsx";
import { clock, player, playing } from "./store.ts";
import { MARK_MS } from "./tube.ts";
import { isSound, isYt, RATES, type Track } from "./types.ts";
import { goWide, leaveWide } from "./wide";

const FILL = { position: "absolute", top: 0, right: 0, bottom: 0, left: 0 } as const;
const HIDE_MS = 2500;
/** 每碰一次控制列就重新算時間；播放中沒碰就收起來。 */
const touched = createStore(0);
export const poke = (): void => {
  bars.set(true);
  touched.set((n) => n + 1);
};

/** 這一筆現在第幾秒、全部多長（扣掉起點；直播沒有長度）。 */
export function useClock(): { now: number; total: number; ratio: number; buffered: number } {
  const x = clock.use();
  const start = playing.use((n) => n.track?.start ?? 0);
  const total = Math.max(0, x.end - start);
  const now = Math.max(0, x.time - start);
  return { now, total, ratio: total ? Math.min(1, now / total) : 0, buffered: total ? Math.max(0, x.buffered - start) / total : 0 };
}

export function Controls() {
  const n = playing.use();
  const full = wide.use((w) => w !== "no");
  const showing = bars.use();
  const n2 = touched.use();
  const { now, total, ratio, buffered } = useClock();
  const { track } = n;
  const going = n.phase === "playing";
  const yt = !!track && isYt(track.source);
  useEffect(() => {
    if (!showing || !going) return;
    const t = setTimeout(() => bars.set(false), yt ? MARK_MS : HIDE_MS); // 和正中間那一顆一起收
    return () => clearTimeout(t);
  }, [showing, going, yt, n2]);
  if (!track) return null;
  if (n.raw) return <Raw />;
  const sound = isSound(track.source);
  const cover = !n.moved || n.phase === "ended" || sound || (yt && n.phase === "bad");
  const busy = n.phase === "waiting" || n.phase === "loading";
  const stopped = n.phase === "bad" || n.phase === "ended";
  /** 瀏覽器只准先靜音播：整個畫面都是「點一下開聲音」，其他按鈕先不出來搶。 */
  const hush = n.muted && going;
  const press = () => {
    if (hush) player.mute(false);
    if (!hush && showing && going && !sound) bars.set(false);
    else poke();
  };
  return (
    <View style={FILL}>
      {cover ? <Cover track={track} /> : null}
      <Press sound={false} squeeze="none" label={hush ? "開聲音" : showing ? "收起控制鈕" : "顯示控制鈕"} onPress={press} style={FILL} />
      <SkinPart
        part="player"
        title={track.title}
        progress={ratio}
        buffered={buffered}
        time={n.live ? "直播中" : clockText(now)}
        total={n.live || !total ? "" : clockText(total)}
        playing={going}
        waiting={busy}
        idle={false}
        showControls={(showing || !going || sound) && !stopped && !hush}
        hold={n.mark && going && !hush}
        center={n.slow ? <Slow /> : busy && yt && n.moved ? <Mask busy /> : undefined}
        onToggle={() => (poke(), player.toggle())}
        onSeek={(r) => (poke(), player.seek(track.start + r * total))}
        onSkip={(by) => (poke(), player.skip(by))}
        lead={<Lead full={full} title={track.title} />}
        controls={<Tools track={track} full={full} rate={n.rate} />}
      />
      {n.phase === "bad" ? <Broken track={track} /> : n.soon ? <Next title={n.soon.title} left={n.soon.left} /> : n.phase === "ended" ? <Again /> : null}
      {hush ? <Quiet yt={yt} /> : null}
    </View>
  );
}

/** 左上角：在頁面上是返回，鋪滿畫面時是縮小。 */
function Lead({ full, title }: { full: boolean; title: string }) {
  const { c } = useTheme();
  const here = spot.use();
  if (!full) return <IconButton icon="chevron-back" label="返回" color={c.textOnAccent} onPress={() => pressBack(here?.up)} />;
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
      <IconButton icon="chevron-down" label="縮小" color={c.textOnAccent} onPress={leaveWide} />
      <Text variant="callout" bold lines={1} style={{ color: c.textOnAccent, flexShrink: 1 }}>
        {title}
      </Text>
    </View>
  );
}
/** 右上角：編輯、只聽聲音、字幕、倍速、全螢幕。倍速按了在旁邊排開，不另外跳出視窗（全螢幕時才看得到）；簡單畫面的倍速、只聽聲音在課程頁的「更多」裡。 */
function Tools({ track, full, rate }: { track: Track; full: boolean; rate: number }) {
  const { c, simple } = useTheme();
  const here = spot.use();
  const on = cc.use((x) => x.on);
  const [picking, setPicking] = useState(false);
  const white = c.textOnAccent;
  if (picking)
    return (
      <>
        {RATES.map((x) => (
          <Press key={x} label={`${x} 倍速`} onPress={() => (player.rate(x), setPicking(false), poke())} style={{ height: 36, minWidth: 40, paddingHorizontal: 6, borderRadius: 18, alignItems: "center", justifyContent: "center", backgroundColor: x === rate ? c.gold : "transparent" }}>
            <Text variant="tiny" fixed style={{ fontSize: 13, color: x === rate ? c.goldText : white }}>{`${x}x`}</Text>
          </Press>
        ))}
      </>
    );
  return (
    <>
      {here?.edit && !full ? <IconButton icon="create-outline" label="編輯這門課" color={white} onPress={() => goEdit(here.edit!)} /> : null}
      {track.info && !track.listen && !simple && canHear(track.info) ? <IconButton icon="headset-outline" label="只聽聲音，關掉螢幕也繼續" color={white} onPress={() => (leaveWide(), listenTo(track.info!.course, track.info!.lesson))} /> : null}
      {track.cues ? <IconButton icon={on ? "ph-closed-captioning-fill" : "ph-closed-captioning"} label={on ? "關掉字幕" : "打開字幕"} color={on ? c.gold : white} onPress={() => (setCc(!on), poke())} /> : null}
      {simple ? null : (
        <Press label={`倍速，現在 ${rate} 倍`} onPress={() => (setPicking(true), poke())} style={{ minWidth: 44, height: 48, alignItems: "center", justifyContent: "center" }}>
          <Text variant="callout" bold fixed style={{ color: white }}>{`${rate}x`}</Text>
        </Press>
      )}
      {!isSound(track.source) && !isYt(track.source) && canFloat() ? <IconButton icon="albums-outline" label="浮動小視窗，邊看邊做別的事" color={white} onPress={float} /> : null}
      {isSound(track.source) ? null : <IconButton icon={full ? "contract" : "expand"} label={full ? "離開全螢幕" : "全螢幕"} color={white} onPress={() => (full ? leaveWide() : goWide("mine"))} />}
    </>
  );
}

/** 還沒開始播、播完、只有聲音：放封面（只有聲音的優先放分享者的照片）。整張看得到，旁邊用同一張模糊的補滿。 */
export function Cover({ track }: { track: Track }) {
  const src = (isSound(track.source) ? track.faces[0] : null) ?? track.pic?.src ?? null;
  return (
    <View style={[FILL, { backgroundColor: "black", overflow: "hidden", pointerEvents: "none" }]}>
      <Blur src={src} />
      <Img src={src} fill fit="contain" w={960} clear eager fallback={<TextCover title="" w={390} h={220} />} />
    </View>
  );
}
export function Blur({ src }: { src: string | null }) {
  return src ? <Img src={src} fill w={160} fallback="none" clear style={{ opacity: 0.6, transform: [{ scale: 1.2 }], filter: "blur(24px)" } as object} /> : null;
}
/**
 * 等了很久還沒動。YouTube 播廣告時不會告訴我們，畫面又被封面和按鈕蓋著，「略過」按不到：請他打開原本的畫面。
 * 也可能只是網路慢、或 YouTube 要他先按同意，所以說「可能」；影片一動這一顆就不見。
 */
export function Slow({ open = () => player.raw(true) }: { open?: () => void }) {
  const { c } = useTheme();
  return (
    <Press label="可能在播廣告，看 YouTube 原本的畫面" onPress={open} style={{ maxWidth: "92%", minHeight: 60, borderRadius: 30, flexDirection: "row", alignItems: "center", gap: 10, paddingLeft: 14, paddingRight: 20, paddingVertical: 8, backgroundColor: video.black }}>
      <Ladybug size={34} />
      <Text bold lines={2} style={{ color: c.textOnAccent, flexShrink: 1 }}>
        可能在播廣告，點這裡看原本的畫面
      </Text>
    </Press>
  );
}
/** 正露著 YouTube 原本的畫面：我們的東西全部讓開，只留一顆回來的按鈕。影片一動會自己回來。 */
export function Raw({ back = () => player.raw(false) }: { back?: () => void }) {
  const { c } = useTheme();
  return (
    <View style={[FILL, through]}>
      <Press label="回到原來的播放器" onPress={back} style={{ position: "absolute", top: 8, right: 8, minHeight: 44, borderRadius: 22, flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 14, backgroundColor: video.black }}>
        <Icon name="close" size={20} color={c.textOnAccent} />
        <Text variant="callout" bold style={{ color: c.textOnAccent }}>
          收回
        </Text>
      </Press>
    </View>
  );
}

const Middle = ({ children }: { children: React.ReactNode }) => <View {...({ dataSet: { in: "fade" } } as object)} style={[FILL, { alignItems: "center", justifyContent: "center", gap: 10, padding: 16, backgroundColor: "rgba(0,0,0,.62)" }]}>{children}</View>;
/** 播完了，幾秒後自動接下一堂。 */
function Next({ title, left }: { title: string; left: number }) {
  const { c } = useTheme();
  return (
    <Middle>
      <Text variant="callout" style={{ color: c.textOnAccent }}>{`${left} 秒後接著播`}</Text>
      <Text variant="headline" lines={2} center style={{ color: c.textOnAccent }}>
        {title}
      </Text>
      <View style={{ flexDirection: "row", gap: 10 }}>
        <Button label="先不要" variant="secondary" onPress={player.stay} />
        <Button label="馬上播" icon="play" onPress={player.next} />
      </View>
    </Middle>
  );
}
function Again() {
  return (
    <Middle>
      <Button label="再看一次" icon="refresh" onPress={player.play} />
    </Middle>
  );
}
function Broken({ track }: { track: Track }) {
  const { c } = useTheme();
  const bad = playing.use((n) => n.bad);
  const yt = track.source.type === "yt" ? track.source.id : null;
  return (
    <Middle>
      <Text variant="callout" center style={{ color: c.textOnAccent }}>
        {bad?.text ?? "影片打不開，請再試一次"}
      </Text>
      <View style={{ flexDirection: "row", gap: 10 }}>
        {bad?.why === "embed" && yt ? <Button label="到 YouTube 看" icon="logo-youtube" onPress={() => openOutside(`https://www.youtube.com/watch?v=${yt}`)} /> : <Button label="再試一次" icon="refresh" onPress={player.play} />}
      </View>
    </Middle>
  );
}
/** 告訴大家點哪裡都可以開聲音（真的按的是整個畫面，看上面的 press）。YouTube 的要高一點，才蓋得住它自己的暫停鈕。 */
export function Quiet({ yt }: { yt: boolean }) {
  const { c } = useTheme();
  return (
    <View style={[FILL, { alignItems: "center", justifyContent: "center", pointerEvents: "none" }]}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8, height: yt ? 60 : 48, paddingHorizontal: 20, borderRadius: 30, backgroundColor: c.gold }}>
        <Icon name="volume-mute" size={24} color={c.goldText} />
        <Text bold style={{ color: c.goldText }}>
          點一下開聲音
        </Text>
      </View>
    </View>
  );
}
