/**
 * 全站唯一的播放器。同一時間只有一個在播：課程、附件、雲端檔案、聽課模式都用它；短影音是另一個舞台，一個開始另一個就停。
 *   player.openLesson("教材編號", { on: "課程編號" });   // 播教材（自動接著上次的地方）；listen＝只聽聲音
 *   player.openFile({ key, title, sub, href, url, sound });
 *   player.toggle() / pause() / seek(秒) / close()
 * 狀態：playing（影片在做什麼）、clock（第幾秒，一秒變四次，只有用到的畫面拿）。
 */
import type { PlayInfo, PlaySource } from "@shared/watch/course.ts";
import type { Pic } from "@shared/content.ts";
import { clock as clockText } from "@shared/time.ts";
import { api, RequestError, withQuery } from "@kit/data";
import { takeVoice } from "@kit/feel";
import { createStore, kv } from "@kit/store";
import { flashText, showFlash } from "@kit/ui";
import { speed } from "@/shell/speed";
import { dropSound, savedPlay } from "../listen/save";
import { makeDriver } from "./driver";
import { hidden } from "./here";
import { soundsOf } from "./opus.ts";
import { Lap } from "./progress.ts";
import { isLate, sleep } from "./sleep.ts";
import { MARK_MS } from "./tube.ts";
import { type Bad, isYt, type Phase, type Track } from "./types.ts";

export type Now = {
  track: Track | null;
  phase: Phase;
  /** 使用者按過播放了（還沒按過的只是先準備好，畫面上看到的是封面）。 */
  on: boolean;
  /** 畫面真的動過了（還沒動之前蓋著封面）。 */
  moved: boolean;
  ratio: number | null;
  live: boolean;
  muted: boolean;
  /** YouTube 自己的暫停鈕現在在正中間：我們黑色的那一顆要蓋著，不可以收。 */
  mark: boolean;
  /** 叫它播了，一直沒動（多半在播廣告）；raw＝正露著 YouTube 原本的畫面。 */
  slow: boolean;
  raw: boolean;
  rate: number;
  bad: Bad | null;
  /** 播完了，幾秒後自動接下一筆；null＝沒有要接。 */
  soon: { id: string; title: string; left: number } | null;
  /** 拿播放資料時出錯（要登入、還沒報名…）。 */
  fail: RequestError | null;
};
const RATE_KEY = "hglobal:learn:rate";
const oldRate = Number(kv.get(RATE_KEY));
const EMPTY: Now = { track: null, phase: "loading", on: false, moved: false, ratio: null, live: false, muted: false, mark: false, slow: false, raw: false, rate: oldRate >= 0.5 && oldRate <= 2 ? oldRate : 1, bad: null, soon: null, fail: null };
export const playing = createStore<Now>(EMPTY);
/** 現在第幾秒、到第幾秒結束、已經下載到第幾秒（影片原始的秒數）。 */
export const clock = createStore({ time: 0, end: 0, buffered: 0 });

const set = (change: Partial<Now>) => playing.set((x) => ({ ...x, ...change }));
/** 接哪一筆；on＝在哪一門課。 */
type Step = { id: string; title: string; on: string };
/** 聽課清單（listen/queue.ts）：播放器不用知道清單怎麼存，只問它上一筆、下一筆是誰。 */
export type Line = { next(id: string): Step | null; last(id: string): Step | null };
/** 畫面不用知道的：正在拿哪一筆的資料、按下去的時間、這一筆的學習時數、重拿過網址沒有、倒數、YouTube 的暫停鈕、開始動了要說的話、還掉「我在出聲」、聽課清單、正在放回上次那一支、先問好的下一筆。 */
const at = {
  want: "",
  pressed: 0,
  lap: null as Lap | null,
  again: false,
  timer: undefined as ReturnType<typeof setTimeout> | undefined,
  mark: undefined as ReturnType<typeof setTimeout> | undefined,
  note: null as { title: string; body: string } | null,
  quiet: null as (() => void) | null,
  line: null as Line | null,
  back: false,
  ahead: null as { id: string; info: Promise<PlayInfo> } | null,
};

