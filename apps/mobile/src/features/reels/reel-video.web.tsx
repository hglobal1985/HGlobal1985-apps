import { createElement, useEffect, useRef } from "react";
import { STAGE_VIDEO_FIT } from "@/ui/stage-frame";

/**
 * 首頁短影音的播放器（網頁版，杜杜龍 2026-12-21，規則見 docs/rules/reels-home.md）：
 * 只播 start～end 這一段（預設 60 秒），播完自動從頭再播、無限重播，不會自己換下一支（要手動往上滑）。
 * 影片維持原始比例、置中（STAGE_VIDEO_FIT，和課程播放器同一個值）。靜音由外面控制（點畫面中間＝切換靜音，不是暫停）。
 * - YouTube：內嵌播放器＋官方的 postMessage 指令（播完→跳回起點；切換聲音不重新載入）。
 * - Mux：hls.js（Safari 用原生 HLS）播放授權網址，時間到就跳回起點。
 * 不回報學習進度（試看一分鐘不算「學習中」）。
 */
type Props = { kind: "youtube" | "mux"; videoId?: string | null; src?: string | null; start: number; end: number; muted: boolean; onProgress?: (p: number) => void; onPlaying?: () => void };

export function ReelVideo(p: Props) {
  return p.kind === "youtube" && p.videoId ? <YouTubeClip {...p} videoId={p.videoId} /> : p.kind === "mux" && p.src ? <MuxClip {...p} src={p.src} /> : null;
}

/** 影片太短（起點超過片長）時把這一段往前挪，長度不變。 */
function fitClip(start: number, end: number, duration: number): [number, number] {
  if (!duration || !Number.isFinite(duration) || end <= duration) return [start, end];
  const len = end - start;
  const e = Math.max(1, Math.floor(duration));
  return [Math.max(0, e - len), e];
}

