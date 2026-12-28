/**
 * 背景音樂（網頁版）。合成的那幾首當場算、自己上傳的抓下來，都先變成一整段聲音再播：
 * 不用 <audio>，iPhone 才不會停掉會員自己在聽的音樂，靜音鍵也管得到它。
 */
import { type MusicItem, musicUrl } from "../../../shared/src/music.ts";
import { kv } from "../store/kv";
import { audio, keepAwake } from "./audio";
import { awayNow, onAway } from "./away.web.ts";
import { pickSong } from "./music-order.ts";
import type { MusicPlayer } from "./music-types.ts";

const IN = 0.5;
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

/** 開頭那一小段（只有自己合成的歌有）：很快就算好，先放這一段，整首算好了再接上去。 */
const heads = new Map<string, Promise<AudioBuffer>>();
function headOf(x: MusicItem): Promise<AudioBuffer> {
  const had = heads.get(x.id);
  if (had) return had;
  const buf = import("./render").then((m) => m.renderSong(x.song!, m.HEAD));
  heads.set(x.id, buf);
  buf.catch(() => heads.delete(x.id));
  return buf;
}
/** 整首已經算好、抓好的才有；還沒好就是 null。 */
const done = new Map<string, AudioBuffer>();
const whole = (x: MusicItem): Promise<AudioBuffer> =>
  soundOf(x).then((b) => {
    // 自己上傳的比較大，只記現在這一首。
    for (const id of done.keys()) if (!own.has(id)) done.delete(id);
    done.set(x.id, b);
    return b;
  });

/** 接起來的地方：兩段一模一樣，疊 0.05 秒換過去。 */
const JOIN = 0.05;
type Playing = { ctx: AudioContext; srcs: AudioBufferSourceNode[]; amp: GainNode; from: number; at: number };
function start(ctx: AudioContext, buf: AudioBuffer, from: number, volume: number, ended: (() => void) | null): Playing {
  const amp = ctx.createGain();
  amp.gain.setValueAtTime(0, ctx.currentTime);
  amp.gain.linearRampToValueAtTime(loud(volume), ctx.currentTime + IN);
  amp.connect(ctx.destination);
  const p: Playing = { ctx, srcs: [], amp, from, at: ctx.currentTime };
  add(p, buf, p.at, from, ended);
  return p;
}
/** 在 when 這一刻，從第 from 秒開始放這一段。 */
function add(p: Playing, buf: AudioBuffer, when: number, from: number, ended: (() => void) | null, soft = false): void {
  const src = p.ctx.createBufferSource();
  src.buffer = buf;
  if (soft) {
    const g = p.ctx.createGain();
    g.gain.setValueAtTime(0, when);
    g.gain.linearRampToValueAtTime(1, when + JOIN);
    src.connect(g).connect(p.amp);
  } else src.connect(p.amp);
  src.onended = ended;
  src.start(when, Math.min(from, buf.duration));
  p.srcs.push(src);
}
const spotOf = (p: Playing): number => p.from + p.ctx.currentTime - p.at;
function stop(p: Playing): number {
  const t = p.ctx.currentTime;
  p.amp.gain.cancelScheduledValues(t);
  p.amp.gain.setTargetAtTime(0, t, OUT / 4);
  for (const s of p.srcs) {
    s.onended = null;
    s.stop(t + OUT);
  }
  return spotOf(p);
}

/** 正在播哪一首、播到哪裡。 */
let list: readonly MusicItem[] = [];
let volume = 0;
let want = false;
let item: MusicItem | null = null;
let spot = 0;
let now: Playing | null = null;
let turn = 0;
/** 可以出聲了：碰過螢幕，或這個瀏覽器本來就准。 */
let touched = false;
const TOUCH = ["pointerup", "touchend", "keydown"];
let listening = false;
const onTouch = () => {
  touched = true;
  // iPhone 上捲動完放開手指不算「按了」，聲音還是開不了：真的開了才不再聽。
  if (audio()?.state === "running") {
    listening = false;
    TOUCH.forEach((k) => removeEventListener(k, onTouch, true));
  }
  void go();
};
const listen = () => {
  if (listening) return;
  listening = true;
  TOUCH.forEach((k) => addEventListener(k, onTouch, { capture: true, passive: true }));
};
/** 還沒碰過螢幕：Chrome 對裝在桌面的、常來的網站會直接放行，先問一次。蘋果一律要先碰，不用問。 */
let asked = false;
function ask(): void {
  if (asked || !("userAgentData" in navigator)) return;
  asked = true;
  const ctx = audio();
  if (!ctx) return;
  const look = () => {
    if (ctx.state !== "running" || touched) return;
    touched = true;
    void go();
  };
  look();
  setTimeout(look, 200);
}

