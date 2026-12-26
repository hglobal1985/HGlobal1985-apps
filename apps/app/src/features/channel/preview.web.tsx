/** 滑到的那一支自動靜音播放：蓋在封面上面，手指照樣點得到卡片。滑走就整個拿掉，不會在背後偷偷播。 */
import { createElement, useEffect, useRef, useState } from "react";
import { View } from "react-native";
import { apiUrl } from "@kit/data";
import { video } from "@kit/theme/tokens.ts";
import type { ChannelCard } from "@shared/locker.ts";
import { Mask, SMALL_MASK } from "../play/player/mask.tsx";
import { filmBox, MARK_MS } from "../play/player/tube.ts";
import type { Engine, Start } from "../play/player/types.ts";
import { youtube } from "../play/player/yt.web.ts";

const FILL = { position: "absolute", top: 0, left: 0, width: "100%", height: "100%" } as const;
type Props = { card: ChannelCard; sound: boolean };
export const Preview = (p: Props) => (p.card.ref && !p.card.play ? <Tube {...p} id={p.card.ref} /> : <Film {...p} />);

function Film({ card, sound }: Props) {
  const el = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const x = el.current;
    if (!x) return;
    x.muted = !sound;
    void x.play().catch(() => undefined);
  }, [sound]);
  return createElement("video", { ref: el, src: apiUrl(card.play!), muted: true, autoPlay: true, loop: true, playsInline: true, preload: "metadata", tabIndex: -1, style: { ...FILL, pointerEvents: "none", objectFit: "contain", background: video.black } });
}
/** YouTube：和課程用同一個播放程式，所以它自己的標題、標誌一樣看不到；剛開始播的那顆暫停鈕用黑色的圓蓋住。 */
function Tube({ card, sound, id }: Props & { id: string }) {
  const box = useRef<HTMLDivElement>(null);
  const e = useRef<Engine | null>(null);
  const loud = useRef(sound);
  const [shape, setShape] = useState(card.width && card.height ? card.width / card.height : 16 / 9);
  /** 真的動了（後面墊黑的，封面才不會從直的影片兩邊露出來）；它的暫停鈕還在。 */
  const [on, setOn] = useState(false);
  const [mark, setMark] = useState(false);
  useEffect(() => {
    let t: ReturnType<typeof setTimeout> | undefined;
    const no = () => undefined;
    const o: Start = { source: { type: "yt", id }, start: 0, end: null, from: 0, rate: 1, sound: null };
    const again = () => {
      setOn(false);
      e.current?.mute(true);
      e.current?.load(o, true);
    };
    e.current = youtube(box.current!, {
      phase(p) {
        if (p === "ended") return again();
        if (p !== "playing") return;
        if (loud.current) e.current?.mute(false); // 一律先靜音，瀏覽器才准自己播
        clearTimeout(t);
        setOn(true);
        setMark(true);
        t = setTimeout(() => setMark(false), MARK_MS);
      },
      shape: setShape, time: no, long: no, buffered: no, live: no, held: no, slow: no, bad: no,
    });
    again();
    return () => {
      clearTimeout(t);
      e.current?.drop?.();
      e.current = null;
    };
  }, [id]);
  useEffect(() => {
    loud.current = sound;
    e.current?.mute(!sound);
  }, [sound]);
  return (
    <View style={{ ...FILL, pointerEvents: "none", backgroundColor: on ? video.black : undefined }}>
      <div ref={box} style={{ position: "absolute", overflow: "hidden", ...filmBox(shape) }} />
      {mark && on ? (
        <View style={{ ...FILL, alignItems: "center", justifyContent: "center" }}>
          <Mask size={SMALL_MASK} busy={false} icon="play" />
        </View>
      ) : null}
    </View>
  );
}
