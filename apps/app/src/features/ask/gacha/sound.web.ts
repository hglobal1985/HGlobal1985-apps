/**
 * 扭蛋的音樂和音效（網頁版）：全部當場合成，不用下載。和背景音樂共用同一個發聲器（@kit/feel/audio），人離開 App 會馬上停。
 * 要不要出聲由 index.tsx 看靜音鈕決定；這裡只管怎麼發出聲音。
 */
import { audio } from "@kit/feel/audio";
import { getPrefs } from "@kit/store";
import type { GachaSound, Sfx, Volume } from "./sound-types.ts";
import { BEAT, LOOP, tuneAt } from "./tune.ts";

/** 一條聲音：dry＝直接出去的、wet＝有回音的，都經過 vol 才出去，調大小聲時回音跟著一起變。 */
type Bus = { dry: GainNode; wet: GainNode; vol: GainNode };
type Net = { ctx: AudioContext; out: GainNode; fx: Bus; song: Bus; noise: AudioBuffer };
/** 整體多大聲；SONG＝音樂 100% 時再乘多少。各自幾成由後台調（ask-rules.ts 的 songVol、sfxVol）。 */
const [LOUD, SONG] = [0.8, 0.8];
/** 音樂一次先排好這麼久以後的，隔這麼久再來排。 */
const [AHEAD, AGAIN] = [0.35, 120];
const hz = (midi: number): number => 440 * 2 ** ((midi - 69) / 12);

