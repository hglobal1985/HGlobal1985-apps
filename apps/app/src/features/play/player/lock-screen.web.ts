/** 鎖定畫面、通知列、耳機的播放控制；切到別的 App、關掉網頁前把時數送出去。 */
import { useEffect } from "react";
import { sized } from "@kit/ui/media-url.ts";
import { flushWatch } from "./progress.ts";
import { clock, player, playing } from "./store.ts";

export function useLockScreen(): void {
  const track = playing.use((n) => (n.on ? n.track : null));
  const going = playing.use((n) => n.phase === "playing" || n.phase === "waiting");
  useEffect(() => {
    const ms = navigator.mediaSession as MediaSession | undefined;
    if (!ms) return;
    if (!track) {
      ms.metadata = null;
      return;
    }
    ms.metadata = new MediaMetadata({ title: track.title, artist: track.sub, album: "寰宇行動大學", artwork: track.pic ? [{ src: new URL(sized(track.pic.src, 960), location.origin).href, sizes: "640x360" }] : [] });
    const on = (what: MediaSessionAction, fn: MediaSessionActionHandler | null) => {
      try {
        ms.setActionHandler(what, fn);
      } catch {
        // 這台瀏覽器沒有這一顆按鈕。
      }
    };
    on("play", player.play);
    on("pause", player.pause);
    on("seekbackward", (d) => player.skip(-(d.seekOffset ?? 10)));
    on("seekforward", (d) => player.skip(d.seekOffset ?? 10));
    on("seekto", (d) => d.seekTime !== undefined && player.seek(track.start + d.seekTime));
    on("nexttrack", track.listen || track.info?.next ? player.next : null);
    on("previoustrack", track.listen ? player.last : null);
  }, [track]);
  useEffect(() => {
    const ms = navigator.mediaSession as MediaSession | undefined;
    if (!ms || !track) return;
    ms.playbackState = going ? "playing" : "paused";
    // 通知列的時間軸：從這一段的起點算起；它自己會往前走，隔幾秒對一次就好。
    let last = -99;
    const tell = () => {
      const { time, end } = clock.get();
      const [now, long] = [time - track.start, end - track.start];
      if (!(long > 0) || Math.abs(now - last) < 5) return;
      last = now;
      try {
        ms.setPositionState?.({ duration: long, position: Math.min(long, Math.max(0, now)), playbackRate: playing.get().rate });
      } catch {
        // 舊瀏覽器沒有。
      }
    };
    tell();
    return clock.subscribe(tell);
  }, [track, going]);
  useEffect(() => {
    const hide = () => document.hidden && player.leaving();
    const net = () => void flushWatch();
    const t = setTimeout(net, 3000); // 上次沒有網路時留著的
    document.addEventListener("visibilitychange", hide);
    window.addEventListener("pagehide", player.leaving);
    window.addEventListener("online", net);
    return () => {
      clearTimeout(t);
      document.removeEventListener("visibilitychange", hide);
      window.removeEventListener("pagehide", player.leaving);
      window.removeEventListener("online", net);
    };
  }, []);
}