function YouTubeClip({ videoId, start, end, muted, onProgress, onPlaying }: Props & { videoId: string }) {
  const ref = useRef<HTMLIFrameElement | null>(null);
  const range = useRef<[number, number]>([start, end]);
  const mutedRef = useRef(muted);
  const cbs = useRef({ onProgress, onPlaying });
  cbs.current = { onProgress, onPlaying };
  const send = (func: string, args: unknown[] = []) => ref.current?.contentWindow?.postMessage(JSON.stringify({ event: "command", func, args, id: 1, channel: "widget" }), "*");
  const applyMute = () => (mutedRef.current ? send("mute") : (send("unMute"), send("setVolume", [100])));
  useEffect(() => {
    mutedRef.current = muted;
    applyMute();
  }, [muted]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    let durFixed = false;
    let lastSeek = 0;
    const restart = () => {
      const now = Date.now();
      if (now - lastSeek < 800) return;
      lastSeek = now;
      send("seekTo", [range.current[0], true]);
      send("playVideo");
    };
    const onMsg = (e: MessageEvent) => {
      if (e.source !== ref.current?.contentWindow || typeof e.data !== "string") return;
      let m: { event?: string; info?: unknown };
      try {
        m = JSON.parse(e.data);
      } catch {
        return;
      }
      const info = (m.info ?? {}) as { currentTime?: number; playerState?: number; duration?: number };
      const state = m.event === "onStateChange" ? (m.info as number) : info.playerState;
      if (!durFixed && info.duration) {
        durFixed = true;
        const [s, en] = fitClip(range.current[0], range.current[1], info.duration);
        if (s !== range.current[0]) {
          range.current = [s, en];
          restart();
        }
      }
      if (state === 1) {
        applyMute();
        cbs.current.onPlaying?.();
      }
      if (state === 0) restart(); // 播完這一段：從頭再播一次（無限重播）
      if (typeof info.currentTime === "number") {
        const [s, en] = range.current;
        if (info.currentTime >= en - 0.2) restart();
        cbs.current.onProgress?.(Math.min(1, Math.max(0, (info.currentTime - s) / Math.max(1, en - s))));
      }
    };
    window.addEventListener("message", onMsg);
    return () => window.removeEventListener("message", onMsg);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const origin = typeof location !== "undefined" ? `&origin=${encodeURIComponent(location.origin)}` : "";
  return createElement("iframe", {
    ref,
    src: `https://www.youtube-nocookie.com/embed/${encodeURIComponent(videoId)}?enablejsapi=1&autoplay=1&mute=1&playsinline=1&controls=0&rel=0&modestbranding=1&iv_load_policy=3&disablekb=1&fs=0&start=${start}&end=${end}${origin}`,
    title: "短影音",
    allow: "autoplay; encrypted-media; picture-in-picture",
    referrerPolicy: "strict-origin-when-cross-origin",
    // 開始收 YouTube 播放器的狀態訊息（官方 iframe API 的 listening）。
    onLoad: () => ref.current?.contentWindow?.postMessage(JSON.stringify({ event: "listening", id: 1, channel: "widget" }), "*"),
    // 不接收點擊：點畫面＝切換靜音（由外面的透明層處理），不是 YouTube 的暫停。
    style: { position: "absolute", inset: 0, width: "100%", height: "100%", border: 0, pointerEvents: "none", backgroundColor: "#000" },
  });
}

function MuxClip({ src, start, end, muted, onProgress, onPlaying }: Props & { src: string }) {
  const ref = useRef<HTMLVideoElement | null>(null);
  const cbs = useRef({ onProgress, onPlaying });
  cbs.current = { onProgress, onPlaying };
  useEffect(() => {
    const v = ref.current;
    if (v) v.muted = muted;
  }, [muted]);
  useEffect(() => {
    const v = ref.current;
    if (!v) return;
    let range: [number, number] = [start, end];
    let hls: { destroy: () => void } | null = null;
    let gone = false;
    const begin = () => {
      range = fitClip(start, end, v.duration);
      v.currentTime = range[0];
      // 有聲音的自動播放被瀏覽器擋下時：先靜音播放（畫面照常動），使用者點一下畫面就能打開聲音。
      void v.play().catch(() => ((v.muted = true), v.play().catch(() => undefined)));
    };
    const tick = () => {
      const [s, e] = range;
      if (v.currentTime >= e - 0.15) {
        v.currentTime = s; // 播完這一段：從頭再播一次（無限重播）
        void v.play().catch(() => undefined);
      }
      cbs.current.onProgress?.(Math.min(1, Math.max(0, (v.currentTime - s) / Math.max(1, e - s))));
    };
    const ended = () => {
      v.currentTime = range[0];
      void v.play().catch(() => undefined);
    };
    const playing = () => cbs.current.onPlaying?.();
    v.addEventListener("loadedmetadata", begin);
    v.addEventListener("timeupdate", tick);
    v.addEventListener("ended", ended);
    v.addEventListener("playing", playing);
    if (v.canPlayType("application/vnd.apple.mpegurl")) v.src = src;
    else
      void import("hls.js").then(({ default: Hls }) => {
        if (gone) return;
        if (!Hls.isSupported()) return void (v.src = src);
        const h = new Hls({ startPosition: start, startLevel: 0, capLevelToPlayerSize: true, maxBufferLength: 20, backBufferLength: 20 });
        h.loadSource(src);
        h.attachMedia(v);
        hls = h;
      });
    return () => {
      gone = true;
      v.removeEventListener("loadedmetadata", begin);
      v.removeEventListener("timeupdate", tick);
      v.removeEventListener("ended", ended);
      v.removeEventListener("playing", playing);
      hls?.destroy();
      v.removeAttribute("src");
      v.load();
    };
  }, [src, start, end]);
  return createElement("video", {
    ref,
    muted: true,
    autoPlay: true,
    playsInline: true,
    preload: "auto",
    controls: false,
    disablePictureInPicture: true,
    controlsList: "nodownload",
    onContextMenu: (e: Event) => e.preventDefault(),
    style: { position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: STAGE_VIDEO_FIT, backgroundColor: "#000", pointerEvents: "none" },
  });
}
