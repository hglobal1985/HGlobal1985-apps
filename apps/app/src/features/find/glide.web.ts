/**
 * 找課的動作（網頁版）。只動 transform 和 opacity；有東西在動才算下一格，停下來就完全不跑。
 *  ・標籤：前緣先走、後緣跟上，中間拉長，像水一樣。
 *  ・反光：畫面中間有一條看不見的光，封面捲過它的時候亮一下；滑鼠移過、安卓手機歪一歪也會亮。
 *    iPhone 要先跳出系統的允許視窗才讀得到傾斜，所以不問，只用捲動和手指。
 */
import type { ScrollViewInstance } from "react-native";
import type { Glide, Paint, Source } from "./glide-types.ts";

/** 標籤上下各留幾點、圓角、和右邊接起來的反圓角、拉到最長時左邊縮進去幾點。 */
const [INSET, CAP, CURVE, THIN] = [3, 20, 16, 22];
/** 追上去的快慢（毫秒，越小越快）：前緣、後緣、出現、反光熄掉。 */
const [LEAD, TRAIL, SHOW, DIM] = [55, 150, 70, 170];
const JUMP_MS = 320;
const html = (x: unknown): HTMLElement | null => x as HTMLElement | null;
const chase = (from: number, to: number, dt: number, tau: number): number => (Math.abs(to - from) < 0.002 ? to : from + (to - from) * (1 - Math.exp(-dt / tau)));
const put = (el: Element | undefined, transform: string): void => void (el && ((el as HTMLElement).style.transform = transform));