function bus(ctx: AudioContext, out: AudioNode, loud: number): Bus {
  const [dry, wet, vol] = [ctx.createGain(), ctx.createGain(), ctx.createGain()];
  vol.gain.value = loud;
  dry.connect(vol).connect(out);
  for (const [time, back] of [[0.097, 0.34], [0.163, 0.3]] as const) {
    const d = ctx.createDelay(0.4);
    const f = ctx.createBiquadFilter();
    const g = ctx.createGain();
    d.delayTime.value = time;
    f.type = "lowpass";
    f.frequency.value = 3400;
    g.gain.value = back;
    wet.connect(d).connect(f).connect(g).connect(d);
    f.connect(vol);
  }
  return { dry, wet, vol };
}
export function createSound(): GachaSound {
  let net: Net | null = null;
  let playing = false;
  let timer = 0;
  /** 下一個音是第幾格、第 0 格是什麼時候。 */
  let slot = 0;
  let from = 0;
  let lastHit = 0;
  let level: Volume = { song: 1, sfx: 1 };

  function on(): Net | null {
    const ctx = audio();
    if (!ctx) return null;
    if (net?.ctx === ctx) return net;
    const out = ctx.createGain();
    out.gain.value = LOUD;
    // 好幾個聲音疊在一起也不會破音。
    const tame = ctx.createDynamicsCompressor();
    tame.threshold.value = -14;
    tame.ratio.value = 5;
    out.connect(tame).connect(ctx.destination);
    const fx = bus(ctx, out, level.sfx);
    const song = bus(ctx, out, 0);
    const noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const data = noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    return (net = { ctx, out, fx, song, noise });
  }
  type ToneHow = { to?: number; type?: OscillatorType; rise?: number; wet?: number; into?: Bus };
  /** 一個音：從 f 滑到 to，gain 多大聲，len 幾秒聽不見。 */
  function tone(n: Net, t: number, f: number, len: number, gain: number, { to, type = "sine", rise = 0.004, wet = 0, into = n.fx }: ToneHow = {}): void {
    const osc = n.ctx.createOscillator();
    const amp = n.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(f, t);
    if (to) osc.frequency.exponentialRampToValueAtTime(to, t + len);
    amp.gain.setValueAtTime(0.0001, t);
    amp.gain.exponentialRampToValueAtTime(gain, t + rise);
    amp.gain.exponentialRampToValueAtTime(0.0001, t + len);
    osc.connect(amp).connect(into.dry);
    if (wet) {
      const send = n.ctx.createGain();
      send.gain.value = wet;
      amp.connect(send).connect(into.wet);
    }
    osc.start(t);
    osc.stop(t + len + 0.02);
  }
  /** 沙沙聲：從 f 掃到 to。 */
  function hiss(n: Net, t: number, f: number, len: number, gain: number, { to, q = 1, type = "bandpass", rise = 0.003, into = n.fx }: { to?: number; q?: number; type?: BiquadFilterType; rise?: number; into?: Bus } = {}): void {
    const src = n.ctx.createBufferSource();
    const band = n.ctx.createBiquadFilter();
    const amp = n.ctx.createGain();
    src.buffer = n.noise;
    src.loop = true;
    band.type = type;
    band.Q.value = q;
    band.frequency.setValueAtTime(f, t);
    if (to) band.frequency.exponentialRampToValueAtTime(to, t + len);
    amp.gain.setValueAtTime(0.0001, t);
    amp.gain.exponentialRampToValueAtTime(gain, t + rise);
    amp.gain.exponentialRampToValueAtTime(0.0001, t + len);
    src.connect(band).connect(amp).connect(into.dry);
    src.start(t, Math.random() * 0.6);
    src.stop(t + len + 0.02);
  }
  /** 木琴：敲一下，上面有一點點高音。 */
  function mallet(n: Net, t: number, f: number, gain: number, into?: Bus): void {
    tone(n, t, f, 0.55, gain, { wet: 0.3, into });
    tone(n, t, f * 3.98, 0.12, gain * 0.28, { into });
  }
  const bell = (n: Net, t: number, f: number, gain: number): void => (tone(n, t, f, 1.1, gain, { wet: 0.5 }), tone(n, t, f * 2.76, 0.4, gain * 0.25));

  const SFX: Record<Sfx, (n: Net, t: number) => void> = {
    // 大按鈕：按下去「喀」、彈起來「噠」。
    press(n, t) {
      tone(n, t, 210, 0.11, 0.42, { to: 70, type: "triangle" });
      hiss(n, t, 1800, 0.04, 0.3, { q: 0.8 });
      hiss(n, t + 0.09, 3200, 0.03, 0.16, { q: 1.4 });
    },
    // 搖：越來越快、越來越高的木琴，後面有風聲往上掃。
    mix(n, t) {
      const up = [60, 64, 67, 72, 64, 67, 72, 76, 67, 72, 76, 79, 72, 76, 79, 84];
      let at = t + 0.05;
      up.forEach((m, i) => {
        mallet(n, at, hz(m), 0.09 + i * 0.006);
        at += 0.1 - i * 0.0034;
      });
      hiss(n, t, 350, 1.25, 0.12, { to: 5200, q: 1.6, rise: 0.9 });
    },
    // 彈出一顆：咻～往上滑。
    lift(n, t) {
      tone(n, t, 280, 0.42, 0.2, { to: 1500, type: "triangle", wet: 0.3 });
      hiss(n, t, 900, 0.4, 0.2, { to: 5200, q: 0.9, rise: 0.12 });
      tone(n, t, 130, 0.14, 0.4, { to: 60 });
    },
    // 打開：啵！加一段小號角、亮晶晶和拍手。
    open(n, t) {
      tone(n, t, 260, 0.09, 0.5, { to: 1100 });
      hiss(n, t, 2400, 0.07, 0.5, { q: 0.7 });
      tone(n, t + 0.02, 95, 0.3, 0.45, { to: 45 });
      [[0.06, 72], [0.15, 76], [0.24, 79], [0.36, 84]].forEach(([d, m]) => {
        mallet(n, t + d!, hz(m!), 0.24);
        tone(n, t + d!, hz(m! - 12), 0.26, 0.055, { type: "sawtooth", rise: 0.012, wet: 0.2 });
      });
      for (const m of [72, 76, 79, 84]) tone(n, t + 0.48, hz(m), 1.15, 0.05, { type: "triangle", rise: 0.015, wet: 0.35 });
      for (let i = 0; i < 12; i++) bell(n, t + 0.45 + i * 0.065, hz([96, 100, 103, 108][i % 4]! - (i % 3 === 0 ? 12 : 0)), 0.045);
      for (let i = 0; i < 26; i++) hiss(n, t + 0.4 + Math.random() * 1.1, 1200 + Math.random() * 900, 0.05, 0.05 + Math.random() * 0.06, { q: 1.1 });
    },
    // 紙條攤開。
    card(n, t) {
      hiss(n, t, 4200, 0.16, 0.1, { to: 2200, type: "highpass", rise: 0.03 });
    },
    // 題目飛進輸入框：咻，咚。
    fly(n, t) {
      hiss(n, t, 4200, 0.26, 0.13, { to: 900, q: 1.1, rise: 0.05 });
      tone(n, t + 0.3, 620, 0.1, 0.26, { to: 980, wet: 0.25 });
      mallet(n, t + 0.36, hz(88), 0.14);
    },
    list(n, t) {
      [76, 79, 84].forEach((m, i) => mallet(n, t + i * 0.05, hz(m), 0.1));
    },
  };
  const play = (name: Sfx): void => {
    const n = getPrefs().sound ? on() : null;
    if (!n) return;
    SFX[name](n, n.ctx.currentTime + 0.01);
    // 抽的時候音樂退到後面，打開以後再回來。
    if (name === "mix") swell(n, 0.35, 0.15);
    if (name === "open") swell(n, 1, 1.4);
  };
  function swell(n: Net, k: number, slow: number): void {
    if (playing) n.song.vol.gain.setTargetAtTime(SONG * level.song * k, n.ctx.currentTime, slow / 3);
  }
  /** 排接下來那一小段的音。 */
  function plan(): void {
    if (!playing) return;
    timer = window.setTimeout(plan, AGAIN);
    const n = on();
    if (!n || n.ctx.state !== "running") return void (from = 0);
    const now = n.ctx.currentTime;
    // 剛開始、或剛剛離開 App 回來：從現在接著放，不要把漏掉的一次補完。
    if (!from || from + slot * BEAT < now - 0.05) from = now + 0.06 - slot * BEAT;
    for (; from + slot * BEAT < now + AHEAD; slot++) {
      const t = from + slot * BEAT;
      for (const x of tuneAt(slot % LOOP)) {
        const f = hz(x.m);
        if (x.by === "lead") mallet(n, t, f, 0.2 * x.g, n.song);
        else if (x.by === "pluck") tone(n, t, f, 0.2, 0.085 * x.g, { type: "triangle", into: n.song });
        else if (x.by === "bass") tone(n, t, f, 0.26, 0.3 * x.g, { type: "triangle", rise: 0.008, into: n.song });
        else if (x.by === "wood") tone(n, t, 1150, 0.05, 0.13 * x.g, { to: 820, into: n.song });
        else hiss(n, t, 6800, 0.045, 0.07 * x.g, { type: "highpass", into: n.song });
      }
    }
  }
  const sound: GachaSound = {
    volume(to) {
      level = to;
      if (!net) return;
      net.fx.vol.gain.setTargetAtTime(to.sfx, net.ctx.currentTime, 0.03);
      swell(net, 1, 0.1);
    },
    music(want) {
      if (want === playing) return;
      playing = want;
      clearTimeout(timer);
      if (!want) return void net?.song.vol.gain.setTargetAtTime(0, net.ctx.currentTime, 0.06);
      const n = on();
      if (n) n.song.vol.gain.setTargetAtTime(SONG * level.song, n.ctx.currentTime, 0.2);
      from = 0;
      plan();
    },
    play,
    hit(power) {
      const now = performance.now();
      if (now - lastHit < 22 || !getPrefs().sound) return;
      lastHit = now;
      const n = on();
      if (!n) return;
      const t = n.ctx.currentTime;
      // 硬塑膠：很短的「喀」，每一下高低都不一樣。
      const f = 1500 + Math.random() * 1500;
      hiss(n, t, f * 1.5, 0.028, 0.1 + power * 0.34, { q: 1.5 });
      tone(n, t, f * 0.62, 0.045, 0.05 + power * 0.15, { to: f * 0.4, type: "triangle" });
    },
    tap(n, boom) {
      const at = getPrefs().sound ? on() : null;
      if (!at) return;
      const t = at.ctx.currentTime;
      if (!n) return tone(at, t, 300, 0.09, 0.14, { to: 180 });
      // 啵！再接一個木琴，連續點就一路往上爬。
      const m = [72, 76, 79, 84, 88][n - 1] ?? [84, 88, 91][n % 3]!;
      tone(at, t, 240 + Math.min(n, 8) * 40, 0.1, 0.34, { to: 900 + Math.min(n, 8) * 160, wet: 0.15 });
      mallet(at, t + 0.03, hz(m), 0.2);
      if (!boom) return;
      for (let i = 0; i < 6; i++) bell(at, t + 0.06 + i * 0.05, hz([88, 91, 96, 100, 103, 108][i]!), 0.06);
      hiss(at, t, 900, 0.5, 0.14, { to: 6000, q: 0.9, rise: 0.05 });
    },
    tick(i) {
      const n = getPrefs().sound ? on() : null;
      if (!n) return;
      const t = n.ctx.currentTime;
      mallet(n, t, hz([79, 83, 86][i] ?? 86), 0.26);
      tone(n, t, 1300, 0.05, 0.22, { to: 800 });
      hiss(n, t, 2600, 0.03, 0.2, { q: 1.4 });
    },
    stop() {
      sound.music(false);
      const old = net;
      net = null;
      // 收一下尾巴再拆掉。
      if (old) old.out.gain.setTargetAtTime(0, old.ctx.currentTime, 0.12), setTimeout(() => old.out.disconnect(), 900);
    },
  };
  return sound;
}