const HEARD = "hg_tunes";
const heardNow = (): string[] => (kv.get(HEARD) ?? "").split("|").filter(Boolean);
/** 換下一首：抽一首，馬上先準備開頭。 */
function next(): void {
  const got = pickSong(list.map((x) => x.id), heardNow());
  item = list.find((x) => x.id === got?.id) ?? null;
  spot = 0;
  if (got) kv.set(HEARD, got.heard.join("|"));
}

async function go(): Promise<void> {
  if (!want || now || !list.length || awayNow()) return;
  const me = ++turn;
  if (!item) next();
  const x = item!;
  const mine = () => me === turn && want && !now && !awayNow();
  // 開頭先算好放著，手指一碰就有聲音；整首晚一點才算，不跟畫面搶。
  const short = !!x.song && !done.has(x.id) && spot < 6;
  const first = short ? headOf(x) : whole(x);
  if (!touched && !navigator.userActivation?.hasBeenActive) {
    first.catch(() => undefined);
    listen();
    return ask();
  }
  let buf: AudioBuffer;
  try {
    buf = await first;
  } catch {
    if (mine() && list.length > 1) skip(me, 20_000); // 這一首壞了：等一下換下一首
    return;
  }
  const ctx = mine() ? audio() : null;
  if (!ctx) return;
  keepAwake(true);
  const over = () => {
    now = null;
    skip(turn, 900);
  };
  const p = start(ctx, buf, spot, volume, short ? null : over);
  now = p;
  // 手機還不准出聲（只捲過、還沒按）：下一次碰到就會開。
  setTimeout(() => now === p && ctx.state !== "running" && listen(), 400);
  if (!short) return void ready(me);
  await new Promise((ok) => setTimeout(ok, 2500));
  if (now !== p) return;
  try {
    const all = await whole(x);
    if (now !== p) return;
    const t = Math.max(p.at + buf.duration - p.from - 1, ctx.currentTime + 0.1);
    add(p, all, t, p.from + t - p.at, over, true);
    p.srcs[0]!.stop(t + JOIN);
  } catch {
    if (now === p) (hush(), skip(turn, 900));
  }
  ready(me);
}
/** 這一首放到一半，先把下一首可能的開頭算好（每一首都很小），換歌時不用等。 */
function ready(me: number): void {
  setTimeout(() => {
    if (me !== turn) return;
    void list.filter((x) => x.song && !done.has(x.id)).reduce((p, x) => p.then(() => headOf(x)).then(() => undefined, () => undefined), Promise.resolve());
  }, 4000);
}
function skip(me: number, wait: number): void {
  item = null;
  setTimeout(() => me === turn && void go(), wait);
}
function hush(cut = false): void {
  turn++;
  if (now) {
    // cut＝馬上斷，不慢慢變小聲。
    if (cut) now.amp.disconnect();
    spot = stop(now);
  }
  now = null;
  keepAwake(false);
}
// 離開 App 馬上停，不等畫面重畫；回來自己接著放。整個看不到過的，回來換一首（杜杜龍 2026-12-27「每次進來都換一首」）。
onAway((away) => {
  if (away) {
    if (now || want) hush(true);
    if (away === 2) item = null;
  } else void go();
});

export const music: MusicPlayer = {
  play(songs, vol) {
    const key = (l: readonly MusicItem[]) => l.map((x) => x.id).join();
    if (key(songs) !== key(list)) {
      if (now && !songs.some((x) => x.id === item?.id)) hush();
      list = songs;
      item = list.find((x) => x.id === item?.id) ?? null;
    }
    if (vol !== volume && now) now.amp.gain.setTargetAtTime(loud(vol), now.ctx.currentTime, 0.2);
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
        p = start(ctx, buf, 0, vol, () => end(true));
        on.ready();
      },
      () => end(false),
    );
    return () => {
      if (p) stop(p);
      p = null;
      end(true);
    };
  },
};
