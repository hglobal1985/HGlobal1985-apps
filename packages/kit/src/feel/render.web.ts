/** 照譜把一首背景音樂合成出來（在瀏覽器自己的聲音執行緒算，不會卡畫面）。 */
import type { SongId } from "../../../shared/src/music.ts";
import type { Note } from "./score.ts";
import { notesOf } from "./songs.ts";

const TAIL = 2.5;
type Net = { ctx: OfflineAudioContext; dry: AudioNode; wet: AudioNode; noise: AudioBuffer };
type Tone = { type: OscillatorType; ratio: number; gain: number; /** 幾秒聽不見。 */ fade: number };
/** 一種樂器＝幾個疊在一起的音，各自多快消失。 */
const VOICES: Record<Exclude<Note["by"], "shaker" | "wood" | "jingle" | "whistle">, { tones: Tone[]; attack: number; gain: number; wet: number }> = {
  mallet: { tones: [{ type: "sine", ratio: 1, gain: 1, fade: 0.9 }, { type: "sine", ratio: 3.98, gain: 0.22, fade: 0.16 }, { type: "sine", ratio: 9.2, gain: 0.05, fade: 0.05 }], attack: 0.003, gain: 0.3, wet: 0.35 },
  bell: { tones: [{ type: "sine", ratio: 1, gain: 1, fade: 1.5 }, { type: "sine", ratio: 2.76, gain: 0.2, fade: 0.6 }, { type: "sine", ratio: 5.4, gain: 0.06, fade: 0.2 }], attack: 0.003, gain: 0.2, wet: 0.5 },
  keys: { tones: [{ type: "sine", ratio: 1, gain: 1, fade: 1.3 }, { type: "triangle", ratio: 2, gain: 0.12, fade: 0.5 }, { type: "sine", ratio: 1.003, gain: 0.6, fade: 1.1 }], attack: 0.012, gain: 0.1, wet: 0.3 },
  pluck: { tones: [{ type: "triangle", ratio: 1, gain: 1, fade: 0.42 }, { type: "triangle", ratio: 2.002, gain: 0.3, fade: 0.2 }], attack: 0.003, gain: 0.1, wet: 0.2 },
  bass: { tones: [{ type: "sine", ratio: 1, gain: 1, fade: 0.9 }, { type: "triangle", ratio: 1, gain: 0.35, fade: 0.4 }], attack: 0.01, gain: 0.3, wet: 0 },
};

