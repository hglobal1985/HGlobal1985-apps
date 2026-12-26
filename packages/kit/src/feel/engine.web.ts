/** 發聲和震動（網頁版）。音效是當場用程式合成的，不用下載聲音檔。 */
import { currentSkin } from "../skin/skin.tsx";
import type { SoundNote } from "../skin/types.ts";
import { audio } from "./audio";
import type { Feel } from "./feel.ts";

/** 有旋律的佈景：一直按，一個音接一個音奏下去；停這麼久沒按就從頭來。 */
const REST = 6000;
let step = 0;
let last = -REST;
/** 這一下是旋律裡的第幾個音 → 比第一個音高幾倍。 */
function pitch(tune: readonly number[]): number {
  const now = performance.now();
  if (now - last > REST) step = 0;
  last = now;
  return tune[step++ % tune.length]! / tune[0]!;
}
const BUZZ: Record<Feel, number | number[]> = { tap: 8, open: 10, close: 6, like: 18, done: [20, 40, 30], error: [30, 50, 30] };

export function react(kind: Feel, on: { sound: boolean; buzz: boolean }): void {
  if (on.buzz) {
    try {
      navigator.vibrate?.(BUZZ[kind]); // iPhone 的瀏覽器沒有震動，不會有事
    } catch {
      /* 瀏覽器不准就算了 */
    }
  }
  if (!on.sound) return;
  const { sound, tune } = currentSkin();
  ring(sound[kind], kind === "tap" && tune ? pitch(tune) : 1);
}
/** 照音符發聲；k＝整組一起高幾倍。 */
export function ring(notes: readonly SoundNote[], k = 1): void {
  const a = audio();
  if (!a) return;
  for (const n of notes) {
    const t = a.currentTime + (n.at ?? 0) + 0.005;
    const osc = a.createOscillator();
    const amp = a.createGain();
    osc.type = n.type ?? "sine";
    osc.frequency.setValueAtTime(n.from * k, t);
    if (n.to) osc.frequency.exponentialRampToValueAtTime(n.to * k, t + n.len);
    amp.gain.setValueAtTime(0.0001, t);
    amp.gain.exponentialRampToValueAtTime(n.gain ?? 0.05, t + 0.008);
    amp.gain.exponentialRampToValueAtTime(0.0001, t + n.len);
    osc.connect(amp).connect(a.destination);
    osc.start(t);
    osc.stop(t + n.len + 0.02);
  }
}
