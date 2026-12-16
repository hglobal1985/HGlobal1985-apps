import { useEffect, useMemo, useRef } from "react";
import type { RangePreviewProps } from "./range-preview";

/**
 * 時間軸預覽（網頁版）：拖到哪一秒，這裡就停在哪一秒的畫面（YouTube）或聲音位置（音檔）；
 * 由上層的播放鈕控制試播，播放時紅線會跟著播放位置走，方便邊聽邊決定開始、結束的位置。
 * YouTube 沒播放過就跳秒會是黑畫面，所以每次跳秒都先「靜音播放一下再暫停」讓影格顯示出來。
 */
export function RangePreview({ kind, ytId, audioFile, hlsUrl, onDuration, at, playing, onTime, onStop }: RangePreviewProps) {
  const frame = useRef<HTMLIFrameElement | null>(null);
  const audio = useRef<HTMLAudioElement | null>(null);
  const video = useRef<HTMLVideoElement | null>(null); // Mux（HLS）預覽
  const loaded = useRef(false);
  const first = useRef(at);
  const lastTime = useRef(at); // 播放位置最後一次回報的秒數（判斷「是播放前進」還是「使用者拖曳跳秒」）
  const ytState = useRef(-1); // YouTube 最近一次回報的播放狀態
  const playingRef = useRef(playing);
  playingRef.current = playing;
  const cb = useRef({ onTime, onStop });
  cb.current = { onTime, onStop };
  const isVid = kind === "mux" || kind === "odysee"; // 用 <video> 預覽的來源（Mux＝HLS；Odysee＝一般 mp4，杜杜龍 2026-12-15）
  const audioUrl = useMemo(() => (audioFile ? URL.createObjectURL(audioFile) : null), [audioFile]);
  useEffect(() => () => void (audioUrl && URL.revokeObjectURL(audioUrl)), [audioUrl]);

  const send = (func: string, args: unknown[] = []) => frame.current?.contentWindow?.postMessage(JSON.stringify({ event: "command", func, args }), "*");
  /** 讓目前這一格顯示出來：靜音播放 0.4 秒再暫停（沒在試播時才做）。 */
  const reveal = () => {
    send("mute");
    send("playVideo");
    setTimeout(() => {
      if (!playingRef.current) send("pauseVideo");
    }, 400);
  };

  // 使用者拖曳／微調（紅線跟播放位置差很多）→ 跳到那一秒。
  useEffect(() => {
    if (Math.abs(at - lastTime.current) < 1.5 && playing) return;
    if (Math.abs(at - lastTime.current) < (isVid && !playing ? 0.001 : 0.5)) return; // Mux 暫停時任何微小移動（逐格微調）都要跳過去
    const t = setTimeout(() => {
      lastTime.current = at;
      if (kind === "youtube" && loaded.current) {
        send("seekTo", [at, true]);
        if (!playingRef.current) reveal();
      } else if (isVid && video.current) video.current.currentTime = at;
      else if (audio.current) audio.current.currentTime = at;
    }, 250);
    return () => clearTimeout(t);
  }, [at]); // eslint-disable-line react-hooks/exhaustive-deps

  // 播放／暫停
  useEffect(() => {
    if (kind === "youtube") {
      if (!loaded.current) return;
      if (playing) {
        send("unMute");
        send("seekTo", [at, true]);
        send("playVideo");
      } else send("pauseVideo");
    } else if (isVid) {
      const v = video.current;
      if (!v) return;
      if (playing) {
        v.currentTime = at;
        void v.play().catch(() => cb.current.onStop());
      } else v.pause();
    } else if (audio.current) {
      if (playing) {
        audio.current.currentTime = at;
        void audio.current.play().catch(() => cb.current.onStop());
      } else audio.current.pause();
    }
  }, [playing]); // eslint-disable-line react-hooks/exhaustive-deps

  // Mux：用 hls.js 載入（和播放器同一套）；載入後停在紅線那一秒，顯示該格畫面。
  useEffect(() => {
    const el = video.current;
    if (!isVid || !hlsUrl || !el) return;
    let hls: { destroy(): void } | null = null;
    let dead = false;
    const seek = () => {
      el.currentTime = first.current;
    };
    el.addEventListener("loadedmetadata", seek, { once: true });
    if (kind === "odysee") {
      el.src = hlsUrl; // 一般 mp4：直接給網址（支援分段讀取，跳秒不用下載整支）
      return () => {
        dead = true;
        el.removeEventListener("loadedmetadata", seek);
        el.removeAttribute("src");
        el.load();
      };
    }
    import("hls.js").then(({ default: Hls }) => {
      if (dead) return;
      if (Hls.isSupported()) {
        // 預覽只要看得出畫面：固定用最低畫質（杜杜龍 2026-12-04），載入最快。
        const h = new Hls({ startPosition: first.current, startLevel: 0, capLevelToPlayerSize: true });
        h.autoLevelCapping = 0; // 最多只用第 0 級（最低畫質）
        h.loadSource(hlsUrl);
        h.attachMedia(el);
        hls = h;
      } else if (el.canPlayType("application/vnd.apple.mpegurl")) el.src = hlsUrl;
    });
    return () => {
      dead = true;
      el.removeEventListener("loadedmetadata", seek);
      hls?.destroy();
    };
  }, [kind, hlsUrl]);

  // YouTube 播放位置回報
  useEffect(() => {
    if (kind !== "youtube") return;
    const onMsg = (ev: MessageEvent) => {
      if (ev.source !== frame.current?.contentWindow || typeof ev.data !== "string") return;
      try {
        const d = JSON.parse(ev.data) as { event?: string; info?: { currentTime?: number; playerState?: number } | number };
        // YouTube 的回報只帶「有變的欄位」：狀態只在改變時才有，時間則每 0.25 秒一次，所以狀態要自己記下來。
        const state = d.event === "onStateChange" ? (d.info as number) : d.event === "infoDelivery" && typeof d.info === "object" ? d.info?.playerState : undefined;
        if (typeof state === "number") {
          ytState.current = state;
          if (state === 0 && playingRef.current) cb.current.onStop();
        }
        const time = d.event === "infoDelivery" && typeof d.info === "object" ? d.info?.currentTime : undefined;
        if (typeof time === "number" && playingRef.current && ytState.current !== 2 && ytState.current !== 0) {
          lastTime.current = time;
          cb.current.onTime(time);
        }
      } catch {
        /* 非播放器訊息 */
      }
    };
    window.addEventListener("message", onMsg);
    return () => window.removeEventListener("message", onMsg);
  }, [kind]);

  if (kind === "youtube" && ytId)
    return (
      <div style={{ position: "relative", width: "100%", aspectRatio: "16 / 9", borderRadius: 10, overflow: "hidden", background: "#000" }}>
        <iframe
          ref={frame}
          title="影片預覽"
          src={`https://www.youtube-nocookie.com/embed/${encodeURIComponent(ytId)}?enablejsapi=1&playsinline=1&controls=0&rel=0&modestbranding=1&start=${Math.floor(first.current)}&origin=${encodeURIComponent(location.origin)}`}
          allow="autoplay; encrypted-media"
          onLoad={() => {
            loaded.current = true;
            frame.current?.contentWindow?.postMessage(JSON.stringify({ event: "listening", id: 1, channel: "widget" }), "*");
            setTimeout(reveal, 600); // 一進來就先顯示第一格，不再是黑畫面
          }}
          style={{ position: "absolute", inset: 0, width: "100%", height: "100%", border: 0, pointerEvents: "none" }}
        />
      </div>
    );
  if (isVid)
    return (
      <div style={{ position: "relative", width: "100%", aspectRatio: "16 / 9", borderRadius: 10, overflow: "hidden", background: "#000" }}>
        <video
          ref={video}
          muted={!playing}
          playsInline
          preload="auto"
          onLoadedMetadata={(e) => Number.isFinite(e.currentTarget.duration) && onDuration?.(e.currentTarget.duration)}
          onDurationChange={(e) => Number.isFinite(e.currentTarget.duration) && onDuration?.(e.currentTarget.duration)}
          onTimeUpdate={(e) => {
            if (!playingRef.current) return;
            lastTime.current = e.currentTarget.currentTime;
            cb.current.onTime(e.currentTarget.currentTime);
          }}
          onEnded={() => cb.current.onStop()}
          style={{ position: "absolute", inset: 0, width: "100%", height: "100%", pointerEvents: "none" }}
        />
      </div>
    );
  if (kind === "audio" && audioUrl)
    return (
      <audio
        ref={audio}
        src={audioUrl}
        onTimeUpdate={(e) => {
          if (!playingRef.current) return;
          lastTime.current = e.currentTarget.currentTime;
          cb.current.onTime(e.currentTarget.currentTime);
        }}
        onEnded={() => cb.current.onStop()}
        style={{ display: "none" }}
      />
    );
  return null;
}
