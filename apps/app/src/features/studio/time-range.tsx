/** 播放範圍：只播影片的某一段。長條兩邊的黃色把手可以拖；要很準就按「放大影格」（range-zoom，準到 0.1 秒），或先播，到了那一秒按「從這裡開始」「到這裡結束」。 */
import { useMemo, useRef, useState } from "react";
import { PanResponder, View } from "react-native";
import { useTheme } from "@kit/theme";
import { Button, Icon, Img } from "@kit/ui";
import { LIMITS, minutesOf } from "@shared/studio.ts";
import { clock } from "@shared/time.ts";
import { useDesk, useDoc } from "./desk.ts";
import { Group } from "./parts.tsx";
import { Peek } from "./peek";
import { RangeZoom } from "./range-zoom.tsx";
import { TimeField } from "./time-field.tsx";
import { fineClock, tenth } from "./zoom-line.ts";

export function TimeRange({ id }: { id: string }) {
  const desk = useDesk();
  const { sp } = useTheme();
  const l = useDoc((d) => d.lessons[id]);
  const m = desk.media.use((x) => (l?.media ? x[l.media] : undefined));
  const [play, setPlay] = useState(false);
  const [sec, setSec] = useState(0);
  const [found, setFound] = useState(0);
  const [zoom, setZoom] = useState(false);
  if (!l || !m) return null;
  const why = desk.whyLesson(id, "start");
  const long = m.seconds || found;
  const [from, to] = [l.start ?? 0, l.end ?? long];
  const put = (a: number, b: number) => {
    const start = a > 0 ? tenth(a) : null;
    const end = b > 0 && (!long || b < long) ? Math.min(LIMITS.seconds, tenth(b)) : null;
    desk.lesson(id, { start, end, minutes: minutesOf({ media: l.media, start, end, minutes: l.minutes }, long) }, `l:${id}.range`);
  };
  const cut = l.start !== null || l.end !== null;
  const hint = why ?? (cut ? `只播 ${fineClock(from)}～${to ? fineClock(to) : "最後"}${to ? `，共 ${clock(to - from)}` : ""}` : long ? `整支播完，${clock(long)}` : "整支播完");
  return (
    <Group title="播放範圍" hint={hint} right={cut && !why ? <Button size="small" variant="ghost" label="整支播" onPress={() => put(0, 0)} /> : null}>
      {long ? <Strip src={m.type === "youtube" ? `https://i.ytimg.com/vi/${m.ref}/` : null} poster={m.poster} long={long} from={from} to={to || long} now={play ? sec : null} off={!!why} onChange={(a, b) => put(Math.floor(a), Math.ceil(b))} /> : null}
      {why ? null : (
        <Button size="small" variant="secondary" icon="ph-magnifying-glass-bold" label={m.type === "audio" ? "放大來對時間" : "放大影格，對準開始和結束"} onPress={() => (setPlay(false), setZoom(true))} />
      )}
      {why ? null : play ? (
        <>
          <Peek media={m} at={from} onTime={setSec} onLong={setFound} />
          <View style={{ flexDirection: "row", gap: sp(8) }}>
            <View style={{ flex: 1 }}>
              <Button fullWidth size="small" variant="secondary" label={`從 ${clock(sec)} 開始`} onPress={() => put(Math.floor(sec), to > sec ? to : 0)} />
            </View>
            <View style={{ flex: 1 }}>
              <Button fullWidth size="small" variant="secondary" label={`到 ${clock(sec)} 結束`} disabled={sec <= from} onPress={() => put(from, Math.ceil(sec))} />
            </View>
          </View>
        </>
      ) : (
        <Button size="small" variant="secondary" icon="ph-play-fill" label="播來對時間" onPress={() => setPlay(true)} />
      )}
      {why ? null : (
        <View style={{ flexDirection: "row", gap: sp(12) }}>
          <TimeField label="開始" value={l.start} blank="最前面" max={long} onChange={(n) => put(n, to > n ? to : 0)} />
          <TimeField label="結束" value={l.end} blank="最後面" max={long} onChange={(n) => put(from < n ? from : 0, n)} />
        </View>
      )}
      {zoom ? <RangeZoom media={m} from={from} to={to} long={long} onPick={put} onClose={() => setZoom(false)} /> : null}
    </Group>
  );
}

