/**
 * 學習時數：邊播邊算真的播過哪幾格，每分鐘、暫停、播完、離開時送給伺服器（POST /watch）。
 * 沒有網路時先記在手機裡，連上以後再補送。訪客、用別人的身分看都不記。
 */
import type { CoursePage, PlayInfo, WatchBack, WatchSend } from "@shared/watch/course.ts";
import { api, peek, put, refresh } from "@kit/data";
import { sessionStore } from "@kit/session";
import { currentSkin } from "@kit/skin";
import { createStore, kv } from "@kit/store";
import { flashText } from "@kit/ui";
import { hidden, sendLast } from "./here";
import { keepTodo, sentTodo, Steps, type Todo } from "./lap.ts";

const TODO_KEY = "hg:watch:todo";
const readTodo = (): Todo[] => {
  try {
    const v: unknown = JSON.parse(kv.get(TODO_KEY) ?? "[]");
    return Array.isArray(v) ? (v as Todo[]) : [];
  } catch {
    return [];
  }
};
const me = (): string | null => {
  const { viewer, viewAs } = sessionStore.get();
  return viewAs ? null : (viewer?.id ?? null);
};
/** 正在看的這一筆看過幾成（教材列上的圈圈跟著動）。 */
export const walked = createStore<{ lesson: string; pct: number } | null>(null);

export class Lap {
  private readonly steps: Steps;
  /** 這次進來總共播了幾秒：滿三秒算看一次。 */
  private total = 0;
  private counted = false;
  private sentAt = Date.now();
  readonly info: PlayInfo;
  constructor(info: PlayInfo, at: number, long: number) {
    this.info = info;
    this.steps = new Steps(info.start, at, long, info.cells, Date.now());
    walked.set({ lesson: info.lesson, pct: this.steps.walk.pct });
  }
  tick(time: number, rate: number): void {
    const had = this.steps.sec;
    this.steps.tick(time, rate, Date.now());
    this.total += this.steps.sec - had;
    if (walked.get()?.pct !== this.steps.walk.pct) walked.set({ lesson: this.info.lesson, pct: this.steps.walk.pct });
    if (!this.counted && this.total >= 3) {
      this.counted = true;
      void api("POST", `/lessons/${encodeURIComponent(this.info.lesson)}/played`).catch(() => undefined);
    }
    if (Date.now() - this.sentAt >= Math.max(15, this.info.every) * 1000) this.save();
  }
  jump(to: number): void {
    this.steps.jump(to, Date.now());
  }
  long(sec: number): void {
    this.steps.long(sec);
  }
  done(end: number): void {
    this.steps.finish(end, Date.now());
    this.save();
  }
  /** leaving＝正在離開網頁：用瀏覽器的「離開後照樣送」。 */
  save(leaving = false): void {
    const who = me();
    if (!who || !this.info.key || (this.steps.sec < 1 && !this.steps.more)) return;
    const x: WatchSend = { lesson: this.info.lesson, key: this.info.key, cells: this.steps.walk.cells, pos: Math.round(this.steps.at), long: Math.round(this.steps.walk.long * 10) / 10, sec: Math.round(this.steps.sec), on: this.info.course };
    this.steps.reset();
    this.sentAt = Date.now();
    kv.set(TODO_KEY, JSON.stringify(keepTodo(readTodo(), x, who)));
    if (!leaving || !sendLast("/watch", { list: mine(who) })) void flushWatch(this);
  }
  take(b: WatchBack): void {
    if (b.play === this.info.play) this.steps.add(b.cells);
  }
}
const mine = (who: string): Todo[] => readTodo().filter((x) => x.me === who).slice(0, 20);

let busy = false;
/** 把還沒送到的送出去。開機、連上網路時也會叫一次。 */
export async function flushWatch(lap: Lap | null = null): Promise<void> {
  const who = me();
  const sent = who ? mine(who) : [];
  if (busy || !sent.length) return;
  busy = true;
  try {
    const { list } = await api<{ list: WatchBack[] }>("POST", "/watch", { list: sent.map(({ me: _me, n: _n, ...x }) => x) });
    const left = sentTodo(readTodo(), sent);
    if (left.length) kv.set(TODO_KEY, JSON.stringify(left));
    else kv.del(TODO_KEY);
    for (const b of list) {
      lap?.take(b);
      tell(b, sent.find((x) => x.lesson === b.lesson)?.pos ?? null);
    }
    // 看完整版可能一次看完好幾堂：只慶祝一次。
    cheerOnce(list.filter((b) => b.fresh));
  } catch {
    // 沒有網路、會員中心忙：留著，下一分鐘再送。
  } finally {
    busy = false;
  }
}

/** 伺服器算好了：課程頁上那一筆的進度跟著變（完整版和分段會一起回來）。 */
function tell(b: WatchBack, pos: number | null): void {
  const path = `/courses/${b.on}`;
  const page = peek<CoursePage>(path);
  if (page) {
    const lessons = page.lessons.map((l) => (l.play === b.play ? { ...l, my: { pct: b.pct, pos: pos ?? l.my?.pos ?? null, done: b.done } } : l));
    put(path, { ...page, lessons, done: page.done + (b.fresh && !page.full.includes(b.lesson) ? 1 : 0) });
  }
}
function cheerOnce(fresh: readonly WatchBack[]): void {
  if (!fresh.length) return;
  void refresh("/home");
  if (hidden()) return;
  const { cheer, say } = currentSkin();
  const whole = fresh.some((b) => b.course);
  cheer(whole ? "course" : "lesson");
  flashText(whole ? say.courseDone : say.lessonDone);
}
