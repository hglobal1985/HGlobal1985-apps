/** 滑到的那一支自動靜音播放：蓋在封面上面，手指照樣點得到卡片。滑走就整個拿掉，不會在背後偷偷播。 */
import { createElement, useEffect, useRef } from "react";
import { apiUrl } from "@kit/data";
import type { ChannelCard } from "@shared/locker.ts";
import { wakeFrame } from "@shared/watch/yt-poke.ts";

const FILL = { position: "absolute", inset: 0, width: "100%", height: "100%", border: 0, pointerEvents: "none" } as const;
export function Preview({ card, sound }: { card: ChannelCard; sound: boolean }) {
  const el = useRef<HTMLVideoElement & HTMLIFrameElement>(null);
  const yt = card.ref && !card.play ? card.ref : null;
  useEffect(() => {
    const x = el.current;
    if (!x) return;
    if (yt) x.contentWindow?.postMessage(JSON.stringify({ event: "command", func: sound ? "unMute" : "mute", args: [] }), "*");
    else {
      x.muted = !sound;
      void x.play().catch(() => undefined);
    }
  }, [sound, yt]);
  useEffect(() => (yt && el.current ? wakeFrame(el.current) : undefined), [yt]);
  if (yt) {
    const ask = new URLSearchParams({ autoplay: "1", mute: "1", controls: "0", playsinline: "1", rel: "0", loop: "1", playlist: yt, enablejsapi: "1", origin: location.origin });
    return createElement("iframe", { ref: el, src: `https://www.youtube-nocookie.com/embed/${yt}?${ask}`, title: card.name, allow: "autoplay; encrypted-media", tabIndex: -1, style: FILL });
  }
  return createElement("video", { ref: el, src: apiUrl(card.play!), muted: true, autoPlay: true, loop: true, playsInline: true, preload: "metadata", tabIndex: -1, style: { ...FILL, objectFit: "contain", background: "black" } });
}
