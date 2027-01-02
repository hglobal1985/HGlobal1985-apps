/** 編輯用的小播放器（網頁版）：看影片的某一格、播來對時間。YouTube 用它自己的播放器；Mux 看某一秒的畫面；聲音檔用瀏覽器的。 */
import { useEffect, useImperativeHandle, useRef, useState, type Ref } from "react";
import { useQuiet } from "@kit/feel";
import { useTheme } from "@kit/theme";
import { wakeFrame } from "@shared/watch/yt-poke.ts";
import { peekUrl } from "./frame-url.ts";
import type { PeekHandle, PeekProps } from "./peek-types.ts";

export type { PeekHandle, PeekProps };
export function Peek({ ref, ...p }: PeekProps & { ref?: Ref<PeekHandle> }) {
  if (p.media.type === "youtube") return <Tube key={p.media.ref} {...p} handle={ref} />;
  if (p.media.type === "mux") return <Shot {...p} handle={ref} />;
  return <Sound key={p.media.id} {...p} handle={ref} />;
}
type Inner = PeekProps & { handle?: Ref<PeekHandle> };
const HOST = "https://www.youtube.com";

function Tube({ media, at, still, onTime, onLong, handle }: Inner) {
  const box = useRef<HTMLIFrameElement>(null);
  const [loud, setLoud] = useState(false);
  useQuiet(loud);
  const live = useRef({ onTime, onLong, still, want: at, held: false, /** 只看一格的，也可以播一小段來聽。 */ run: false });
  Object.assign(live.current, { onTime, onLong, still });
  const send = (func: string, ...args: unknown[]) => box.current?.contentWindow?.postMessage(JSON.stringify({ event: "command", func, args }), HOST);
  useImperativeHandle(handle, () => ({
    seek: (sec) => {
      live.current.want = sec;
      send("seekTo", sec, true);
      if (live.current.still && !live.current.run) send("pauseVideo");
    },
    play: () => {
      live.current.run = true;
      if (live.current.still) [send("unMute"), send("setVolume", 100)];
      send("playVideo");
    },
    pause: () => {
      live.current.run = false;
      send("pauseVideo");
    },
  }));
  useEffect(() => {
    const hear = (e: MessageEvent) => {
      if (e.source !== box.current?.contentWindow || typeof e.data !== "string") return;
      const d = JSON.parse(e.data) as { info?: { currentTime?: number; duration?: number; playerState?: number } | null };
      const s = live.current;
      if (d.info?.duration) s.onLong?.(Math.round(d.info.duration));
      // 1＝在播、3＝在等網路。
      if (d.info?.playerState !== undefined) setLoud((!s.still || s.run) && (d.info.playerState === 1 || d.info.playerState === 3));
      // 只看一格：一開始播就停住、跳到要看的那一秒（YouTube 要播過才肯換畫面）。
      if (s.still && !s.run && d.info?.playerState === 1) {
        send("pauseVideo");
        if (!s.held) send("seekTo", s.want, true);
        s.held = true;
      }
      if (d.info?.currentTime !== undefined && (!s.still || s.run)) s.onTime?.(d.info.currentTime);
    };
    window.addEventListener("message", hear);
    return () => window.removeEventListener("message", hear);
  }, []);
  useEffect(() => (still && box.current ? wakeFrame(box.current) : undefined), [still]);
  // 播放器載好才開始聽；它自己的程式可能晚一點才好，隔一下再說一次。
  const listen = () => [0, 600, 1800].forEach((ms) => setTimeout(() => box.current?.contentWindow?.postMessage(JSON.stringify({ event: "listening", id: "studio", channel: "widget" }), HOST), ms));
  const q = new URLSearchParams({ enablejsapi: "1", playsinline: "1", rel: "0", start: String(Math.floor(at)), origin: location.origin, ...(still ? { controls: "0", mute: "1", autoplay: "1", disablekb: "1" } : {}) });
  return <iframe ref={box} onLoad={listen} title="影片預覽" src={`${HOST}/embed/${media.ref}?${q}`} allow="autoplay; encrypted-media" referrerPolicy="strict-origin-when-cross-origin" style={{ width: "100%", ...(still ? FIT : {}), aspectRatio: "16 / 9", border: 0, borderRadius: 14, display: "block", pointerEvents: still ? "none" : undefined }} />;
}

/** 放大影格的面板下面還有尺和按鈕：平板、電腦上影片不要高到把按鈕擠出去（iPad 的 Safari 扣掉網址列和標籤頁剩 1048 高，36vh 時「聽 5 秒」看不到）。 */
const FIT = { maxWidth: "calc(27vh * 16 / 9)", margin: "0 auto" };
function Shot({ media, at, handle, onTime }: Inner) {
  const { c } = useTheme();
  const [sec, setSec] = useState(at);
  useImperativeHandle(handle, () => ({ seek: (v) => (setSec(v), onTime?.(v)), play: () => undefined, pause: () => undefined }));
  return <img alt="影片的這一秒" src={peekUrl(media.id, sec)} style={{ width: "100%", ...FIT, aspectRatio: "16 / 9", objectFit: "contain", borderRadius: 14, background: c.ink, display: "block" }} />;
}
function Sound({ media, at, onTime, onLong, handle }: Inner) {
  const box = useRef<HTMLAudioElement>(null);
  const [loud, setLoud] = useState(false);
  useQuiet(loud);
  useImperativeHandle(handle, () => ({
    seek: (sec) => void (box.current && (box.current.currentTime = sec)),
    play: () => void box.current?.play().catch(() => undefined),
    pause: () => box.current?.pause(),
  }));
  return (
    <audio
      ref={box}
      controls
      preload="metadata"
      src={media.hls ?? peekUrl(media.id)}
      onLoadedMetadata={(e) => {
        const a = e.currentTarget;
        if (at) a.currentTime = at;
        if (Number.isFinite(a.duration)) onLong?.(Math.round(a.duration));
      }}
      onTimeUpdate={(e) => onTime?.(e.currentTarget.currentTime)}
      onPlay={() => setLoud(true)}
      onPause={() => setLoud(false)}
      style={{ width: "100%", height: 48 }}
    />
  );
}
