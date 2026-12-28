/** 字幕：伺服器給 { cues: [從第幾秒, 到第幾秒, 字][] }，秒數從這一段的開頭算。預設打開，開關記在這支手機。 */
import { REEL_KEYS, type Reel } from "../../../../packages/shared/src/stage.ts";
import { CC_DEFAULT, ccClean, ccCss } from "../../src/features/play/captions/style.ts";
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
const on0 = (): boolean => recall(REEL_KEYS.cc) !== "0";
/** 短影音的字幕多大（和 view/css.ts 的 .cp 一樣）；他自己調過大小的，照比例跟著變。 */
const PX = 21;
/** 他在「設定 › 字幕」調過的樣子；沒調過就用短影音自己的。 */
function mine(line: HTMLElement | null): void {
  const raw = recall("hglobal:learn:cc-style");
  if (!raw || !line) return;
  try {
    const s = ccClean(JSON.parse(raw));
    const px = Math.round((PX * s.size) / CC_DEFAULT.size);
    const css = { ...ccCss(s, px), fontSize: `calc(${px}px*var(--fs))`, lineHeight: "1.3" };
    for (const [k, v] of Object.entries(css)) if (v !== undefined) (line.style as unknown as Record<string, string>)[k] = typeof v === "number" ? `${v}px` : v;
  } catch {
    /* 存壞了：照原本的樣子 */
  }
}

export type Cc = { to(r: Reel | null, page: HTMLElement | null): void; at(sec: number): void; /** 按 CC：回一句要給人看的話。 */ toggle(): string };
export function captions(root: HTMLElement): Cc {
  const btn = $(".cc", root);
  const got = new Map<string, Cue[]>();
  let on = on0();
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
      on = on0(); // 在設定頁改過的，換下一支就照新的
      line = page && $(".cp span", page);
      mine(line);
      load();
      paint();
    },
    at: (sec) => on && line && text(line, cueAt(cues, sec)),
    toggle() {
      if (!r?.captions) return "這支影片還沒有字幕";
      on = !on;
      remember(REEL_KEYS.cc, on ? "1" : "0");
      load();
      paint();
      return on ? "字幕：打開" : "字幕：關掉";
    },
  };
}
