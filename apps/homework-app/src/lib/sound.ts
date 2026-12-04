/**
 * 音效與背景音樂（杜杜龍 2026-12-02：整個 App 點擊和滑動都要有音效，始終播放輕鬆歡樂的背景音樂）。
 * 音效用瀏覽器的 Web Audio 現場合成（沒有音檔、不用下載）：
 * - 點一下＝輕輕的「啵」；滑動國旗＝轉盤「搭答答」（拖曳的「咻」聲已移除）。
 * - 背景音樂只播超級管理員上傳的音樂；**舊的合成電子音樂（MIDI 風）已永久移除**（杜杜龍 2026-12-02），沒有音樂時就安靜。
 * - 瀏覽器規定要「第一次點畫面」之後才能出聲；之後一直播放，切到別的分頁／鎖屏就暫停。
 * - 右上角有喇叭鈕（「我的」頁也有開關），可以關掉；記住在這支裝置上（localStorage 鍵 homework.sound）。
 * - 杜杜龍 2026-12-02：超級管理員在「助教」頁上傳的音樂（R2）優先，所有人隨機播放（播完隨機換下一首、不連續重複），
 *   音量固定為原曲的 5%（BGM_VOLUME＝BGM_GAIN＝0.05，直接是振幅比例；杜杜龍 2026-12-02 指定）；音效音量不變。
 * - 切換任何頁面音樂都不中斷（杜杜龍 2026-12-02）：播放器是全站唯一一份，每 2 秒有看門狗檢查——被瀏覽器暫停、被打斷、曲目讀取失敗都會自動接回去。
 * 目前只有網頁版會出聲（手機 App 版要另外加音檔，見 docs/rules/homework-app.md）。
 */
import { useSyncExternalStore } from "react";
import { Platform } from "react-native";
import { API_BASE } from "@/api/client";
import type { MusicTrack } from "../../../homework-api/src/contract";

// 音樂與音效各有一個開關（杜杜龍 2026-12-02：點頭像進「我的」頁控制；不需要音量調整）；記住在這支裝置上
// 新鍵（杜杜龍 2026-12-02：音樂與音效預設都是開啟；舊版的單一開關記錄不沿用，所以以前關掉過的人也會回到開啟）
const KEY = "homework.music.v2";
const KEY_SFX = "homework.sfx.v2";
let on = true; // 背景音樂
let sfxOn = true; // 點擊與滑動音效
try {
  if (Platform.OS === "web" && typeof window !== "undefined") {
    on = window.localStorage.getItem(KEY) !== "off";
    sfxOn = window.localStorage.getItem(KEY_SFX) !== "off";
  }
} catch {
  /* 讀不到就用預設（開） */
}
const subs = new Set<() => void>();
const sub = (l: () => void) => (subs.add(l), () => void subs.delete(l));
export const useMusicOn = (): boolean => useSyncExternalStore(sub, () => on, () => on);
export const useSfxOn = (): boolean => useSyncExternalStore(sub, () => sfxOn, () => sfxOn);

type Ctx = { ac: AudioContext; master: GainNode; sfx: GainNode };
let C: Ctx | null = null;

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
function ensure(): Ctx | null {
  if (Platform.OS !== "web" || typeof window === "undefined") return null;
  if (C) return C;
  const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AC) return null;
  const ac = new AC();
  const master = ac.createGain();
  master.gain.value = 0.55;
  master.connect(ac.destination);
  const sfx = ac.createGain();
  sfx.gain.value = 0.9;
  sfx.connect(master);
  C = { ac, master, sfx };
  return C;
}

/** 背景音樂音量＝原曲的 5%（杜杜龍 2026-12-02 指定；先前連降三次後實際只有約 1.2%，太小聲）。直接當 Web Audio 增益（振幅比例）。 */
export const BGM_VOLUME = 0.05;
// iPad／iPhone 的喇叭同樣音量下明顯比安卓大聲（杜杜龍 2026-12-04）：蘋果裝置音樂再降到 40%，安卓與電腦不變。
const IS_APPLE_TOUCH = typeof navigator !== "undefined" && (/iPad|iPhone|iPod/.test(navigator.userAgent ?? "") || (navigator.platform === "MacIntel" && (navigator.maxTouchPoints ?? 0) > 1));
const BGM_GAIN = BGM_VOLUME * (IS_APPLE_TOUCH ? 0.4 : 1);
let tracks: MusicTrack[] | null = null; // null＝還沒讀過
let loading = false;
let audio: HTMLAudioElement | null = null;
let audioGain: GainNode | null = null;
let lastTrack = "";
const blobUrls = new Map<string, string>();

/** 重新讀音樂清單（助教新增／刪除後呼叫）。 */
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
    // 不需登入的公開網址（訪客也有音樂；杜杜龍 2026-12-04）
    const res = await fetch(`${API_BASE}/api/public/music/${encodeURIComponent(t.id)}/file`);
    if (!res.ok) throw new Error("music");
    url = URL.createObjectURL(await res.blob());
    blobUrls.set(t.id, url);
  }
  if (!on || !tracks) return;
  const a = getAudio(c);
  primed = false;
  a.src = url;
  await a.play();
}

