/** 聽課模式上半部：正在聽的這一筆。大照片、進度、五顆按鈕，下面是速度、定時關閉、看影片。 */
import { useLayoutEffect, useRef, type ReactNode } from "react";
import { type HostInstance, View } from "react-native";
import type { Heard } from "@shared/watch/listen.ts";
import { clock as clockText } from "@shared/time.ts";
import { go } from "@kit/layers";
import { useTheme } from "@kit/theme";
import { Button, Card, choiceSheet, Icon, IconButton, type IconName, Img, Pill, Press, Slider, Text } from "@kit/ui";
import { Ladybug } from "@kit/ui/ladybug";
import { useFace } from "@/shell/use-face.ts";
import { Blur, useClock } from "../player/controls.tsx";
import { spot } from "../player/look.ts";
import { sleep } from "../player/sleep.ts";
import { player, playing } from "../player/store.ts";
import { BadKeys } from "../player/tell.tsx";
import { isSound, RATES, type Track } from "../player/types.ts";
import { hearAt } from "./queue.ts";
import { darkSay } from "./start.ts";

const FILL = { position: "absolute", top: 0, right: 0, bottom: 0, left: 0 } as const;
export function NowPlaying({ h, last }: { h: Heard; last: boolean }) {
  const { c, sp, sz, simple, big } = useTheme();
  const n = playing.use();
  const mine = !!n.track?.listen && n.track.info?.lesson === h.tile.id;
  const track = mine ? n.track : null;
  const going = mine && n.phase === "playing";
  const busy = mine && n.on && (n.phase === "waiting" || n.phase === "loading");
  /** 瀏覽器只准先靜音播：按大按鈕就是開聲音。 */
  const hush = going && n.muted;
  const press = () => (!mine ? hearAt(h) : hush ? player.mute(false) : player.toggle());
  return (
    <Card gap={sp(14)} style={{ padding: sp(14) }}>
      <Stage h={h} track={track} going={going} />
      <View style={{ gap: 4 }}>
        <Text variant="headline" center lines={3}>
          {h.tile.title}
        </Text>
        <Text variant="callout" tone="muted" center lines={2}>
          {track?.sub || h.tile.sub}
        </Text>
        {h.dark ? (
          <View style={{ alignSelf: "center" }}>
            <Pill label={darkSay(h)} tone="success" icon="headset-outline" />
          </View>
        ) : null}
      </View>
      <Line h={h} on={mine} />
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: big ? "space-evenly" : "space-between", maxWidth: 420, width: "100%", alignSelf: "center" }}>
        {big ? null : <IconButton icon="play-skip-back" label="上一筆" size={28} color={c.text} disabled={!mine} onPress={player.last} />}
        <IconButton icon="ph-arrow-counter-clockwise" label="倒退 10 秒" size={32} color={c.text} disabled={!mine} onPress={() => player.skip(-10)} />
        <Press label={hush ? "開聲音" : going ? "暫停" : "播放"} sound={false} onPress={press} style={{ width: sz(76), height: sz(76), borderRadius: 99, backgroundColor: c.accent, alignItems: "center", justifyContent: "center", paddingLeft: going || busy ? 0 : 5 }}>
          {busy ? <Ladybug size={46} /> : <Icon name={hush ? "volume-mute" : going ? "pause" : "play"} size={38} color={c.textOnAccent} />}
        </Press>
        <IconButton icon="ph-arrow-clockwise" label="快轉 10 秒" size={32} color={c.text} disabled={!mine} onPress={() => player.skip(10)} />
        {big ? null : <IconButton icon="play-skip-forward" label="下一筆" size={28} color={c.text} disabled={!mine || last} onPress={player.next} />}
      </View>
      {/* 字放很大時一排放不下五顆：這兩顆另外一排，寫字比較好認。 */}
      {big ? (
        <View style={{ flexDirection: "row", gap: sp(8) }}>
          <Tool icon="play-skip-back" label="上一筆" onPress={player.last} />
          <Tool icon="play-skip-forward" label="下一筆" onPress={player.next} />
        </View>
      ) : null}
      {hush ? <Note icon="volume-mute-outline">手機先關掉了聲音，按上面的大按鈕打開</Note> : null}
      {mine && n.phase === "bad" ? (
        <View style={{ alignItems: "center", gap: sp(8) }}>
          <Text variant="callout" center>
            {n.bad?.text ?? "這一筆播不出來"}
          </Text>
          <BadKeys />
        </View>
      ) : null}
      <View style={{ flexDirection: "row", gap: sp(8) }}>
        <Speed />
        <Sleep />
        {simple ? null : <Tool icon="videocam-outline" label={!track?.info || !isSound(track.info.source) ? "看影片" : "課程頁"} onPress={() => watch(h, mine && n.on)} />}
      </View>
      {h.dark ? null : <Note icon="phone-portrait-outline">這一支還沒有聲音檔，手機關掉螢幕可能會停下來，請讓畫面亮著聽</Note>}
    </Card>
  );
}
/** 看影片：到課程頁，從聽到的這一秒接著看。 */
function watch(h: Heard, on: boolean): void {
  if (on) void player.openLesson(h.tile.id, { on: h.course }).catch(() => undefined);
  go(h.tile.path);
}