const driver = makeDriver({
  phase(p) {
    if (p === "playing") started();
    if (p === "ended") return ended();
    set({ phase: p });
    if (p === "paused") at.lap?.save();
  },
  time(time) {
    clock.set((x) => ({ ...x, time }));
    at.lap?.tick(time, playing.get().rate);
    if (isLate()) return player.rest();
    ahead(time);
  },
  long(sec) {
    const t = playing.get().track;
    const end = Math.min(t?.end ?? Infinity, sec);
    clock.set((x) => ({ ...x, end }));
    if (t) at.lap?.long(end - t.start);
  },
  buffered: (buffered) => clock.set((x) => ({ ...x, buffered })),
  shape: (ratio) => set({ ratio }),
  live: () => set({ live: true }),
  held: (muted) => set({ muted, phase: muted ? playing.get().phase : "paused" }),
  slow: (slow) => set(slow ? { slow } : { slow, raw: false }),
  bad(bad) {
    // 簽過的網址過期、網路斷一下：重新拿一次資料，從剛才的地方接著播。
    const t = playing.get().track;
    if (bad.why === "net" && t?.info && !at.again) {
      at.again = true;
      const time = clock.get().time;
      return void ask(t.info.lesson, t.info.course, t.listen).then((i) => start(fromInfo(i, time || t.from, t.listen), playing.get().on), () => set({ bad, phase: "bad" }));
    }
    if (t?.soft) return player.close(), flashText(t.soft, "plain");
    set({ bad, phase: "bad" });
  },
});
/** YouTube 開始播、跳到別的地方：它自己的暫停鈕會出來一下（tube.ts 的 MARK_MS）。 */
function mark(): void {
  const { track } = playing.get();
  if (!track || !isYt(track.source)) return;
  clearTimeout(at.mark);
  set({ mark: true });
  at.mark = setTimeout(() => set({ mark: false }), MARK_MS);
}
function started(): void {
  const t = playing.get().track;
  if (at.pressed) speed(t && isYt(t.source) ? "yt" : "play", Date.now() - at.pressed);
  at.pressed = 0;
  at.quiet = takeVoice("player", player.pause);
  if (at.note) showFlash({ ...at.note, icon: "time-outline", tone: "plain" });
  at.note = null;
  mark();
  set({ phase: "playing", on: true, moved: true, bad: null, soon: null });
}
/** 播完、收起來：背景音樂可以回來了。只是暫停不算。 */
function hush(): void {
  at.quiet?.();
  at.quiet = null;
}

/** 播完接哪一筆：聽課模式照聽課清單，不然就是這門課的下一筆。 */
function nextOf(): Step | null {
  const t = playing.get().track;
  if (!t?.info) return null;
  return t.listen ? (at.line?.next(at.want || t.info.lesson) ?? null) : t.info.next && { ...t.info.next, on: t.info.course };
}
const AHEAD_SEC = 45;
/** 快播完了就先問好下一筆：關著螢幕時，手機不一定讓網頁在兩筆中間等網路。 */
function ahead(time: number): void {
  const { end } = clock.get();
  if (!end || end - time > AHEAD_SEC) return;
  const n = nextOf();
  if (!n || at.ahead?.id === n.id) return;
  const info = ask(n.id, n.on, playing.get().track?.listen);
  at.ahead = { id: n.id, info };
  info.catch(() => (at.ahead = null));
}

