/** 這台手機是什麼、記得住什麼。讀不到一律當作沒有，不可以讓整個短影音停住。 */
import { appleWeb } from "../../../../packages/shared/src/watch/yt-poke.ts";

const ua = navigator.userAgent;
/** 蘋果的手機和平板（平板會說自己是 Mac，用「有沒有觸控」分辨）。 */
export const IOS = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
/** 蘋果的瀏覽器核心（Mac 的 Safari 也算）：YouTube 要催一下才會動。 */
export const APPLE = appleWeb(ua, navigator.maxTouchPoints);
export const standalone = (): boolean => (navigator as { standalone?: boolean }).standalone === true || matchMedia("(display-mode: standalone)").matches;
export const calm = (): boolean => matchMedia("(prefers-reduced-motion: reduce)").matches;

/** 使用者碰過畫面了沒（瀏覽器規定碰過才准出聲音）。舊瀏覽器問不到就當作還沒。 */
type Active = { hasBeenActive: boolean; isActive: boolean };
const active = () => (navigator as { userActivation?: Active }).userActivation;
export const touched = (): boolean => active()?.hasBeenActive ?? false;
/** 就在「碰到的這一刻」：只有這一刻叫播放器開聲音才算數。 */
export const touching = (): boolean => active()?.isActive ?? true;

export function recall(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}
export function remember(key: string, v: string | null): void {
  try {
    if (v === null) localStorage.removeItem(key);
    else localStorage.setItem(key, v);
  } catch {
    /* 存不了就只在這次有效 */
  }
}
export const cookie = (name: string): string | null => new RegExp(`(?:^|; )${name}=([^;]*)`).exec(document.cookie)?.[1] ?? null;

export const now = (): number => performance.now();
/** 空下來再做；不支援的瀏覽器就等一下。 */
export function later(f: () => void, ms = 300): void {
  const ric = (window as { requestIdleCallback?: (f: () => void, o: { timeout: number }) => void }).requestIdleCallback;
  setTimeout(() => (ric ? ric(f, { timeout: 1500 }) : f()), ms);
}
