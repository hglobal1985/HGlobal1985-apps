/**
 * 音效與背景音樂（杜杜龍 2026-12-02：整個 App 點擊和滑動都要有音效，始終播放輕鬆歡樂的背景音樂）。
 * 全部用瀏覽器的 Web Audio 現場合成（沒有任何音檔、不用下載）：
 * - 點一下＝輕輕的「啵」；手指／滑鼠拖曳、滾輪＝輕輕的「咻」。
 * - 背景音樂＝C 大調五聲音階的輕快旋律＋和弦＋低音＋輕輕的節拍，C－Am－F－G 一直循環，音量很小。
 * - 瀏覽器規定要「第一次點畫面」之後才能出聲；之後一直播放，切到別的分頁／鎖屏就暫停。
 * - 右上角有喇叭鈕（「我的」頁也有開關），可以關掉；記住在這支裝置上（localStorage 鍵 homework.sound）。
 * - 杜杜龍 2026-12-02：超級管理員在「管理員」頁上傳的音樂（R2）優先，所有人隨機播放（播完隨機換下一首、不連續重複），
 *   音量固定為原曲的 20%（BGM_VOLUME）；一首都沒有、或讀取失敗時才退回上面現場合成的音樂。
 * 目前只有網頁版會出聲（手機 App 版要另外加音檔，見 docs/rules/homework-app.md）。
 */
import { useSyncExternalStore } from "react";
import { Platform } from "react-native";
import { api, apiBlob } from "@/api/client";
import type { MusicTrack } from "../../../homework-api/src/contract";

const KEY = "homework.sound";
let on = true;
try {
  if (Platform.OS === "web" && typeof window !== "undefined") on = window.localStorage.getItem(KEY) !== "off";
} catch {
  /* 讀不到就用預設（開） */
}
const subs = new Set<() => void>();
export const useSoundOn = (): boolean => useSyncExternalStore((l) => (subs.add(l), () => subs.delete(l)), () => on, () => on);

type Ctx = { ac: AudioContext; master: GainNode; bgm: GainNode; sfx: GainNode };
let C: Ctx | null = null;
let timer: ReturnType<typeof setInterval> | null = null;
let nextBeat = 0;
let beatNo = 0;

/** 現場做一個音：頻率、開始時間、長度、音色、音量。 */
function tone(dest: AudioNode, ac: AudioContext, f: number, t: number, dur: number, type: OscillatorType, vol: number): void {
  const o = ac.createOscillator();
  const g = ac.createGain();
  o.type = type;
  o.frequency.setValueAtTime(f, t);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + 0.015);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(dest);
  o.start(t);
  o.stop(t + dur + 0.05);
}
const hz = (midi: number) => 440 * Math.pow(2, (midi - 69) / 12);
// 和弦（C Am F G）的低音與和弦音（MIDI）
const CHORDS: { bass: number; notes: number[] }[] = [
  { bass: 36, notes: [60, 64, 67] },
  { bass: 33, notes: [57, 60, 64] },
  { bass: 41, notes: [57, 60, 65] },
  { bass: 43, notes: [59, 62, 67] },
];
// 旋律（C 大調五聲音階，每小節 8 個八分音符；0＝休息）：輕快、上揚
const PENTA = [72, 74, 76, 79, 81, 84];
const MELODY = [
  [3, 0, 4, 3, 2, 0, 1, 2], [2, 3, 0, 4, 3, 0, 2, 1],
  [3, 0, 5, 4, 3, 0, 2, 3], [4, 3, 2, 0, 1, 2, 0, 0],
  [1, 2, 3, 0, 3, 4, 0, 3], [2, 0, 1, 2, 3, 0, 2, 0],
  [3, 4, 5, 0, 5, 4, 3, 0], [4, 3, 2, 1, 2, 0, 0, 0],
];
const BEAT = 60 / 104; // 每拍秒數（約 104 BPM）