/** 建立（只建一次）背景音樂的 <audio>，接上 Web Audio 控音量。 */
function getAudio(c: Ctx): HTMLAudioElement {
  if (!audio) {
    audio = new Audio();
    audio.addEventListener("ended", () => void playRandom(c).catch(() => undefined));
    audio.addEventListener("error", () => void playRandom(c).catch(() => undefined)); // 這首讀不到就換下一首
    // 用 Web Audio 控音量（iPhone 的 <audio> 不能調音量）：原曲 × 5%，不經過其他音效的總音量
    audioGain = c.ac.createGain();
    audioGain.gain.value = BGM_GAIN;
    c.ac.createMediaElementSource(audio).connect(audioGain).connect(c.ac.destination);
  }
  return audio;
}

const SILENT = "data:audio/wav;base64,UklGRmQGAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YUAGAACAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICA";
let primed = false; // true＝<audio> 目前只播著無聲短音（在手勢裡先解鎖），真正的音樂還沒開始
/** iPad／iPhone：音樂與音效必須在「手指放開（touchend）／click」這類手勢裡才能解鎖，pointerdown 不算（杜杜龍 2026-12-04：iPad 要先點資訊卡才有聲音）。手勢裡立刻解鎖 AudioContext，並讓 <audio> 先播一段無聲，之後換成真音樂就不會被擋。 */
function unlockAudio(): void {
  const c = ensure();
  if (!c || !on) return;
  void c.ac.resume().catch(() => undefined);
  if (audio) return;
  const a = getAudio(c);
  primed = true;
  a.src = SILENT;
  void a.play().catch(() => undefined);
}

function startBgm(): void {
  const c = ensure();
  if (!c || !on) return;
  void c.ac.resume();
  if (audio && !audio.ended && !primed) {
    void audio.play().catch(() => undefined);
    return;
  }
  if (tracks === null) {
    if (loading) return;
    loading = true;
    void fetch(`${API_BASE}/api/public/music`)
      .then((r) => (r.ok ? (r.json() as Promise<{ tracks: MusicTrack[] }>) : Promise.reject(new Error("music"))))
      .then((r) => (tracks = r.tracks ?? []))
      .catch(() => (tracks = null)) // 還沒登入或讀不到：下次點畫面或看門狗再試
      .finally(() => {
        loading = false;
        if (tracks?.length) void playRandom(c).catch(() => undefined);
      });
    return;
  }
  if (tracks.length) void playRandom(c).catch(() => undefined);
}
function stopBgm(): void {
  audio?.pause();
}
/** 看門狗：每 2 秒確認音樂還在播（開著、頁面看得到、沒被瀏覽器暫停就接回去）。換頁、畫面很忙、瀏覽器自動暫停都不會讓音樂永久斷掉。 */
function watchdog(): void {
  if (!on || typeof document === "undefined" || document.hidden || !C) return;
  if (C.ac.state === "suspended") void C.ac.resume().catch(() => undefined);
  if (primed) startBgm();
  else if (audio && audio.paused && !audio.ended) void audio.play().catch(() => undefined);
  else if (!audio || audio.ended) startBgm();
}

/** 點一下的「啵」。 */
export function playTap(): void {
  const c = sfxOn ? ensure() : null;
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
/** 轉盤「搭」聲（杜杜龍 2026-12-02）：滑動國旗時，每轉過一面旗就響一下；兩個音交替（搭、答），滑得快就是「搭答答答」。 */
let tickNo = 0;
let lastTick = 0;
export function playTick(): void {
  const c = sfxOn ? ensure() : null;
  if (!c || c.ac.state !== "running") return;
  const t = c.ac.currentTime;
  if (t - lastTick < 0.03) return; // 太快就跳過幾下，避免糊成一團
  lastTick = t;
  tickNo += 1;
  const f = tickNo % 2 ? 1250 : 980;
  tone(c.sfx, c.ac, f, t, 0.045, "triangle", 0.34);
  tone(c.sfx, c.ac, f * 2.1, t, 0.018, "square", 0.08);
}

export function setSfxOn(v: boolean): void {
  sfxOn = v;
  try {
    window.localStorage.setItem(KEY_SFX, v ? "on" : "off");
  } catch {
    /* 存不了就算了 */
  }
  subs.forEach((s) => s());
}
export function setMusicOn(v: boolean): void {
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
  // 只有「點一下」的音效；拖曳、滾輪的「咻」聲已永久移除（杜杜龍 2026-12-02：咖咖聲難聽）
  const onDown = () => {
    startBgm();
    playTap();
  };
  const onVis = () => {
    if (!C) return;
    if (document.hidden) {
      stopBgm();
      void C.ac.suspend();
    } else if (on) startBgm();
  };
  const onGesture = () => {
    unlockAudio();
    startBgm();
  };
  window.addEventListener("pointerdown", onDown, true);
  for (const ev of ["touchend", "pointerup", "click", "keydown"]) window.addEventListener(ev, onGesture, true);
  document.addEventListener("visibilitychange", onVis);
  const dog = setInterval(watchdog, 2000);
  return () => {
    clearInterval(dog);
    window.removeEventListener("pointerdown", onDown, true);
    for (const ev of ["touchend", "pointerup", "click", "keydown"]) window.removeEventListener(ev, onGesture, true);
    document.removeEventListener("visibilitychange", onVis);
    stopBgm();
  };
}
