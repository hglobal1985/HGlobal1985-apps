/** 字幕：伺服器給 { cues: [從第幾秒, 到第幾秒, 字][] }，秒數從這一段的開頭算。預設打開，開關記在這支手機。 */
import type { Reel } from "../../../../packages/shared/src/stage.ts";
import { $, cls, text } from "./dom.ts";
import { recall, remember } from "./env.ts";

export type Cue = [number, number, string];
/** 這一秒該顯示哪一句（二分法；兩句中間的空檔不顯示）。 */
export function cueAt(cues: Cue[], sec: number): string {
  let [a, b] = [0, cues.length - 1];
  while (a <= b) {
    const m = (a + b) >> 1;
    const c = cues[m]!;
    if (sec < c[0]) b = m - 1;
    else if (sec >= c[1]) a = m + 1;
    else return c[2];
  }
  return "";
}
const KEY = "reels_cc_on"; // 沿用舊網站的名字，會員原本關掉的照樣關著

export type Cc = { to(r: Reel | null, page: HTMLElement | null): void; at(sec: number): void; toggle(): boolean };
export function captions(root: HTMLElement): Cc {
  const btn = $(".cc", root);
  const got = new Map<string, Cue[]>();
  let on = recall(KEY) !== "0";
  let cues: Cue[] = [];
  let line: HTMLElement | null = null;
  let r: Reel | null = null;
  const paint = () => {
    cls(btn, "no", !r?.captions);
    cls(btn, "on", on && !!r?.captions);
    btn?.setAttribute("aria-pressed", String(on));
    if (!on) text(line, "");
  };
  const load = () => {
    const src = r?.captions;
    cues = (src && got.get(src)) || [];
    if (!src || cues.length || !on) return;
    fetch(src)
      .then((x) => (x.ok ? (x.json() as Promise<{ cues?: Cue[] }>) : null))
      .then((x) => {
        const list = (x?.cues ?? []).filter((c) => Array.isArray(c) && c[2]);
        got.set(src, list);
        if (r?.captions === src) cues = list;
      })
      .catch(() => undefined); // 抓不到字幕就不顯示，影片照播
  };
  return {
    to(next, page) {
      r = next;
      line = page && $(".cp", page);
      load();
      paint();
    },
    at: (sec) => on && line && text(line, cueAt(cues, sec)),
    toggle() {
      on = !on;
      remember(KEY, on ? "1" : "0");
      load();
      paint();
      return on;
    },
  };
}