function scheduleBgm(): void {
  if (!C || !on) return;
  const { ac, bgm } = C;
  while (nextBeat < ac.currentTime + 0.6) {
    const bar = Math.floor(beatNo / 4) % 8; // 8 小節一輪
    const chord = CHORDS[bar % 4];
    const inBar = beatNo % 4;
    const t = nextBeat;
    if (inBar === 0) chord.notes.forEach((n) => tone(bgm, ac, hz(n), t, BEAT * 3.6, "triangle", 0.05)); // 和弦鋪底
    if (inBar === 0 || inBar === 2) tone(bgm, ac, hz(chord.bass), t, BEAT * 1.6, "sine", 0.13); // 低音
    // 這一拍的兩個八分音符旋律
    for (let h = 0; h < 2; h += 1) {
      const deg = MELODY[bar][inBar * 2 + h];
      if (deg) tone(bgm, ac, hz(PENTA[deg - 1]), t + h * (BEAT / 2), BEAT * 0.45, "square", 0.035);
    }
    // 輕輕的節拍（每拍一下很短的高音）
    tone(bgm, ac, 1800, t + BEAT / 2, 0.03, "triangle", inBar % 2 ? 0.02 : 0.012);
    nextBeat += BEAT;
    beatNo += 1;
  }
}

function ensure(): Ctx | null {
  if (Platform.OS !== "web" || typeof window === "undefined") return null;
  if (C) return C;
  const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AC) return null;
  const ac = new AC();
  const master = ac.createGain();
  master.gain.value = 0.55;
  master.connect(ac.destination);
  const bgm = ac.createGain();
  bgm.gain.value = 0.5;
  bgm.connect(master);
  const sfx = ac.createGain();
  sfx.gain.value = 0.9;
  sfx.connect(master);
  C = { ac, master, bgm, sfx };
  return C;
}

/** 背景音樂音量＝原曲的 20%（杜杜龍 2026-12-02）。 */
export const BGM_VOLUME = 0.2;
let tracks: MusicTrack[] | null = null; // null＝還沒讀過
let loading = false;
let audio: HTMLAudioElement | null = null;
let audioGain: GainNode | null = null;
let lastTrack = "";
const blobUrls = new Map<string, string>();

/** 重新讀音樂清單（管理員新增／刪除後呼叫）。 */
export function reloadMusic(): void {
  tracks = null;
  if (audio) {
    audio.pause();
    audio = null;
  }
  if (on) startBgm();
}

async function playRandom(c: Ctx): Promise<void> {
  if (!tracks?.length) return;
  const pool = tracks.length > 1 ? tracks.filter((t) => t.id !== lastTrack) : tracks;
  const t = pool[Math.floor(Math.random() * pool.length)]!;
  lastTrack = t.id;
  let url = blobUrls.get(t.id);
  if (!url) {
    url = URL.createObjectURL(await apiBlob(`/music/${t.id}/file`));
    blobUrls.set(t.id, url);
  }
  if (!on || !tracks) return;
  if (!audio) {
    audio = new Audio();
    audio.addEventListener("ended", () => void playRandom(c).catch(() => undefined));
    // 用 Web Audio 控音量（iPhone 的 <audio> 不能調音量）：原曲 × 20%，不經過其他音效的總音量
    audioGain = c.ac.createGain();
    audioGain.gain.value = BGM_VOLUME;
    c.ac.createMediaElementSource(audio).connect(audioGain).connect(c.ac.destination);
  }
  audio.src = url;
  await audio.play();
}

function startBgm(): void {
  const c = ensure();
  if (!c || !on) return;
  void c.ac.resume();
  if (audio && !audio.ended) {
    void audio.play().catch(() => undefined);
    return;
  }
  if (tracks === null) {
    if (loading) return;
    loading = true;
    void api<{ tracks: MusicTrack[] }>("GET", "/music")
      .then((r) => (tracks = r.tracks))
      .catch(() => (tracks = null)) // 還沒登入或讀不到：這次先用合成音樂，下次點畫面再試
      .finally(() => {
        loading = false;
        if (tracks?.length) {
          stopSynth();
          void playRandom(c).catch(() => undefined);
        }
      });
  }
  if (tracks?.length) return;
  if (!timer) {
    nextBeat = c.ac.currentTime + 0.1;
    timer = setInterval(scheduleBgm, 150);
    scheduleBgm();
  }
}
function stopSynth(): void {
  if (timer) clearInterval(timer);
  timer = null;
}
function stopBgm(): void {
  stopSynth();
  audio?.pause();
}

