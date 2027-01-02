/**
 * 放大影格：把開始或結束的地方放大來對，準到 0.1 秒（杜杜龍 2026-12-30）。
 * 上面是影片停在那一刻的真畫面；下面的尺左右拖，中間那條線就是現在的位置；三段放大。看準了可以先聽五秒確認。
 * YouTube 不給一格一格的小圖，所以看上面的大畫面；我們主機的影片，尺上也有一格一格的畫面。
 */
import { type Dispatch, type SetStateAction, useMemo, useRef, useState } from "react";
import { PanResponder, View } from "react-native";
import { useTheme } from "@kit/theme";
import { BottomSheet, Button, Img, SegmentTabs, Text, useSheetDismiss } from "@kit/ui";
import type { MediaInfo } from "@shared/studio.ts";
import { frameUrl } from "./frame-url.ts";
import { Peek, type PeekHandle } from "./peek";
import { fineClock, tenth, ticksOf, ZOOMS } from "./zoom-line.ts";

type Side = "from" | "to";
type Span = Record<Side, number>;
type Props = { media: MediaInfo; from: number; to: number; long: number; /** 打開先對哪一邊；沒給就是開始。 */ first?: Side; onPick: (from: number, to: number) => void; onClose: () => void };
const TRY = 5;
export function RangeZoom({ media, from, to, long, first = "from", onPick, onClose }: Props) {
  const [at, setAt] = useState<Span>({ from, to: to || long });
  // 取消、用這個範圍固定在最下面：iPad 的 Safari 上面還有網址列和標籤頁，不固定就被擠出去，要往下滑才看得到。
  return (
    <BottomSheet title={media.type === "audio" ? "放大來對時間" : "放大影格"} closeLabel={false} onClose={onClose} footer={<Foot onUse={() => onPick(at.from, at.to)} />}>
      <Body media={media} long={long} first={first} at={at} setAt={setAt} />
    </BottomSheet>
  );
}
function Foot({ onUse }: { onUse: () => void }) {
  const { sp } = useTheme();
  const close = useSheetDismiss();
  return (
    <View style={{ flexDirection: "row", gap: sp(10) }}>
      <View style={{ flex: 1 }}>
        <Button fullWidth variant="cancel" label="取消" onPress={() => close()} />
      </View>
      <View style={{ flex: 1.6 }}>
        <Button fullWidth label="用這個範圍" onPress={() => close(onUse)} />
      </View>
    </View>
  );
}
function Body({ media, long: known, first, at, setAt }: { media: MediaInfo; long: number; first: Side; at: Span; setAt: Dispatch<SetStateAction<Span>> }) {
  const { sp, big } = useTheme();
  const box = useRef<PeekHandle>(null);
  const wait = useRef<ReturnType<typeof setTimeout>>(undefined);
  const [side, setSide] = useState<Side>(first);
  /** 影片從哪一秒打開：固定住，拖尺的時候換了它影片會整個重新載入。 */
  const [born] = useState(at[first]);
  const [long, setLong] = useState(known);
  const [wide, setWide] = useState<number>(60);
  /** 正在試聽：播到第幾秒停。 */
  const stop = useRef<number | null>(null);
  const [on, setOn] = useState(false);
  const sec = at[side];
  const halt = (back?: number) => {
    stop.current = null;
    setOn(false);
    box.current?.pause();
    if (back !== undefined) box.current?.seek(back);
  };
  const go = (n: number, soon = false) => {
    const v = tenth(side === "from" ? Math.min(Math.max(0, n), (at.to || long || Infinity) - 1) : Math.max(at.from + 1, long ? Math.min(long, n) : n));
    setAt({ ...at, [side]: v });
    if (stop.current !== null) halt();
    clearTimeout(wait.current);
    // 還在拖的時候不要每動一點就叫影片跳一次。
    if (soon) wait.current = setTimeout(() => box.current?.seek(v), 120);
    else box.current?.seek(v);
  };
  const turn = (s: Side) => {
    setSide(s);
    halt(at[s]);
  };
  const listen = () => {
    if (on) return halt(sec);
    // 開始：從這裡往後聽；結束：聽最後五秒，聽得到有沒有切到話。
    const start = side === "from" ? sec : Math.max(at.from, sec - TRY);
    stop.current = side === "from" ? sec + TRY : sec;
    setOn(true);
    box.current?.seek(start);
    box.current?.play();
  };
  const word = side === "from" ? "開始" : "結束";
  return (
    <View style={{ gap: sp(12) }}>
      <SegmentTabs options={[{ key: "from", label: `開始 ${fineClock(at.from)}` }, { key: "to", label: at.to ? `結束 ${fineClock(at.to)}` : "結束" }]} value={side} onChange={(k) => turn(k as Side)} />
      <Peek ref={box} still media={media} at={born} onTime={(n) => stop.current !== null && n >= stop.current && halt(sec)} onLong={(n) => (known ? undefined : (setLong(n), setAt((x) => (x.to ? x : { ...x, to: n }))))} />
      {/* 試聽放在時間旁邊，不另外佔一行：iPad 的 Safari 上放最下面會被擋住。 */}
      <View style={{ flexDirection: big ? "column" : "row", alignItems: big ? undefined : "center", gap: sp(10) }}>
        <View style={big ? undefined : { flex: 1 }}>
          <Text variant="title" center>
            {fineClock(sec)}
          </Text>
        </View>
        {media.type === "youtube" ? (
          <View style={big ? undefined : { flex: 1 }}>
            <Button fullWidth size="small" variant="secondary" icon={on ? "ph-stop-fill" : "ph-play-fill"} label={on ? "停下來" : side === "from" ? `從這裡聽 ${TRY} 秒` : `聽最後 ${TRY} 秒`} onPress={listen} />
          </View>
        ) : null}
      </View>
      <Ruler media={media} mid={sec} wide={wide} long={long} from={at.from} to={at.to || long} label={`${word}的地方`} onDrag={(n) => go(n, true)} onDrop={(n) => go(n)} />
      <SegmentTabs options={ZOOMS.map((z) => ({ key: String(z.sec), label: z.label }))} value={String(wide)} onChange={(k) => setWide(Number(k))} />
      <View style={{ flexDirection: "row", gap: sp(8) }}>
        {[-1, -0.1, 0.1, 1].map((n) => (
          <View key={n} style={{ flex: 1 }}>
            <Button fullWidth size="small" variant="secondary" label={`${n > 0 ? "+" : "−"}${Math.abs(n)} 秒`} onPress={() => go(sec + n)} />
          </View>
        ))}
      </View>
    </View>
  );
}