export async function renderSong(id: SongId): Promise<AudioBuffer> {
  const { notes, seconds } = notesOf(id);
  const Ctor = window.OfflineAudioContext ?? (window as unknown as { webkitOfflineAudioContext: typeof OfflineAudioContext }).webkitOfflineAudioContext;
  const make = (rate: number) => new Ctor(1, Math.ceil((seconds + TAIL) * rate), rate);
  let ctx: OfflineAudioContext;
  try {
    ctx = make(24_000); // 背景音樂不用很細，省一半記憶體
  } catch {
    ctx = make(44_100); // 舊的 iPhone 只收這個
  }
  const net = room(ctx);
  for (let i = 0; i < notes.length; i += 60) {
    for (const n of notes.slice(i, i + 60)) play(net, n);
    await new Promise((r) => setTimeout(r, 0)); // 一次排一點，畫面才不會頓
  }
  const out = await new Promise<AudioBuffer>((ok, no) => {
    ctx.oncomplete = (e) => ok(e.renderedBuffer);
    void ctx.startRendering()?.catch?.(no);
  });
  return wrap(ctx, out, seconds);
}
/** 尾巴的餘音疊回開頭：一直重播也聽不出接縫。 */
function wrap(ctx: BaseAudioContext, raw: AudioBuffer, seconds: number): AudioBuffer {
  const whole = Math.round(seconds * raw.sampleRate);
  const from = raw.getChannelData(0);
  const buf = ctx.createBuffer(1, whole, raw.sampleRate);
  const to = buf.getChannelData(0);
  to.set(from.subarray(0, whole));
  for (let i = whole; i < from.length; i++) to[i - whole]! += from[i]!;
  return buf;
}
/** 一點點房間的回音：兩條不一樣長的延遲，越來越悶。 */
function room(ctx: OfflineAudioContext): Net {
  const dry = ctx.createGain();
  const wet = ctx.createGain();
  const soft = ctx.createBiquadFilter();
  soft.type = "lowpass";
  soft.frequency.value = 7000;
  const tame = ctx.createDynamicsCompressor();
  tame.threshold.value = -16;
  tame.ratio.value = 3;
  dry.connect(soft).connect(tame).connect(ctx.destination);
  for (const [time, back] of [[0.113, 0.36], [0.181, 0.32]] as const) {
    const d = ctx.createDelay(0.5);
    const f = ctx.createBiquadFilter();
    const g = ctx.createGain();
    d.delayTime.value = time;
    f.type = "lowpass";
    f.frequency.value = 2600;
    g.gain.value = back;
    wet.connect(d).connect(f).connect(g).connect(d);
    f.connect(soft);
  }
  const noise = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * 0.12), ctx.sampleRate);
  const x = noise.getChannelData(0);
  let seed = 7;
  for (let i = 0; i < x.length; i++) x[i] = ((seed = (seed * 16_807) % 2_147_483_647) / 2_147_483_647) * 2 - 1;
  return { ctx, dry, wet, noise };
}
function play(net: Net, n: Note): void {
  if (n.by === "shaker") return hit(net, n, 5200, 0.045, 0.07);
  if (n.by === "wood") return hit(net, n, 1500, 0.05, 0.1, 6);
  // 雪橇鈴：兩個很高、很窄的沙沙聲疊在一起，尾巴長一點。
  if (n.by === "jingle") return (hit(net, n, 7600, 0.09, 0.05, 5), hit(net, n, 9800, 0.06, 0.04, 5));
  if (n.by === "whistle") return whistle(net, n);
  const v = VOICES[n.by];
  for (const t of v.tones) {
    const top = v.gain * t.gain * n.g;
    const end = n.t + Math.min(t.fade, Math.max(0.12, n.len * 1.6));
    note(net, t.type, n.f * t.ratio, n.t, end, v.attack, top, v.wet);
  }
}
/** 從 0 開始的音量。預設是 1：第一個取樣點會用 1 發出聲音，聽起來就是「啪」一下。 */
function shut(ctx: BaseAudioContext): GainNode {
  const g = ctx.createGain();
  g.gain.value = 0;
  return g;
}
function note(net: Net, type: OscillatorType, f: number, from: number, to: number, attack: number, top: number, wetness: number): void {
  const { ctx, dry, wet } = net;
  if (f > ctx.sampleRate / 2.2) return;
  const osc = ctx.createOscillator();
  const amp = shut(ctx);
  osc.type = type;
  osc.frequency.value = f;
  amp.gain.setValueAtTime(0, from);
  amp.gain.linearRampToValueAtTime(top, from + attack);
  amp.gain.setTargetAtTime(0, from + attack, (to - from) / 4.6);
  osc.connect(amp).connect(dry);
  if (wetness) send(net, amp, wetness, wet);
  osc.start(from);
  osc.stop(to + 0.05);
}
const sends = new WeakMap<BaseAudioContext, Map<number, GainNode>>();
function send({ ctx }: Net, from: AudioNode, amount: number, wet: AudioNode): void {
  const mine = sends.get(ctx) ?? new Map<number, GainNode>();
  sends.set(ctx, mine);
  let g = mine.get(amount);
  if (!g) {
    g = ctx.createGain();
    g.gain.value = amount;
    g.connect(wet);
    mine.set(amount, g);
  }
  from.connect(g);
}
/** 口哨：一個音、後半段微微抖動，頭尾都是圓的。 */
function whistle(net: Net, n: Note): void {
  const { ctx, dry, wet } = net;
  const osc = ctx.createOscillator();
  const amp = shut(ctx);
  const shake = ctx.createOscillator();
  const depth = shut(ctx);
  const end = n.t + n.len * 0.94;
  osc.frequency.setValueAtTime(n.f * 0.985, n.t);
  osc.frequency.linearRampToValueAtTime(n.f, n.t + 0.05);
  shake.frequency.value = 5.2;
  depth.gain.setValueAtTime(0, n.t);
  depth.gain.linearRampToValueAtTime(n.f * 0.006, end);
  shake.connect(depth).connect(osc.frequency);
  amp.gain.setValueAtTime(0, n.t);
  amp.gain.linearRampToValueAtTime(0.16 * n.g, n.t + 0.035);
  amp.gain.linearRampToValueAtTime(0.11 * n.g, end - 0.02);
  amp.gain.linearRampToValueAtTime(0, end + 0.05);
  osc.connect(amp).connect(dry);
  send(net, amp, 0.45, wet);
  for (const o of [osc, shake]) {
    o.start(n.t);
    o.stop(end + 0.06);
  }
}
function hit({ ctx, dry, noise }: Net, n: Note, f: number, len: number, gain: number, q = 0.8): void {
  const src = ctx.createBufferSource();
  const band = ctx.createBiquadFilter();
  const amp = shut(ctx);
  src.buffer = noise;
  band.type = q > 2 ? "bandpass" : "highpass";
  band.frequency.value = f;
  band.Q.value = q;
  amp.gain.setValueAtTime(gain * n.g, n.t);
  amp.gain.setTargetAtTime(0, n.t, len / 3);
  src.connect(band).connect(amp).connect(dry);
  src.start(n.t);
  src.stop(n.t + len * 2);
}
