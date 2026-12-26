/**
 * 鋪滿整個畫面。安卓、電腦、iPad 用瀏覽器真正的全螢幕（網址列也收起來）；
 * iPhone 不准網頁這樣做，改成自己鋪滿整個視窗，字幕和控制列都還在。按返回只縮小，不離開這一頁。
 */
import { useEffect } from "react";
import { useLayer } from "@kit/layers";
import { wide } from "./look.ts";
import { playing } from "./store.ts";
import { isSound } from "./types.ts";

type Turnable = ScreenOrientation & { lock?: (o: "landscape" | "portrait") => Promise<void> };
/** 播放器最外面那一塊；real＝瀏覽器已經真的全螢幕了；again＝剛剛被拒絕，下一次點畫面再試。 */
const at = { el: null as HTMLElement | null, real: false, again: false };

function ask(): void {
  const { el } = at;
  if (!el?.requestFullscreen) return;
  at.again = false;
  el.requestFullscreen({ navigationUI: "hide" }).then(
    () => {
      at.real = true;
      // 自己按的：橫的影片轉橫、直的影片轉直；手機轉橫自動放大的不鎖，轉回來才會還原。
      if (wide.get() === "mine") (screen.orientation as Turnable | undefined)?.lock?.((playing.get().ratio ?? 1.78) < 1 ? "portrait" : "landscape").catch(() => undefined);
    },
    () => (at.again = true),
  );
}
export function goWide(how: "turn" | "mine"): void {
  wide.set(how);
  ask();
}
export function leaveWide(): void {
  wide.set("no");
  at.again = false;
  if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined);
}

const sideways = (): boolean => (screen.orientation ? screen.orientation.type.startsWith("landscape") : Math.abs(Number(window.orientation ?? 0)) === 90);
/** 手機（不是平板）：短的那一邊不到 600。 */
const phone = (): boolean => matchMedia("(pointer: coarse)").matches && Math.min(screen.width, screen.height) < 600;

/** 現在是手機直拿：轉橫就會自動鋪滿，可以提醒他。 */
export const canTurn = (): boolean => phone() && !sideways();

/** 手機轉橫自動放大、轉回來還原；返回鍵、系統手勢離開全螢幕。放在播放器最外層。 */
export function useWide(box: { current: HTMLElement | null }): void {
  const on = wide.use((w) => w !== "no");
  useLayer(on, () => leaveWide(), { stay: true });
  useEffect(() => {
    at.el = box.current;
    const turn = () => {
      const n = playing.get();
      if (!phone()) return;
      // 一定要在轉的這一刻馬上要求，瀏覽器才准。
      if (sideways() && wide.get() === "no" && n.track && !isSound(n.track.source) && (n.phase === "playing" || n.phase === "waiting") && n.on) goWide("turn");
      else if (!sideways() && wide.get() === "turn") leaveWide();
    };
    const change = () => {
      if (document.fullscreenElement || !at.real) return;
      at.real = false;
      (screen.orientation as Turnable | undefined)?.unlock?.();
      wide.set("no");
    };
    const tap = () => at.again && wide.get() !== "no" && ask();
    const el = box.current;
    window.addEventListener("orientationchange", turn);
    document.addEventListener("fullscreenchange", change);
    el?.addEventListener("click", tap, true);
    return () => {
      window.removeEventListener("orientationchange", turn);
      document.removeEventListener("fullscreenchange", change);
      el?.removeEventListener("click", tap, true);
    };
  }, [box]);
}
