/** 只播一小段的小播放器（網頁版）：點一下播，再點一下停；換了開始的地方就跳過去給你看那一格。 */
import { useEffect, useRef, useState } from "react";
import { useQuiet } from "@kit/feel";
import { useTheme } from "@kit/theme";
import { Icon } from "@kit/ui";
import type { ClipVideoProps } from "./clip-video-types.ts";

export function ClipVideo({ src, from, to, auto, label, ratio = 16 / 9, tall = 420 }: ClipVideoProps) {
  const { c } = useTheme();
  const box = useRef<HTMLVideoElement>(null);
  const [on, setOn] = useState(false);
  useQuiet(on);
  useEffect(() => {
    const v = box.current;
    if (!v) return;
    const go = () => void (v.currentTime = from);
    if (v.readyState >= 1) go();
    else v.addEventListener("loadedmetadata", go, { once: true });
    return () => v.removeEventListener("loadedmetadata", go);
  }, [src, from]);
  const press = () => {
    const v = box.current!;
    if (!v.paused) return v.pause();
    if (v.currentTime < from || v.currentTime >= to - 0.2) v.currentTime = from;
    void v.play().catch(() => undefined);
  };
  return (
    <button type="button" aria-label={on ? `停下「${label}」` : `播「${label}」`} onClick={press} style={{ position: "relative", display: "block", width: "100%", maxHeight: tall, aspectRatio: String(ratio), padding: 0, border: 0, borderRadius: 16, overflow: "hidden", background: c.ink, cursor: "pointer" }}>
      <video
        ref={box}
        src={src}
        playsInline
        preload="metadata"
        autoPlay={auto}
        onPlay={() => setOn(true)}
        onPause={() => setOn(false)}
        onTimeUpdate={(e) => {
          if (e.currentTarget.currentTime >= to - 0.05 && !e.currentTarget.paused) e.currentTarget.currentTime = from;
        }}
        onEnded={(e) => {
          e.currentTarget.currentTime = from;
          void e.currentTarget.play().catch(() => undefined);
        }}
        style={{ width: "100%", height: "100%", objectFit: "contain", display: "block" }}
      />
      {on ? null : (
        <span style={{ position: "absolute", inset: 0, display: "flex", alignItems: "center", justifyContent: "center" }}>
          <span style={{ width: 64, height: 64, borderRadius: 32, background: "rgba(0,0,0,0.5)", display: "flex", alignItems: "center", justifyContent: "center" }}>
            <Icon name="ph-play-fill" size={30} color={c.onInk} fixed />
          </span>
        </span>
      )}
    </button>
  );
}