/** 影片長條：YouTube 自己有四分之一、一半、四分之三的畫面，排成一條就看得出大概在哪裡。 */
function Strip({ src, poster, long, from, to, now, off, onChange }: { src: string | null; poster: string | null; long: number; from: number; to: number; now: number | null; off: boolean; onChange: (from: number, to: number) => void }) {
  const { c, sz } = useTheme();
  const [wide, setWide] = useState(1);
  const live = useRef({ wide, long, from, to, onChange, at: 0 });
  Object.assign(live.current, { wide, long, from, to, onChange });
  const [left, right] = useMemo(() => {
    const grip = (end: boolean) =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        onPanResponderTerminationRequest: () => false,
        onPanResponderGrant: () => void (live.current.at = end ? live.current.to : live.current.from),
        onPanResponderMove: (_, g) => {
          const s = live.current;
          // 手指往上下移開越遠，走得越慢：三小時的影片也對得準。
          const fine = 1 / (1 + Math.max(0, Math.abs(g.dy) - 30) / 40);
          const v = Math.min(s.long, Math.max(0, s.at + (g.dx / s.wide) * s.long * fine));
          if (end) s.onChange(s.from, Math.max(s.from + 1, v));
          else s.onChange(Math.min(s.to - 1, v), s.to);
        },
      }).panHandlers;
    return [grip(false), grip(true)];
  }, []);
  const pc = (n: number) => `${Math.min(100, Math.max(0, (n / long) * 100))}%` as const;
  const pics = src ? [1, 1, 2, 2, 3, 3].map((n) => `${src}hq${n}.jpg`) : poster ? [poster, poster, poster] : [];
  const grab = { touchAction: "none", cursor: "ew-resize", userSelect: "none" } as object;
  const bar = (key: "from" | "to", on: object) => (
    <View {...on} {...({ tabIndex: 0, onKeyDown: (e: { nativeEvent: { key?: string }; preventDefault?: () => void }) => {
      const by = e.nativeEvent.key === "ArrowLeft" ? -1 : e.nativeEvent.key === "ArrowRight" ? 1 : 0;
      if (!by) return;
      e.preventDefault?.();
      onChange(Math.max(0, key === "from" ? Math.min(to - 1, from + by) : from), key === "to" ? Math.max(from + 1, Math.min(long, to + by)) : to);
    } } as object)} role="slider" aria-label={key === "from" ? "開始的地方" : "結束的地方"} aria-valuetext={clock(key === "from" ? from : to)} style={[{ position: "absolute", top: -6, bottom: -6, left: pc(key === "from" ? from : to), width: 44, marginLeft: key === "from" ? -10 : -34, alignItems: key === "from" ? "flex-start" : "flex-end", justifyContent: "center", paddingHorizontal: 2 }, grab]}>
      <View style={{ width: 16, height: sz(50), borderRadius: 6, backgroundColor: c.gold, alignItems: "center", justifyContent: "center" }}>
        <Icon name={key === "from" ? "ph-caret-left-bold" : "ph-caret-right-bold"} size={12} color={c.goldText} />
      </View>
    </View>
  );
  return (
    <View onLayout={(e) => setWide(Math.max(1, e.nativeEvent.layout.width))} style={{ height: sz(50), marginHorizontal: 10 }}>
      <View style={{ position: "absolute", top: 0, right: 0, bottom: 0, left: 0, borderRadius: 8, overflow: "hidden", backgroundColor: c.surfaceMuted, flexDirection: "row" }}>
        {pics.map((p, i) => (
          <View key={i} style={{ flex: 1 }}>
            <Img src={p} w={60} fill fallback="none" />
          </View>
        ))}
        <View style={{ position: "absolute", top: 0, bottom: 0, left: 0, width: pc(from), backgroundColor: c.dim, opacity: 0.6 }} />
        <View style={{ position: "absolute", top: 0, bottom: 0, right: 0, left: pc(to), backgroundColor: c.dim, opacity: 0.6 }} />
        {now === null ? null : <View style={{ position: "absolute", top: 0, bottom: 0, left: pc(now), width: 3, marginLeft: -1, backgroundColor: c.onInk }} />}
      </View>
      <View style={{ pointerEvents: "none", position: "absolute", top: 0, bottom: 0, left: pc(from), right: `${100 - Math.min(100, (to / long) * 100)}%`, borderTopWidth: 3, borderBottomWidth: 3, borderColor: c.gold }} />
      {off ? null : (
        <>
          {bar("from", left)}
          {bar("to", right)}
        </>
      )}
    </View>
  );
}