/** 一把放大的尺：中間固定一條線，拖的是尺。亮的是會播的那一段。 */
function Ruler({ media, mid, wide, long, from, to, label, onDrag, onDrop }: { media: MediaInfo; mid: number; wide: number; long: number; from: number; to: number; label: string; onDrag: (sec: number) => void; onDrop: (sec: number) => void }) {
  const { c, sz } = useTheme();
  const [w, setW] = useState(1);
  const live = useRef({ mid, wide, w, onDrag, onDrop, at: 0, now: 0 });
  Object.assign(live.current, { mid, wide, w, onDrag, onDrop });
  const pan = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        onPanResponderTerminationRequest: () => false,
        onPanResponderGrant: () => void (live.current.at = live.current.now = live.current.mid),
        onPanResponderMove: (_, g) => {
          const s = live.current;
          s.onDrag((s.now = s.at - (g.dx / s.w) * s.wide));
        },
        onPanResponderRelease: () => live.current.now !== live.current.at && live.current.onDrop(live.current.now),
      }).panHandlers,
    [],
  );
  const pc = (sec: number) => Math.min(100, Math.max(0, ((sec - mid) / wide + 0.5) * 100));
  const ticks = ticksOf(mid, wide, long);
  const step = ticks.length > 1 ? ticks[1]!.sec - ticks[0]!.sec : wide / 5;
  const key = (e: { nativeEvent: { key?: string }; preventDefault?: () => void }) => {
    const by = e.nativeEvent.key === "ArrowLeft" ? -0.1 : e.nativeEvent.key === "ArrowRight" ? 0.1 : 0;
    if (!by) return;
    e.preventDefault?.();
    onDrop(mid + by);
  };
  return (
    <View
      {...pan}
      {...({ tabIndex: 0, onKeyDown: key } as object)}
      role="slider"
      aria-label={label}
      aria-valuetext={fineClock(mid)}
      onLayout={(e) => setW(Math.max(1, e.nativeEvent.layout.width))}
      style={[{ height: sz(76), borderRadius: 12, overflow: "hidden", backgroundColor: c.surfaceMuted }, { touchAction: "none", cursor: "ew-resize", userSelect: "none" } as object]}
    >
      <View style={{ pointerEvents: "none", position: "absolute", top: 0, right: 0, bottom: 0, left: 0 }}>
        <View style={{ position: "absolute", top: 0, bottom: 0, left: `${pc(from)}%`, right: `${100 - pc(to || mid + wide)}%`, backgroundColor: c.accentSoft }} />
        {ticks.map((t) => {
          const pic = frameUrl(media, t.sec);
          return (
            <View key={t.sec} style={{ position: "absolute", top: 0, bottom: 0, left: `${t.at * 100}%`, width: `${(step / wide) * 100}%`, borderLeftWidth: 1, borderLeftColor: c.border }}>
              {pic ? <Img src={pic} w={90} fill fallback="none" /> : null}
              <Text variant="caption" fixed style={{ position: "absolute", left: 4, bottom: 3, fontSize: 11, lineHeight: 15, backgroundColor: c.surfaceMuted, borderRadius: 4, paddingHorizontal: 3 }}>
                {fineClock(t.sec)}
              </Text>
            </View>
          );
        })}
        <View style={{ position: "absolute", top: 0, bottom: 0, left: "50%", width: 3, marginLeft: -1.5, backgroundColor: c.danger }} />
      </View>
    </View>
  );
}
