/** 食譜裡的影片（網頁版）：點縮圖就在原地播。全站同時只有一個在播，所以按了這支、課程的影片會停，反過來也是。 */
import { useEffect, useState } from "react";
import { player, playing } from "@/features/play/player/store.ts";
import type { VideoProps } from "./video.tsx";
import { VideoCover } from "./video-cover.tsx";

const SITE = { youtube: (id: string) => `https://www.youtube-nocookie.com/embed/${id}?autoplay=1&playsinline=1&rel=0`, gj: (id: string) => `https://www.ganjingworld.com/embed/${id}?autoplay=1` };
/** 現在是哪一支在播：同一頁有好幾支的時候，按了別支這支就收起來。 */
const now = { stop: null as (() => void) | null };
export function RecipeVideo({ type, id, title }: VideoProps) {
  const [on, setOn] = useState(false);
  const other = playing.use((n) => n.phase === "playing");
  if (on && other) setOn(false);
  useEffect(() => {
    if (!on) return;
    const stop = () => setOn(false);
    now.stop?.();
    now.stop = stop;
    return () => {
      if (now.stop === stop) now.stop = null;
    };
  }, [on]);
  const play = () => {
    player.pause();
    setOn(true);
  };
  if (!on) return <VideoCover type={type} id={id} title={title} onPress={play} />;
  return <iframe src={SITE[type](encodeURIComponent(id))} title={title} allow="autoplay; encrypted-media; fullscreen; picture-in-picture" allowFullScreen referrerPolicy="strict-origin-when-cross-origin" style={{ width: "100%", aspectRatio: "16 / 9", border: 0, borderRadius: 14, background: "black" }} />;
}
