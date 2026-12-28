/**
 * 聲音：這個人要不要聲音、瀏覽器准了沒、現在是不是靜音。
 * 瀏覽器規定「碰過螢幕」才准出聲。碰到的那一刻就向每一個播放器都要好許可，順便打開聲音；那一下不可以又當成暫停。
 * iPhone、iPad 更嚴：每一個播放器各自要許可，而且只有「點一下」算，滑的不算（2026-12-27 在真的 iPad 上，四次突然變靜音都是
 * 點過以後才新開的播放器）。所以播放器要在他點以前就開好（pool.ts），沒拿到許可的不拿來播。
 * 每一次進短影音都先是靜音（杜杜龍 2026-12-28，取代 2026-12-22 的「預設有聲音」）：按了右上角的喇叭才有聲音（靜音時畫面中間有大提示指過去；點畫面照舊是暫停、播放），這一次裡往下滑都有；換到別頁再進來又是靜音。
 */
import { IOS, now, standalone, touching } from "./env.ts";
import type { Player } from "./player/types.ts";

export type Sound = {
  muted(): boolean;
  /** 想要聲音（可能還沒被准許）。 */
  want(): boolean;
  /** 剛剛那一下就是「第一次碰到、打開聲音」（一開始就想要聲音的才有）。 */
  fresh(): boolean;
  set(muted: boolean, byHand: boolean): void;
  /** 換到這一支：要不要有聲音告訴它。 */
  on(p: Player | null): void;
  /** 要聲音，而且他點過了。 */
  sure(): boolean;
  /** 瀏覽器不准有聲音，播放器已經自己改成靜音了。 */
  refused(): void;
  /** 從別的分頁回到短影音：回到靜音。 */
  renew(): void;
};
/**
 * 靜音時的大提示「按右上角喇叭開聲音」（右上角那一顆同時塗黃）。
 * on 要等播放器都準備好、拿得到聲音許可了才是 true：太早請他按，後面幾支會沒聲音。
 */
export function tip(root: HTMLElement, on: boolean): void {
  root.querySelector<HTMLElement>(".um")!.hidden = !on;
  root.classList.toggle("qh", on);
}
export function sound(root: HTMLElement, h: { /** 一開始就想要聲音（只有順不順的考試用）。 */ loud: boolean; each(f: (p: Player) => void): void; now(): Player | null; paint(): void }): Sound {
  let want = h.loud;
  let allowed = !IOS && standalone();
  let muted = !(want && allowed);
  let at = -1e9;
  /** 只是這一支沒拿到許可：換到拿到的那一支，聲音自己回來。 */
  let once = false;
  const s: Sound = {
    muted: () => muted,
    want: () => want,
    fresh: () => now() - at < 700,
    set(on, byHand) {
      if (byHand) want = !on;
      once = false;
      muted = on;
      if (!on) allowed = true;
      h.now()?.sound(!on);
      h.paint();
    },
    on(p) {
      if (once && p?.may()) muted = once = false;
      p?.sound(!muted);
    },
    sure: () => want && allowed,
    refused() {
      muted = true;
      if (IOS && allowed) once = true;
      else allowed = false;
      h.paint();
    },
    renew() {
      want = h.loud;
      if (!want && !muted) s.set(true, false);
    },
  };
  let x = 0;
  let y = 0;
  let slid = false;
  root.addEventListener("touchstart", (e) => ([x, y, slid] = [e.touches[0]!.clientX, e.touches[0]!.clientY, false]), { capture: true, passive: true });
  root.addEventListener("touchmove", (e) => (slid ||= Math.hypot(e.touches[0]!.clientX - x, e.touches[0]!.clientY - y) > 8), { capture: true, passive: true });
  const unlock = (e: Event) => {
    if (!touching() || (IOS && slid && e.type === "touchend")) return;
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