/** 點一下的「啵」。 */
export function playTap(): void {
  const c = on ? ensure() : null;
  if (!c || c.ac.state !== "running") return;
  const t = c.ac.currentTime;
  const o = c.ac.createOscillator();
  const g = c.ac.createGain();
  o.type = "sine";
  o.frequency.setValueAtTime(620, t);
  o.frequency.exponentialRampToValueAtTime(980, t + 0.07);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(0.22, t + 0.012);
  g.gain.exponentialRampToValueAtTime(0.0001, t + 0.11);
  o.connect(g).connect(c.sfx);
  o.start(t);
  o.stop(t + 0.14);
}
/** 滑動的「咻」。 */
export function playSwipe(): void {
  const c = on ? ensure() : null;
  if (!c || c.ac.state !== "running") return;
  const { ac } = c;
  const t = ac.currentTime;
  const buf = ac.createBuffer(1, Math.floor(ac.sampleRate * 0.16), ac.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < d.length; i += 1) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length);
  const src = ac.createBufferSource();
  src.buffer = buf;
  const f = ac.createBiquadFilter();
  f.type = "bandpass";
  f.frequency.setValueAtTime(900, t);
  f.frequency.exponentialRampToValueAtTime(2600, t + 0.15);
  f.Q.value = 1.2;
  const g = ac.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(0.16, t + 0.03);
  g.gain.exponentialRampToValueAtTime(0.0001, t + 0.16);
  src.connect(f).connect(g).connect(c.sfx);
  src.start(t);
}

export function setSoundOn(v: boolean): void {
  on = v;
  try {
    window.localStorage.setItem(KEY, v ? "on" : "off");
  } catch {
    /* 存不了就算了 */
  }
  if (v) startBgm();
  else stopBgm();
  subs.forEach((s) => s());
}

/** 安裝全站音效（根版面呼叫一次）：第一次點畫面開始播音樂；點一下＝啵、拖曳／滾輪＝咻；分頁隱藏時暫停。回傳解除函式。 */
export function installSound(): () => void {
  if (Platform.OS !== "web" || typeof window === "undefined") return () => undefined;
  let down = false;
  let lx = 0;
  let ly = 0;
  let acc = 0;
  let lastSwipe = 0;
  const swipe = () => {
    const n = Date.now();
    if (n - lastSwipe < 140) return;
    lastSwipe = n;
    playSwipe();
  };
  const onDown = (e: PointerEvent) => {
    startBgm();
    down = true;
    lx = e.clientX;
    ly = e.clientY;
    acc = 0;
    playTap();
  };
  const onMove = (e: PointerEvent) => {
    if (!down) return;
    acc += Math.hypot(e.clientX - lx, e.clientY - ly);
    lx = e.clientX;
    ly = e.clientY;
    if (acc > 60) {
      acc = 0;
      swipe();
    }
  };
  const onUp = () => {
    down = false;
  };
  const onWheel = () => swipe();
  const onVis = () => {
    if (!C) return;
    if (document.hidden) {
      stopBgm();
      void C.ac.suspend();
    } else if (on) startBgm();
  };
  window.addEventListener("pointerdown", onDown, true);
  window.addEventListener("pointermove", onMove, true);
  window.addEventListener("pointerup", onUp, true);
  window.addEventListener("pointercancel", onUp, true);
  window.addEventListener("wheel", onWheel, { capture: true, passive: true });
  document.addEventListener("visibilitychange", onVis);
  return () => {
    window.removeEventListener("pointerdown", onDown, true);
    window.removeEventListener("pointermove", onMove, true);
    window.removeEventListener("pointerup", onUp, true);
    window.removeEventListener("pointercancel", onUp, true);
    window.removeEventListener("wheel", onWheel, true);
    document.removeEventListener("visibilitychange", onVis);
    stopBgm();
  };
}
