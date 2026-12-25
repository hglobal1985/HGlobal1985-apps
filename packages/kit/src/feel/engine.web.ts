/** 發聲和震動（網頁版）。音效是當場用程式合成的，不用下載聲音檔。 */
import type { Feel } from "./feel.ts";

type Note = { from: number; to?: number; at?: number; len: number; type?: OscillatorType; gain?: number };
/** 樣品定下來的幾個聲音（杜杜龍聽過的）。 */
const SOUNDS: Record<Feel, Note[]> = {
  tap: [{ from: 520, to: 700, len: 0.06, gain: 0.05 }],
  open: [{ from: 440, to: 660, len: 0.1, gain: 0.05 }],
  close: [{ from: 620, to: 430, len: 0.09, gain: 0.04 }],
  like: [
    { from: 660, to: 990, len: 0.12, gain: 0.08 },
    { from: 1320, at: 0.07, len: 0.12, gain: 0.04 },
  ],
  done: [523, 659, 784, 1047].map((from, i) => ({ from, at: i * 0.09, len: 0.22, type: "triangle" as const, gain: 0.1 })),
  error: [{ from: 300, to: 220, len: 0.16, gain: 0.06 }],
};
const BUZZ: Record<Feel, number | number[]> = { tap: 8, open: 10, close: 6, like: 18, done: [20, 40, 30], error: [30, 50, 30] };

let ctx: AudioContext | null = null;
function audio(): AudioContext | null {
  const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  ctx ??= new Ctor();
  if (ctx.state !== "running") void ctx.resume().catch(() => undefined);
  return ctx;
}
export function react(kind: Feel, on: { sound: boolean; buzz: boolean }): void {
  if (on.buzz) {
    try {
      navigator.vibrate?.(BUZZ[kind]); // iPhone 的瀏覽器沒有震動，不會有事
    } catch {
      /* 瀏覽器不准就算了 */
    }
  }
  if (!on.sound) return;
  const a = audio();
  if (!a) return;
  for (const n of SOUNDS[kind]) {
    const t = a.currentTime + (n.at ?? 0) + 0.005;
    const osc = a.createOscillator();
    const amp = a.createGain();
    osc.type = n.type ?? "sine";
    osc.frequency.setValueAtTime(n.from, t);
    if (n.to) osc.frequency.exponentialRampToValueAtTime(n.to, t + n.len);
    amp.gain.setValueAtTime(0.0001, t);
    amp.gain.exponentialRampToValueAtTime(n.gain ?? 0.05, t + 0.008);
    amp.gain.exponentialRampToValueAtTime(0.0001, t + n.len);
    osc.connect(amp).connect(a.destination);
    osc.start(t);
    osc.stop(t + n.len + 0.02);
  }
}
