/**
 * 聲音：這個人要不要聲音、瀏覽器准了沒、現在是不是靜音。
 * 瀏覽器規定「碰過螢幕」才准出聲。碰到的那一刻就向兩個播放器都要好許可，順便打開聲音；那一下不可以又當成暫停。
 * 每次進來預設有聲音；自己按的靜音只在這一次有效，下次進短影音又是有聲音（杜杜龍 2026-12-22）。
 */
import { IOS, now, standalone, touched, touching } from "./env.ts";
import type { Player } from "./player/types.ts";

export type Sound = {
  muted(): boolean;
  /** 想要聲音（可能還沒被准許）。 */
  want(): boolean;
  /** 剛剛那一下就是「第一次碰到、打開聲音」。 */
  fresh(): boolean;
  set(muted: boolean, byHand: boolean): void;
  /** 瀏覽器不准有聲音，播放器已經自己改成靜音了。 */
  refused(): void;
  /** 從別的分頁回到短影音：回到預設有聲音。 */
  renew(): void;
};
export function sound(root: HTMLElement, h: { each(f: (p: Player) => void): void; now(): Player | null; paint(): void }): Sound {
  let want = true;
  let allowed = !IOS && standalone();
  let muted = !(want && allowed);
  let at = -1e9;
  const s: Sound = {
    muted: () => muted,
    want: () => want,
    fresh: () => now() - at < 700,
    set(on, byHand) {
      if (byHand) want = !on;
      muted = on;
      if (!on) allowed = true;
      h.now()?.sound(!on);
      h.paint();
    },
    refused() {
      muted = true;
      allowed = false;
      h.paint();
    },
    renew() {
      want = true;
      // 剛剛按了分頁進來的：這一下就算「碰過」，直接有聲音，不用再點一次。
      allowed ||= touching() || (!IOS && touched());
      if (allowed && muted) s.set(false, false);
    },
  };
  const unlock = () => {
    if (!touching()) return;
    h.each((p) => p.bless());
    if (allowed && !muted) return;
    allowed = true;
    if (!want || !muted) return;
    at = now();
    s.set(false, false);
  };
  for (const k of ["touchend", "click"]) root.addEventListener(k, unlock, { capture: true, passive: true });
  return s;
}
