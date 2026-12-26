/**
 * 食譜文章裡的 YouTube：在文章中間原地播，跟著頁面一起捲（全站的播放器只能待在頁面最上面那一格，所以這裡自己放一個）。
 * 播放程式、時間軸、按鈕都和課程用同一份，YouTube 自己的標題、標誌一樣看不到。
 * 全螢幕、倍速交給全站的播放器：從同一秒接過去，縮小以後留在角落繼續播。
 */
import { usePathname } from "expo-router";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { View } from "react-native";
import { clock as clockText } from "@shared/time.ts";
import { SkinPart } from "@kit/skin";
import { useTheme } from "@kit/theme";
import { video } from "@kit/theme/tokens.ts";
import { Icon, IconButton, Img, Press, Text } from "@kit/ui";
import { Quiet, Raw, Slow } from "../play/player/controls.tsx";
import { Mask } from "../play/player/mask.tsx";
import { player } from "../play/player/store.ts";
import { filmBox, MARK_MS } from "../play/player/tube.ts";
import type { Bad, Engine, Phase, Report } from "../play/player/types.ts";
import { goWide } from "../play/player/wide";
import { youtube } from "../play/player/yt.web.ts";

const FILL = { position: "absolute", top: 0, right: 0, bottom: 0, left: 0 } as const;
type Now = { phase: Phase; moved: boolean; shape: number; time: number; end: number; ahead: number; live: boolean; muted: boolean; slow: boolean; raw: boolean; bad: Bad | null };
const START: Now = { phase: "waiting", moved: false, shape: 16 / 9, time: 0, end: 0, ahead: 0, live: false, muted: false, slow: false, raw: false, bad: null };

export function Tube({ id, title, pic }: { id: string; title: string; pic: string }) {
  const { c } = useTheme();
  const href = usePathname();
  const box = useRef<HTMLDivElement>(null);
  const eng = useRef<Engine | null>(null);
  const [n, setN] = useState(START);
  /** 每按一次、每次開始播都重新算：過了 MARK_MS，控制列和正中間那顆一起收（YouTube 的暫停鈕也剛好不見）。 */
  const [bars, setBars] = useState({ on: true, hold: true, n: 0 });
  const poke = (hold: boolean) => setBars((b) => ({ on: true, hold: hold || b.hold, n: b.n + 1 }));
  const put = (x: Partial<Now>) => setN((old) => ({ ...old, ...x }));
  const going = n.phase === "playing";
  // 按下去的那一刻就要建好、送出播放，手機才准有聲音。
  useLayoutEffect(() => {
    const out: Report = {
      phase(phase) {
        put(phase === "playing" ? { phase, moved: true } : { phase });
        if (phase === "playing") poke(true);
      },
      time: (time) => put({ time }),
      long: (end) => put({ end }),
      buffered: (ahead) => put({ ahead }),
      shape: (shape) => put({ shape }),
      live: () => put({ live: true }),
      held: (muted) => put(muted ? { muted } : { muted, phase: "paused" }),
      slow: (slow) => put(slow ? { slow } : { slow, raw: false }),
      bad: (bad) => put({ bad, phase: "bad" }),
    };
    const e = youtube(box.current!, out);
    eng.current = e;
    e.load({ source: { type: "yt", id }, start: 0, end: null, from: 0, rate: 1, sound: null }, true);
    return () => {
      e.drop?.();
      eng.current = null;
    };
  }, [id]);
  useEffect(() => {
    if (!going) return;
    const t = setTimeout(() => setBars((b) => ({ ...b, on: false, hold: false })), MARK_MS);
    return () => clearTimeout(t);
  }, [going, bars.n]);

  const busy = n.phase === "waiting" || n.phase === "loading";
  const hush = n.muted && going;
  const play = () => {
    put({ phase: "waiting", muted: false, ...(n.phase === "ended" ? { moved: false } : {}) });
    eng.current?.play();
  };
  const seek = (to: number) => {
    const sec = Math.max(0, Math.min(to, n.end ? n.end - 0.5 : to));
    put({ time: sec });
    poke(true);
    eng.current?.seek(sec);
    if (n.phase === "ended") play();
  };
  const raw = (on: boolean) => {
    put({ raw: on });
    eng.current?.raw?.(on);
  };
  const press = () => {
    if (hush) {
      put({ muted: false });
      eng.current?.mute(false);
      poke(false);
    } else if (bars.on && going) setBars((b) => ({ ...b, on: false }));
    else poke(false);
  };
  const wide = () => {
    player.openFile({ key: `recipe:${id}`, title, href, source: { type: "yt", id }, sec: n.time, ratio: n.shape, pic: { src: pic } });
    goWide("mine");
  };
  return (
    <View style={{ width: "100%", aspectRatio: 16 / 9, borderRadius: 14, overflow: "hidden", backgroundColor: video.black }}>
      <div ref={box} style={{ position: "absolute", overflow: "hidden", ...(n.raw ? filmBox(16 / 9) : filmBox(n.shape)) }} />
      {n.raw ? (
        <Raw back={() => raw(false)} />
      ) : (
        <>
          {!n.moved || n.phase === "ended" || n.phase === "bad" ? <Img src={pic} w={480} fill /> : null}
          <Press sound={false} squeeze="none" label={hush ? "開聲音" : bars.on ? "收起控制鈕" : "顯示控制鈕"} onPress={press} style={FILL} />
          {n.bad ? (
            <View style={[FILL, { alignItems: "center", justifyContent: "center", gap: 8, padding: 16, backgroundColor: "rgba(0,0,0,.78)", pointerEvents: "none" }]}>
              <Icon name="alert-circle-outline" size={34} color={c.textOnAccent} />
              <Text bold center style={{ color: c.textOnAccent }}>
                {n.bad.text}
              </Text>
            </View>
          ) : (
            <SkinPart
              part="player"
              title={title}
              progress={n.end ? Math.min(1, n.time / n.end) : 0}
              buffered={n.end ? n.ahead / n.end : 0}
              time={n.live ? "直播中" : clockText(n.time)}
              total={n.live || !n.end ? "" : clockText(n.end)}
              playing={going}
              waiting={busy}
              idle={false}
              showControls={(bars.on || !going) && !hush}
              hold={bars.hold && going && !hush}
              center={n.slow ? <Slow open={() => raw(true)} /> : busy && n.moved ? <Mask busy /> : undefined}
              onToggle={() => (going || busy ? eng.current?.pause() : play())}
              onSeek={(r) => seek(r * n.end)}
              onSkip={(by) => seek(n.time + by)}
              lead={null}
              controls={<IconButton icon="expand" label="全螢幕" color={c.textOnAccent} onPress={wide} />}
            />
          )}
          {hush ? <Quiet yt /> : null}
        </>
      )}
    </View>
  );
}