const infoPath = (id: string, on?: string) => withQuery(`/lessons/${encodeURIComponent(id)}/play`, { on });
async function ask(id: string, on?: string, listen = false): Promise<PlayInfo> {
  // 只聽聲音、又存在手機裡的：聲音用手機裡的，不花流量；沒網路也照樣聽。
  const kept = listen ? await savedPlay(id).catch(() => null) : null;
  try {
    const i = await api<PlayInfo>("GET", infoPath(id, on));
    return kept ? { ...i, sound: kept.sound, opus: null } : i;
  } catch (e) {
    const no = e instanceof RequestError && e.status >= 400 && e.status < 500;
    if (kept && no) void dropSound([id]); // 下架了、不能聽了
    if (kept && !no) return kept;
    throw e;
  }
}
/** 只聽聲音時播哪一條：YouTube 換成我們存的聲音檔（沒有就照樣播影片，它不可以藏起來播）；自己主機的都交給聲音元件，不放畫面。 */
const soundOnly = (i: PlayInfo, { source } = i, { sound } = soundsOf(i)): PlayInfo["source"] => (sound ? { type: "file", url: sound, sound: true } : source.type === "yt" ? source : { ...source, sound: true });
export const fromInfo = (i: PlayInfo, sec: number | null = i.from, listen = false): Track => ({
  key: `lesson:${i.lesson}`, title: i.title, sub: i.sub, href: listen ? "/listen" : i.path, place: listen ? "listen" : i.course, listen,
  source: listen ? soundOnly(i) : i.source, start: i.start, end: i.end, from: sec, ratio: i.ratio, pic: i.pic, faces: i.faces, info: i, cues: i.captions ? `/lessons/${encodeURIComponent(i.lesson)}/captions` : null,
});

/** 接著上次的地方看：說一聲從哪裡開始。 */
const resumed = (t: Track): typeof at.note => (t.from !== null && t.from > t.start ? { title: "接續上次進度", body: `從 ${clockText(t.from - t.start)} 繼續播放` } : null);

/** 把這一筆放進播放器。play＝false 只是先準備好。 */
function start(t: Track, play: boolean): void {
  at.lap?.save();
  const same = playing.get().track?.key === t.key;
  if (!same) at.again = false;
  const { rate } = playing.get();
  const from = Math.max(t.start, t.from ?? t.start);
  at.lap = t.info ? new Lap(t.info, from, t.end === null ? 0 : t.end - t.start) : null;
  at.note = null;
  clock.set({ time: from, end: t.end ?? 0, buffered: 0 });
  set({ track: t, phase: play ? "waiting" : "loading", on: play, moved: false, ratio: t.ratio, live: false, muted: false, mark: false, slow: false, raw: false, bad: null, soon: null, fail: null });
  driver.load({ source: t.source, start: t.start, end: t.end, from, rate, ...soundsOf(t.info) }, play);
}

/** 播完了再看一次：還沒真的動以前封面不要拿掉，YouTube 這時候停在滿滿的「更多影片」。 */
const fresh = (): Partial<Now> => (playing.get().phase === "ended" ? { moved: false } : {});

const SOON = 5;
/** 播完：記錄存好，還有下一筆就倒數；看不到畫面時（鎖定、別的 App）、聽課模式直接接。 */
function ended(): void {
  at.lap?.done(clock.get().end);
  hush();
  const over = sleep.get() === "end";
  if (over) sleep.set(null);
  const n = over ? null : nextOf();
  const now = hidden() || !!playing.get().track?.listen;
  clock.set((x) => ({ ...x, time: x.end || x.time }));
  set({ phase: "ended", soon: n && !now ? { id: n.id, title: n.title, left: SOON } : null });
  if (!n) return;
  if (now) return player.next();
  clearTimeout(at.timer);
  at.timer = setTimeout(count, 1000);
}
/** 倒數一秒。 */
function count(): void {
  const s = playing.get().soon;
  if (!s) return;
  if (s.left <= 1) return player.next();
  set({ soon: { ...s, left: s.left - 1 } });
  at.timer = setTimeout(count, 1000);
}