const NONE: readonly string[] = [];
/** 照片整張看得到，旁邊用同一張模糊的補滿，播放時慢慢呼吸。沒有聲音檔的 YouTube 不可以藏起來播：影片就放在這一格。 */
function Stage({ h, track, going }: { h: Heard; track: Track | null; going: boolean }) {
  const { simple } = useTheme();
  const box = useRef<HostInstance>(null);
  const see = !!track && !isSound(track.source);
  useLayoutEffect(() => {
    if (!see) return;
    const mine = { el: box.current, course: "listen", up: "/find", edit: null };
    spot.set(mine);
    return () => spot.set((s) => (s === mine ? null : s));
  }, [see]);
  const face = useFace(track?.faces ?? NONE);
  const src = face ?? h.tile.pic?.src ?? null;
  return (
    <View ref={box} collapsable={false} style={{ aspectRatio: simple ? 2 : 16 / 9, borderRadius: 14, overflow: "hidden", backgroundColor: "black" }}>
      <Blur src={src} />
      <View {...({ dataSet: { breathe: going ? "on" : "off" } } as object)} style={FILL}>
        <Img src={src} fill fit="contain" w={960} clear eager />
      </View>
    </View>
  );
}

function Line({ h, on }: { h: Heard; on: boolean }) {
  const { c } = useTheme();
  const x = useClock();
  const total = on && x.total ? x.total : h.tile.seconds;
  const now = on && x.total ? x.now : (total * Math.min(99, h.pct)) / 100;
  const seek = (r: number) => {
    const t = playing.get().track;
    if (on && t) player.seek(t.start + r * total);
  };
  const said = [clockText(now), total ? clockText(total) : ""];
  return (
    <View>
      <Slider value={total ? now / total : 0} buffered={on ? x.buffered : 0} onChange={seek} label="播放進度" valueText={total ? `${said[0]}，全部 ${said[1]}` : said[0]} color={c.accent} />
      <View style={{ flexDirection: "row", justifyContent: "space-between", marginTop: -4 }}>
        {said.map((s, i) => (
          <Text key={i} variant="caption" tone="muted" style={{ fontVariant: ["tabular-nums"] }}>
            {s}
          </Text>
        ))}
      </View>
    </View>
  );
}

function Speed() {
  const rate = playing.use((n) => n.rate);
  const pick = async () => {
    const x = await choiceSheet({ title: "播放速度", options: RATES.map((r) => ({ key: String(r), label: r === 1 ? "正常" : `${r} 倍`, selected: r === rate })) });
    if (x) player.rate(Number(x));
  };
  return <Tool icon="speedometer-outline" label={rate === 1 ? "速度" : `${rate} 倍`} say={`播放速度，現在 ${rate} 倍`} on={rate !== 1} onPress={() => void pick()} />;
}

const MINUTES = [15, 30, 45, 60, 90];
/** 定時關閉：睡前、開車聽到目的地。設好以後按鈕上寫幾點停，不用自己算還剩多久。 */
function Sleep() {
  const at = sleep.use();
  const pick = async () => {
    const x = await choiceSheet({
      title: "定時關閉",
      message: "時間到了就自動停下來，下次按播放會接著聽",
      options: [
        ...(at === null ? [] : [{ key: "off", label: "不要關閉，一直播下去", icon: "infinite-outline" as const }]),
        { key: "end", label: "這一筆播完就停", icon: "play-skip-forward-outline", selected: at === "end" },
        ...MINUTES.map((m) => ({ key: String(m), label: m === 60 ? "1 個小時後" : m === 90 ? "1 個半小時後" : `${m} 分鐘後`, icon: "moon-outline" as const })),
      ],
    });
    if (x) sleep.set(x === "off" ? null : x === "end" ? "end" : Date.now() + Number(x) * 60_000);
  };
  // 照手機自己的時間寫，人在國外也對得上。
  const label = at === null ? "定時關閉" : at === "end" ? "播完停" : `${new Date(at).toTimeString().slice(0, 5)} 停`;
  return <Tool icon={at === null ? "moon-outline" : "moon"} label={label} say={at === null ? "定時關閉" : `定時關閉，${label}`} on={at !== null} onPress={() => void pick()} />;
}

/** 圖示在上、字在下的按鈕，三顆一排。 */
function Tool({ icon, label, say, on, onPress }: { icon: IconName; label: string; say?: string; on?: boolean; onPress: () => void }) {
  const { c, sz } = useTheme();
  return (
    <Press label={say ?? label} aria-pressed={on} onPress={onPress} style={{ flex: 1, minHeight: sz(58), borderRadius: 12, borderWidth: 1, borderColor: on ? c.accent : c.border, backgroundColor: on ? c.accentSoft : c.surface, alignItems: "center", justifyContent: "center", gap: 2, paddingHorizontal: 4 }}>
      <Icon name={icon} size={24} color={c.accentText} />
      <Text variant="caption" bold tone="accent" lines={1}>
        {label}
      </Text>
    </Press>
  );
}
function Note({ icon, children }: { icon: IconName; children: ReactNode }) {
  const { c, sp } = useTheme();
  return (
    <View style={{ flexDirection: "row", gap: sp(8), alignItems: "center", backgroundColor: c.warningSoft, borderRadius: 12, padding: sp(10) }}>
      <Icon name={icon} size={22} color={c.warning} />
      <Text variant="callout" style={{ flex: 1 }}>
        {children}
      </Text>
    </View>
  );
}
