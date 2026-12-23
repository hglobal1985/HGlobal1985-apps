import { createElement, useEffect, useRef } from "react";
import { STAGE_VIDEO_FIT } from "@/ui/stage-frame";

/** Line雲端頻道卡片的自動播放（網頁版）：畫面中央那一則影片靜音、循環、原地播放（不全螢幕）；比例照原始畫面。乾淨世界的影片是串流（.m3u8），用和播放器同一套 hls.js 載入（杜杜龍 2026-12-23）。 */
export function SpaceVideo({ src, poster, muted }: { src: string; poster: string | null; muted: boolean }) {
  const el = useRef<HTMLVideoElement | null>(null);
  const hls = /\.m3u8(\?|$)/.test(src);
  useEffect(() => {
    const v = el.current;
    if (!hls || !v) return;
    let dead = false;
    let h: { destroy(): void } | null = null;
    void import("hls.js").then(({ default: Hls }) => {
      if (dead) return;
      if (Hls.isSupported()) {
        const x = new Hls({ capLevelToPlayerSize: true, maxBufferLength: 10 });
        x.loadSource(src);
        x.attachMedia(v);
        h = x;
      } else if (v.canPlayType("application/vnd.apple.mpegurl")) v.src = src;
      void v.play().catch(() => undefined);
    });
    return () => {
      dead = true;
      h?.destroy();
    };
  }, [src, hls]);
  return createElement("video", {
    ref: el,
    ...(hls ? {} : { src }),
    poster: poster ?? undefined,
    muted,
    autoPlay: true,
    playsInline: true,
    loop: true,
    preload: "metadata",
    controls: false,
    disablePictureInPicture: true,
    controlsList: "nodownload",
    onContextMenu: (e: Event) => e.preventDefault(),
    style: { position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: STAGE_VIDEO_FIT, backgroundColor: "#000" },
  });
}
