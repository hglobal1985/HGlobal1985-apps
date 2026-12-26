/**
 * 全站唯一的播放器。同一時間只有一個在播：課程、附件、雲端檔案、聽課模式都用它；短影音是另一個舞台，一個開始另一個就停。
 *   player.openLesson("教材編號", { on: "課程編號" });   // 播教材（自動接著上次的地方）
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
import { showFlash } from "@kit/ui";
import { speed } from "@/features/ops/speed";
import { makeDriver } from "./driver";
import { hidden } from "./here";
import { Lap } from "./progress.ts";
import type { Bad, Phase, Track } from "./types.ts";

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
  rate: number;
  bad: Bad | null;
  /** 播完了，幾秒後自動接下一筆；null＝沒有要接。 */
  soon: { id: string; title: string; left: number } | null;
  /** 拿播放資料時出錯（要登入、還沒報名…）。 */
  fail: RequestError | null;
};
const RATE_KEY = "hglobal:learn:rate";
const oldRate = Number(kv.get(RATE_KEY));
const EMPTY: Now = { track: null, phase: "loading", on: false, moved: false, ratio: null, live: false, muted: false, rate: oldRate >= 0.5 && oldRate <= 2 ? oldRate : 1, bad: null, soon: null, fail: null };
export const playing = createStore<Now>(EMPTY);
/** 現在第幾秒、到第幾秒結束、已經下載到第幾秒（影片原始的秒數）。 */
export const clock = createStore({ time: 0, end: 0, buffered: 0 });

const set = (change: Partial<Now>) => playing.set((x) => ({ ...x, ...change }));
/** 畫面不用知道的：正在拿哪一筆的資料、按下去的時間、這一筆的學習時數、重拿過網址沒有、倒數、開始動了要說的話、還掉「我在出聲」。 */
const at = {
  want: "",
  pressed: 0,
  lap: null as Lap | null,
  again: false,
  timer: undefined as ReturnType<typeof setTimeout> | undefined,
  note: null as { title: string; body: string } | null,
  quiet: null as (() => void) | null,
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
  bad(bad) {
    // 簽過的網址過期、網路斷一下：重新拿一次資料，從剛才的地方接著播。
    const t = playing.get().track;
    if (bad.why === "net" && t?.info && !at.again) {
      at.again = true;
      const time = clock.get().time;
      return void ask(t.info.lesson, t.info.course).then((i) => start(fromInfo(i, time || t.from), playing.get().on), () => set({ bad, phase: "bad" }));
    }
    set({ bad, phase: "bad" });
  },
});
function started(): void {
  if (at.pressed) speed("play", Date.now() - at.pressed);
  at.pressed = 0;
  at.quiet = takeVoice("player", player.pause);
  if (at.note) showFlash({ ...at.note, icon: "time-outline", tone: "plain" });
  at.note = null;
  set({ phase: "playing", on: true, moved: true, bad: null, soon: null });
}
/** 播完、收起來：背景音樂可以回來了。只是暫停不算。 */
function hush(): void {
  at.quiet?.();
  at.quiet = null;
}

const infoPath = (id: string, on?: string) => withQuery(`/lessons/${encodeURIComponent(id)}/play`, { on });
const ask = (id: string, on?: string): Promise<PlayInfo> => api<PlayInfo>("GET", infoPath(id, on));
export const fromInfo = (i: PlayInfo, sec: number | null = i.from): Track => ({ key: `lesson:${i.lesson}`, title: i.title, sub: i.sub, href: i.path, place: i.course, source: i.source, start: i.start, end: i.end, from: sec, ratio: i.ratio, pic: i.pic, faces: i.faces, info: i });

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
  set({ track: t, phase: play ? "waiting" : "loading", on: play, moved: false, ratio: t.ratio, live: false, muted: false, bad: null, soon: null, fail: null });
  driver.load({ source: t.source, start: t.start, end: t.end, from, rate }, play);
}

const SOON = 5;
/** 播完：記錄存好，還有下一筆就倒數；看不到畫面時（鎖定、別的 App）直接接。 */
function ended(): void {
  at.lap?.done(clock.get().end);
  hush();
  const n = playing.get().track?.info?.next;
  clock.set((x) => ({ ...x, time: x.end || x.time }));
  set({ phase: "ended", soon: n ? { ...n, left: SOON } : null });
  if (!n) return;
  if (hidden()) return player.next();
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

/** place＝在哪一頁的播放位置出現（課程編號、file:檔案編號）；沒有就縮在角落播。sec＝從第幾秒開始。自己的檔案給 url，YouTube 和串流給 source。 */
export type OpenFile = { key: string; title: string; sub?: string; href: string; place?: string; pic?: Pic | null; ratio?: number | null; sec?: number } & ({ url: string; sound: boolean } | { source: PlaySource });
export const player = {
  /** 先準備好這一筆（課程頁打開時）：按下去馬上能播。已經有東西在播就不動它。 */
  async ready(id: string, on?: string): Promise<void> {
    const now = playing.get();
    if (now.on || now.track?.key === `lesson:${id}`) return;
    at.want = id;
    const i = await ask(id, on).catch(() => null);
    if (i && at.want === id && !playing.get().on) start(fromInfo(i), false);
  },
  /** 播教材。sec＝從影片的第幾秒開始（留言的時間點、影片裡找到的一句），say＝跳過去時說一句；不給就接著上次的地方。 */
  async openLesson(id: string, { on, sec, say }: { on?: string; sec?: number; say?: string } = {}): Promise<void> {
    const now = playing.get();
    at.want = id;
    at.pressed = Date.now();
    /** 指定要從哪裡開始的說那裡；沒指定的說接著上次。 */
    const note = (t: Track) => (sec === undefined ? resumed(t) : { title: say ?? "跳到那一段", body: `從 ${clockText(Math.max(0, sec - t.start))} 開始播放` });
    if (now.track?.key === `lesson:${id}` && now.phase !== "bad") {
      if (sec !== undefined) player.seek(sec);
      at.note = sec === undefined && now.on ? null : note(now.track);
      set({ on: true, soon: null, phase: now.phase === "playing" ? "playing" : "waiting" });
      return driver.play(); // 要在按下去的這一刻送出，手機才准有聲音
    }
    driver.pause();
    clearTimeout(at.timer);
    set({ fail: null, soon: null });
    try {
      const i = await ask(id, on);
      if (at.want !== id) return;
      const t = fromInfo(i, sec ?? i.from);
      start(t, true);
      at.note = note(t);
    } catch (e) {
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
      set({ on: true, soon: null });
      return driver.play();
    }
    const source: PlaySource = "source" in f ? f.source : { type: "file", url: f.url, sound: f.sound };
    start({ key: f.key, title: f.title, sub: f.sub ?? "", href: f.href, place: f.place ?? "", source, start: 0, end: null, from: f.sec ?? null, ratio: f.ratio ?? null, pic: f.pic ?? null, faces: [], info: null }, true);
  },
  play(): void {
    const now = playing.get();
    if (!now.track) return;
    at.pressed = now.on ? 0 : Date.now();
    if (!now.on) at.note = resumed(now.track);
    set({ on: true, soon: null, muted: false });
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
    if (playing.get().phase === "ended") player.play();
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
  /** 接下一筆。 */
  next(): void {
    clearTimeout(at.timer);
    const i = playing.get().track?.info;
    if (i?.next) void player.openLesson(i.next.id, { on: i.course }).catch(() => undefined);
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