export function createGlide(): Glide {
  const fans = new Set<(y: number, at: number | null, from: number | null) => void>();
  const lights = new Map<HTMLElement, { y: number; x: number; on: boolean }>();
  let p: Paint | null = null;
  let src: Source | null = null;
  let [main, rail, blob]: (HTMLElement | null)[] = [null, null, null];
  let held: number | null = null;
  /** 正在自己捲過去。at＝什麼時候開始動；0 是還在等要看的那幾排畫好。 */
  let trip: { from: number; to: number; at: number } | null = null;
  /** 最後一次捲到哪。版面變短時瀏覽器會先把位置夾住，那時候再問就不準了。 */
  let rest = 0;
  let raf = 0;
  let last = 0;
  // 標籤的兩邊現在在第幾格、看不看得見；反光多亮、那條光偏了多少。
  let [a, b, seen, glow, lean] = [0, 0, 0, 0, 0];
  let [movedAt, tiltAt, railSet, said] = [-1e4, -1e4, -1, ""];
  let under: { el: HTMLElement; left: number; w: number; x: number } | null = null;

  const kick = (): void => {
    if (!raf) {
      last = performance.now();
      raf = requestAnimationFrame(frame);
    }
  };
  function drawBlob(): void {
    if (!blob || !p) return;
    blob.style.opacity = String(seen);
    if (!seen) return;
    const top = Math.min(a, b) * p.row + INSET;
    const end = (Math.max(a, b) + 1) * p.row - INSET;
    const long = Math.max(0, end - top - (p.row - INSET * 2));
    const slim = Math.min(THIN, long * 0.16);
    const mid = Math.min(p.soft.length - 1, Math.max(0, (a + b) / 2));
    const [low, high] = [Math.floor(mid), Math.ceil(mid)];
    [low, high].forEach((zone, k) => {
      const layer = html(blob!.children[k]);
      if (!layer) return;
      if (k) layer.style.opacity = String(mid - low);
      if (layer.style.color !== p!.soft[zone]) layer.style.color = p!.soft[zone]!;
      const [up, cap, body, foot, down, bar] = [...layer.children];
      put(up, `translateY(${top - CURVE}px)`);
      put(cap, `translate(${slim}px, ${top}px)`);
      put(body, `translate(${slim}px, ${top + CAP - 0.5}px) scaleY(${Math.max(0, end - top - CAP * 2 + 1)})`);
      put(foot, `translate(${slim}px, ${end - CAP}px)`);
      put(down, `translateY(${end}px)`);
      put(bar, `translateY(${top + 5}px) scaleY(${Math.max(1, end - top - 10)})`);
      if (bar) (bar as HTMLElement).style.color = p!.ink[zone]!;
    });
  }
  function drawLight(y: number): void {
    if (!p || !main) return;
    const [line, band] = [y + p.view * (0.5 + lean * 0.5), Math.max(90, p.view * 0.2)];
    for (const [el, x] of lights) {
      const hover = under?.el === el;
      const t = hover ? under!.x : (line - x.y) / band + (x.x - 0.5) * 0.7 + 0.5;
      const on = t > 0 && t < 1 && (hover || glow > 0.01);
      if (!on && !x.on) continue;
      x.on = on;
      el.style.opacity = on ? String((hover ? 1 : glow) * Math.min(1, Math.sin(t * Math.PI) * 1.8)) : "0";
      if (on) el.style.transform = `translateX(${-135 + t * 425}%) skewX(-20deg)`;
    }
  }
  function frame(now: number): void {
    raf = 0;
    const dt = Math.min(64, Math.max(1, now - last));
    last = now;
    if (!p) return;
    if (trip && main) {
      trip.at ||= now;
      const t = Math.min(1, (now - trip.at) / JUMP_MS);
      main.scrollTop = trip.from + (trip.to - trip.from) * (1 - (1 - t) ** 3);
      if (t >= 1) trip = null;
    }
    const y = (rest = main?.scrollTop ?? 0);
    // 自己捲過去的時候，標籤和要畫哪幾排都直接看終點：不會一路換好幾次。
    const goal = trip ? trip.to : y;
    const box = html(src?.box);
    const at = held ?? src?.spot(box === main ? goal : (box?.scrollTop ?? 0)) ?? null;
    // 標籤
    const want = at === null ? 0 : 1;
    if (at !== null) {
      if (seen < 0.02 || p.calm) [a, b] = [at, at];
      else [a, b] = [chase(a, at, dt, held === null ? LEAD : 18), chase(b, at, dt, held === null ? TRAIL : 85)];
    }
    seen = p.calm ? want : chase(seen, want, dt, SHOW);
    drawBlob();
    // 反光：剛捲過、剛歪過才亮
    const lit = !p.calm && (now - movedAt < 110 || now - tiltAt < 160);
    glow = lit ? chase(glow, 1, dt, 60) : chase(glow, 0, dt, DIM);
    drawLight(y);
    // 左邊放不下時一起捲
    if (p.rail && rail && box && box === main && held === null) {
      railSet = Math.round(p.rail(y, at));
      if (Math.abs(rail.scrollTop - railSet) > 0.5) rail.scrollTop = railSet;
    }
    tell(goal, at);
    if (trip || seen !== want || (at !== null && (a !== at || b !== at)) || glow > 0 || lit) kick();
  }
  function tell(y: number, at: number | null): void {
    const zone = at === null ? null : Math.round(at);
    const from = trip?.from ?? null;
    if (said === `${y}:${zone}:${from}`) return;
    said = `${y}:${zone}:${from}`;
    fans.forEach((fn) => fn(y, zone, from));
  }
  const moved = (): void => {
    movedAt = performance.now();
    if (main) rest = main.scrollTop;
    kick();
  };
  const stopTrip = (): void => void (trip = null);
  /** 左邊被手指捲：還在第一個畫面時右邊要跟著，兩邊才對得齊。 */
  const railMoved = (): void => {
    if (!p?.rail || !rail || !main || Math.abs(rail.scrollTop - railSet) < 2) return;
    const most = p.total - p.view;
    railSet = rail.scrollTop;
    if (main.scrollTop <= most + 1) main.scrollTop = rail.scrollTop;
  };
  const over = (e: PointerEvent): void => {
    if (e.pointerType !== "mouse" || p?.calm) return;
    const el = html((e.target as Element).closest?.("[data-hold]")?.querySelector("[data-shine]") ?? null);
    if (el !== (under?.el ?? null)) {
      const r = el?.parentElement?.getBoundingClientRect();
      under = el && r ? { el, left: r.left, w: r.width, x: 0 } : null;
    }
    if (under) under.x = 0.08 + 0.84 * Math.min(1, Math.max(0, (e.clientX - under.left) / under.w));
    kick();
  };
  const out = (): void => {
    under = null;
    kick();
  };
  let level: number | null = null;
  const tilt = (e: DeviceOrientationEvent): void => {
    if (!main?.clientHeight || p?.calm || e.gamma === null || e.beta === null) return;
    const now = e.gamma + e.beta * 0.4;
    // 慢慢記住平常拿的角度：只有「歪一下」才亮，一直斜斜地拿不會亮著。
    level = level === null ? now : level + (now - level) * 0.03;
    const next = Math.max(-1, Math.min(1, (now - level) / 14));
    if (Math.abs(next - lean) < 0.03) return;
    lean = next;
    if (Math.abs(next) > 0.12) {
      tiltAt = performance.now();
      kick();
    }
  };
  return {
    paint(next) {
      p = next;
      kick();
    },
    rail(box: ScrollViewInstance | null) {
      rail?.removeEventListener("scroll", railMoved);
      rail = html(box);
      rail?.addEventListener("scroll", railMoved, { passive: true });
    },
    blob(el) {
      blob = html(el);
      kick();
    },
    follow(s) {
      html(src?.box)?.removeEventListener("scroll", kick);
      src = s;
      html(s?.box)?.addEventListener("scroll", kick, { passive: true });
      said = "";
      kick();
    },
    base(box) {
      const el = html(box);
      main = el;
      if (!el) return () => undefined;
      const asks = typeof (globalThis.DeviceOrientationEvent as unknown as { requestPermission?: unknown } | undefined)?.requestPermission === "function";
      const phone = !asks && matchMedia("(pointer: coarse)").matches;
      const how = { passive: true } as const;
      el.addEventListener("scroll", moved, how);
      for (const t of ["touchstart", "wheel"]) el.addEventListener(t, stopTrip, how);
      el.addEventListener("pointermove", over, how);
      el.addEventListener("pointerleave", out, how);
      if (phone) window.addEventListener("deviceorientation", tilt, how);
      kick();
      return () => {
        el.removeEventListener("scroll", moved);
        for (const t of ["touchstart", "wheel"]) el.removeEventListener(t, stopTrip);
        el.removeEventListener("pointermove", over);
        el.removeEventListener("pointerleave", out);
        if (phone) window.removeEventListener("deviceorientation", tilt);
        cancelAnimationFrame(raf);
        raf = 0;
        trip = null;
        main = null;
      };
    },
    jump(y, now) {
      if (!main || !p) return;
      const to = Math.max(0, Math.min(y, main.scrollHeight - main.clientHeight));
      const [from, near] = [main.scrollTop, p.view * 0.85];
      // iPhone 還在滑的時候改位置會被蓋掉：先停一下。
      if (performance.now() - movedAt < 150) {
        main.style.overflowY = "hidden";
        void main.offsetHeight;
        main.style.overflowY = "";
      }
      const start = Math.abs(to - from) > near ? to - Math.sign(to - from) * near : from;
      if (now || p.calm) {
        trip = null;
        main.scrollTop = to;
      } else {
        main.scrollTop = start;
        trip = { from: start, to, at: 0 };
      }
      // 馬上畫好要看的那幾排，和位置一起換，中間不會閃一下空白。
      tell(to, held ?? (html(src?.box) === main ? (src?.spot(to) ?? null) : null));
      kick();
    },
    shift(to) {
      if (!main) return;
      const y = to(rest);
      if (trip) trip = { ...trip, from: to(trip.from), to: to(trip.to) };
      if (Math.abs(y - main.scrollTop) > 1) main.scrollTop = y;
      rest = main.scrollTop;
      kick();
    },
    spot: () => rest,
    hold(at) {
      held = at;
      kick();
    },
    listen(fn) {
      fans.add(fn);
      said = "";
      kick();
      return () => void fans.delete(fn);
    },
    shine(el, y, x) {
      const box = html(el);
      if (!box) return () => undefined;
      lights.set(box, { y, x, on: false });
      return () => void lights.delete(box);
    },
    tell: () => undefined,
    lock(on) {
      if (main) main.style.overflowY = on ? "hidden" : "";
    },
  };
}
