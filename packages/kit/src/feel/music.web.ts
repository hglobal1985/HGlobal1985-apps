/**
 * 背景音樂（網頁版）。合成的那幾首當場算、自己上傳的抓下來，都先變成一整段聲音再播：
 * 不用 <audio>，iPhone 才不會停掉會員自己在聽的音樂，靜音鍵也管得到它。
 */
import { type MusicItem, musicUrl } from "../../../shared/src/music.ts";
import { audio, keepAwake } from "./audio";
import type { MusicPlayer } from "./music-types.ts";

const IN = 1.8;
const OUT = 0.5;
/** 音量 100 也只有原本的一半大：這是背景，不能蓋過人說話。 */
const loud = (volume: number) => (volume / 100) ** 1.4 * 0.5;
/** 算好的聲音留著，輪到同一首不用重算（一首約 7 MB，三首都留）；自己上傳的比較大，只留正在播的那一首。 */
const own = new Map<string, Promise<AudioBuffer>>();
let kept: { id: string; buf: Promise<AudioBuffer> } | null = null;
function soundOf(x: MusicItem): Promise<AudioBuffer> {
  if (x.song) {
    const had = own.get(x.id);
    if (had) return had;
    const buf = import("./render").then((m) => m.renderSong(x.song!));
    own.set(x.id, buf);
    buf.catch(() => own.delete(x.id));
    return buf;
  }
  if (kept?.id !== x.id) {
    const buf = load(musicUrl(x.key!));
    kept = { id: x.id, buf };
    buf.catch(() => kept?.buf === buf && (kept = null));
  }
  return kept!.buf;
}
async function load(url: string): Promise<AudioBuffer> {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`音樂抓不到（${r.status}）`);
  const data = await r.arrayBuffer();
  const Ctor = window.OfflineAudioContext ?? (window as unknown as { webkitOfflineAudioContext: typeof OfflineAudioContext }).webkitOfflineAudioContext;
  let ctx: OfflineAudioContext;
  try {
    ctx = new Ctor(1, 1, 24_000);
  } catch {
    ctx = new Ctor(1, 1, 44_100);
  }
  return new Promise((ok, no) => void ctx.decodeAudioData(data, ok, no)?.catch?.(no));
}

type Playing = { src: AudioBufferSourceNode; amp: GainNode; buf: AudioBuffer; from: number; at: number };
function start(ctx: AudioContext, buf: AudioBuffer, from: number, volume: number, times: number, ended: () => void): Playing {
  const src = ctx.createBufferSource();
  const amp = ctx.createGain();
  src.buffer = buf;
  src.loop = times > 1;
  amp.gain.setValueAtTime(0, ctx.currentTime);
  amp.gain.linearRampToValueAtTime(loud(volume), ctx.currentTime + IN);
  src.connect(amp).connect(ctx.destination);
  src.onended = ended;
  src.start(0, from % buf.duration);
  if (times > 1) src.stop(ctx.currentTime + buf.duration * times - from);
  return { src, amp, buf, from, at: ctx.currentTime };
}
function stop(ctx: AudioContext, p: Playing): number {
  const t = ctx.currentTime;
  p.src.onended = null;
  p.amp.gain.cancelScheduledValues(t);
  p.amp.gain.setTargetAtTime(0, t, OUT / 4);
  p.src.stop(t + OUT);
  return p.from + t - p.at;
}

/** 正在播哪一首、播到哪裡。 */
let list: readonly MusicItem[] = [];
let volume = 0;
let want = false;
let no = -1;
let spot = 0;
let now: Playing | null = null;
let turn = 0;
/** 碰過螢幕了：瀏覽器才准出聲。 */
let touched = false;
const TOUCH = ["pointerup", "touchend", "keydown"];
const onTouch = () => {
  touched = true;
  // iPhone 上捲動完放開手指不算「按了」，聲音還是開不了：真的開了才不再聽。
  if (audio()?.state === "running") TOUCH.forEach((k) => removeEventListener(k, onTouch, true));
  void go();
};
let listening = false;
const listen = () => {
  if (listening) return;
  listening = true;
  TOUCH.forEach((k) => addEventListener(k, onTouch, { capture: true, passive: true }));
};
const timesOf = (x: MusicItem) => (x.song ? 2 : 1);

async function go(): Promise<void> {
  if (!want || now || !list.length) return;
  if (!touched && !navigator.userActivation?.hasBeenActive) return listen();
  const me = ++turn;
  if (no < 0 || no >= list.length) [no, spot] = [Math.floor(Math.random() * list.length), 0];
  const x = list[no]!;
  let buf: AudioBuffer;
  try {
    buf = await soundOf(x);
  } catch {
    if (me === turn && want && list.length > 1) skip(me, 20_000); // 這一首壞了：等一下換下一首
    return;
  }
  const ctx = me === turn && want && !now ? audio() : null;
  if (!ctx) return;
  keepAwake(true);
  now = start(ctx, buf, spot, volume, timesOf(x), () => {
    now = null;
    skip(turn, 900);
  });
}
function skip(me: number, wait: number): void {
  no = (no + 1) % list.length;
  spot = 0;
  setTimeout(() => me === turn && void go(), wait);
}
function hush(): void {
  turn++;
  const ctx = now && audio();
  if (now && ctx) spot = stop(ctx, now) % (now.buf.duration * timesOf(list[no] ?? { song: undefined } as unknown as MusicItem));
  now = null;
  keepAwake(false);
}

export const music: MusicPlayer = {
  play(next, vol) {
    const id = list[no]?.id;
    const key = (l: readonly MusicItem[]) => l.map((x) => x.id).join();
    if (key(next) !== key(list)) {
      if (now) hush();
      list = next;
      no = list.findIndex((x) => x.id === id);
      if (no < 0) spot = 0;
    }
    if (vol !== volume && now) now.amp.gain.setTargetAtTime(loud(vol), now.src.context.currentTime, 0.2);
    volume = vol;
    want = true;
    void go();
  },
  pause() {
    // 本來就停著：不要動，正在試聽的那一首還要用喇叭（keepAwake 只有一個開關）。
    if (!want && !now) return;
    want = false;
    hush();
  },
  preview(item, vol, on) {
    music.pause();
    const ctx = audio();
    let p: Playing | null = null;
    let off = false;
    if (!ctx) return (on.done(false), () => undefined);
    keepAwake(true);
    const end = (ok: boolean) => {
      if (off) return;
      off = true;
      keepAwake(false);
      on.done(ok);
    };
    soundOf(item).then(
      (buf) => {
        if (off) return;
        p = start(ctx, buf, 0, vol, 1, () => end(true));
        on.ready();
      },
      () => end(false),
    );
    return () => {
      if (p) stop(ctx, p);
      p = null;
      end(true);
    };
  },
};
