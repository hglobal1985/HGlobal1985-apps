/** 相簿裡的短片（網頁版）：打開就播、播完從頭；點一下停（stop），再點一下繼續。瀏覽器不給有聲音的自動播放時先靜音播。 */
import { useEffect, useRef } from "react";
import { useQuiet } from "../feel/voice.ts";

export function Clip({ src, poster, label, stop = false }: { src: string; poster?: string; label?: string; stop?: boolean }) {
  const video = useRef<HTMLVideoElement>(null);
  const line = useRef<HTMLDivElement>(null);
  useQuiet(!stop);
  useEffect(() => {
    const v = video.current;
    if (!v) return;
    if (stop) return v.pause();
    v.play().catch(() => {
      v.muted = true;
      void v.play().catch(() => undefined);
    });
  }, [src, stop]);
  return (
    <>
      <video
        ref={video}
        src={src}
        poster={poster}
        aria-label={label}
        playsInline
        loop
        onTimeUpdate={(e) => {
          const v = e.currentTarget;
          if (line.current && v.duration) line.current.style.transform = `scaleX(${v.currentTime / v.duration})`;
        }}
        style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "contain", background: "black" }}
      />
      <div ref={line} style={{ position: "absolute", left: 0, right: 0, bottom: 0, height: 4, background: "white", opacity: 0.85, transformOrigin: "left", transform: "scaleX(0)", transition: "transform .25s linear" }} />
    </>
  );
}