/** 離開時播到哪裡。 */
export type Left = { id: string; on: string; sec: number; listen: boolean };
/** place＝在哪一頁的播放位置出現（課程編號、file:檔案編號）；沒有就縮在角落播。sec＝從第幾秒開始。cues＝字幕去哪裡拿。自己的檔案給 url，YouTube 和串流給 source。 */
export type OpenFile = { key: string; title: string; sub?: string; href: string; place?: string; pic?: Pic | null; ratio?: number | null; cues?: string | null; sec?: number; soft?: string } & ({ url: string; sound: boolean } | { source: PlaySource });
export const player = {
  /** 先準備好這一筆（課程頁打開時）：按下去馬上能播。已經有東西在播就不動它。 */
  async ready(id: string, on?: string, sec?: number): Promise<void> {
    const now = playing.get();
    if (now.on || at.back || now.track?.key === `lesson:${id}`) return;
    at.want = id;
    const i = await ask(id, on).catch(() => null);
    if (i && at.want === id && !playing.get().on) start(fromInfo(i, sec), false);
  },
  /** 手機把網頁收掉又打開、重新整理：放回同一支、同一秒，停著等他按（again.ts）。 */
  async back({ id, on, sec, listen }: Left): Promise<void> {
    if (playing.get().on) return;
    at.want = id;
    at.back = true;
    const i = await ask(id, on, listen).catch(() => null);
    at.back = false;
    if (!i || at.want !== id || playing.get().on) return;
    start(fromInfo(i, sec, listen), false);
    set({ on: true });
  },
  /** 播教材。sec＝從影片的第幾秒開始（留言的時間點、影片裡找到的一句），say＝跳過去時說一句；不給就接著上次的地方。 */
  async openLesson(id: string, { on, sec: from, say, listen = false }: { on?: string; sec?: number; say?: string; listen?: boolean } = {}): Promise<void> {
    const now = playing.get();
    const mine = now.track?.key === `lesson:${id}`;
    /** 同一筆從看影片換成只聽聲音（或換回來）：接著同一秒。 */
    const swap = mine && now.on && now.track!.listen !== listen;
    const sec = from ?? (swap ? clock.get().time : undefined);
    at.want = id;
    at.pressed = Date.now();
    driver.wake();
    if (isLate()) sleep.set(null);
    /** 指定要從哪裡開始的說那裡；沒指定的說接著上次。 */
    const note = (t: Track) => (swap ? null : sec === undefined ? resumed(t) : { title: say ?? "跳到那一段", body: `從 ${clockText(Math.max(0, sec - t.start))} 開始播放` });
    if (now.track && mine && !swap && now.track.listen === listen && now.phase !== "bad") {
      if (sec !== undefined) player.seek(sec);
      at.note = sec === undefined && now.on ? null : note(now.track);
      set({ on: true, soon: null, phase: now.phase === "playing" ? "playing" : "waiting", ...fresh() });
      return driver.play(); // 要在按下去的這一刻送出，手機才准有聲音
    }
    driver.pause();
    clearTimeout(at.timer);
    set({ fail: null, soon: null });
    const had = mine ? now.track!.info : null;
    const soon = at.ahead?.id === id ? at.ahead.info : null;
    at.ahead = null;
    try {
      // 已經有資料的不要再等：要在按下去的這一刻送出播放，手機才准有聲音。
      const i = had && now.phase !== "bad" ? had : await (soon ?? ask(id, on, listen));
      if (at.want !== id) return;
      const t = fromInfo(i, sec ?? i.from, listen);
      start(t, true);
      at.note = note(t);
    } catch (e) {
      // 關著螢幕聽、剛好這一筆不能聽了（下架、要報名）：直接跳到下一筆。
      if (at.want === id && listen && hidden() && e instanceof RequestError && e.status >= 400 && e.status < 500) return player.next();
      if (at.want === id) set({ fail: e instanceof RequestError ? e : new RequestError("影片打不開，請再試一次", 0), phase: "bad", on: false });
      throw e;
    }
  },
  openFile(f: OpenFile): void {
    const now = playing.get();
    at.want = f.key;
    at.pressed = Date.now();
    if (now.track?.key === f.key && now.phase !== "bad") {
      if (f.sec !== undefined) player.seek(f.sec);
      set({ on: true, soon: null, ...fresh() });
      return driver.play();
    }
    const source: PlaySource = "source" in f ? f.source : { type: "file", url: f.url, sound: f.sound };
    start({ key: f.key, title: f.title, sub: f.sub ?? "", href: f.href, place: f.place ?? "", listen: false, source, start: 0, end: null, from: f.sec ?? null, ratio: f.ratio ?? null, pic: f.pic ?? null, faces: [], cues: f.cues ?? null, soft: f.soft, info: null }, true);
  },
  play(): void {
    const now = playing.get();
    if (!now.track) return;
    if (isLate()) sleep.set(null);
    at.pressed = now.on ? 0 : Date.now();
    if (!now.on) at.note = resumed(now.track);
    set({ on: true, soon: null, muted: false, ...fresh() });
    if (now.phase === "bad") return start({ ...now.track, from: clock.get().time }, true);
    if (now.phase !== "playing") set({ phase: "waiting" });
    driver.play();
  },
  pause: (): void => driver.pause(),
  toggle(): void {
    const p = playing.get().phase;
    if (p === "playing" || p === "waiting") driver.pause();
    else player.play();
  },
  /** 影片原始的第幾秒。 */
  seek(sec: number): void {
    const t = playing.get().track;
    if (!t) return;
    const to = Math.min(Math.max(t.start, sec), Math.max(t.start, (clock.get().end || Infinity) - 0.5));
    clock.set((x) => ({ ...x, time: to }));
    at.lap?.jump(to);
    driver.seek(to);
    const p = playing.get().phase;
    if (p === "playing") mark();
    if (p === "ended") player.play();
  },
  skip: (by: number): void => player.seek(clock.get().time + by),
  rate(x: number): void {
    kv.set(RATE_KEY, String(x));
    set({ rate: x });
    driver.rate(x);
  },
  mute(on: boolean): void {
    set({ muted: on });
    driver.mute(on);
  },
  /** 露出 YouTube 原本的畫面，按得到廣告的「略過」；影片一動就自己收回去。 */
  raw(on: boolean): void {
    set({ raw: on });
    driver.raw(on);
  },
  /** 接下一筆。 */
  next(): void {
    clearTimeout(at.timer);
    const n = nextOf();
    if (n) void player.openLesson(n.id, { on: n.on, listen: playing.get().track?.listen }).catch(() => undefined);
  },
  /** 上一筆；已經聽了一會兒就先回到這一筆的開頭。 */
  last(): void {
    const t = playing.get().track;
    const early = clock.get().time - (t?.start ?? 0) < 5;
    const n = !t?.info || !early ? null : t.listen ? at.line?.last(t.info.lesson) : t.info.last && { ...t.info.last, on: t.info.course };
    if (n) void player.openLesson(n.id, { on: n.on, listen: t!.listen }).catch(() => undefined);
    else if (t) player.seek(t.start);
  },
  /** 聽課清單交給播放器。 */
  follow: (line: Line): void => void (at.line = line),
  /** 定時關閉的時間到了。 */
  rest(): void {
    sleep.set(null);
    driver.pause();
    showFlash({ title: "時間到了", body: "已經停止播放，按播放可以接著聽", icon: "timer-outline", tone: "plain" });
  },
  /** 不要自動接下一筆。 */
  stay(): void {
    clearTimeout(at.timer);
    set({ soon: null });
  },
  /** 停下來、收起來。 */
  close(): void {
    clearTimeout(at.timer);
    at.want = "";
    at.ahead = null;
    sleep.set(null);
    at.lap?.save();
    at.lap = null;
    hush();
    driver.stop();
    playing.set((x) => ({ ...EMPTY, rate: x.rate }));
    clock.set({ time: 0, end: 0, buffered: 0 });
  },
  mount: (el: unknown): void => driver.mount(el),
  /** 正在離開網頁：把還沒送的時數送出去。 */
  leaving: (): void => at.lap?.save(true),
};
