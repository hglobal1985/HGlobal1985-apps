/** 扭蛋的畫面（網頁版）：一堆蛋、搖、彈出一顆、打開；手指可以敲、抓起來丟、推。題目那張紙條是真的字，在 index.tsx，放得很大也看得清楚。 */
import { useEffect, useImperativeHandle, useLayoutEffect, useRef } from "react";
import { fade } from "@kit/theme";
import { gacha } from "@kit/theme/tokens.ts";
import { type Ball, Balls } from "./balls.ts";
import { eggSize } from "./core.ts";
import { type Capsule, drawCapsule, drawGlass, drawRoom } from "./capsule.web.ts";
import type { SceneProps } from "./scene-types.ts";
import { Taps } from "./taps.web.ts";

/** 抽一顆的每一段到第幾毫秒：搖完、彈到中間、晃完、打開、紙條出來。 */
const T = { mix: 1250, lift: 1900, wobble: 2620, card: 2900, end: 6200 } as const;
const CALM = { mix: 0, lift: 0, wobble: 0, card: 60, end: 80 } as const;
/** 抽出來的那一顆停在多高的地方（從上面算，佔到地板的幾成）。 */
const HIGH = 0.45;
const FULL = Math.PI * 2;
type Bit = { x: number; y: number; vx: number; vy: number; a: number; w: number; size: number; color: string; round: boolean };
type Show = { at: number; ball: Ball; g: number; big: Capsule; r: number; from: { x: number; y: number }; beats: Set<string>; bits: Bit[]; kicks: number };
const ease = (t: number): number => 1 - (1 - t) ** 3;
const over = (t: number): number => 1 + 2.4 * (t - 1) ** 3 + 1.4 * (t - 1) ** 2;
const part = (now: number, a: number, b: number): number => (b <= a ? 1 : Math.min(1, Math.max(0, (now - a) / (b - a))));

class Stage {
  readonly world = new Balls();
  private x: CanvasRenderingContext2D;
  private w = 0;
  private h = 0;
  private dpr = 1;
  private room: HTMLCanvasElement | null = null;
  private hand: { id: number; x: number; y: number; at: number; far: number; last: number } | null = null;
  private caps = new Map<number, Capsule>();
  private kinds: number[] = [];
  private show: Show | null = null;
  private taps = new Taps();
  private raf = 0;
  private last = 0;
  private idle = 0;
  props: SceneProps;
  constructor(private el: HTMLCanvasElement, props: SceneProps) {
    this.x = el.getContext("2d")!;
    this.props = props;
    this.world.onHit = (p) => this.props.onBeat("hit", p);
  }
  get floor(): number {
    // 畫面很矮（鍵盤打開、字放得很大）時，也要留一點地方給蛋。
    return Math.max(this.h * 0.35, 60, this.h - this.props.floor);
  }
  size(again = false): void {
    const box = this.el.getBoundingClientRect();
    const dpr = Math.min(3, window.devicePixelRatio || 1);
    if (!box.width || !box.height || (Math.abs(box.width - this.w) < 1 && Math.abs(box.height - this.h) < 1 && dpr === this.dpr && this.room && !again)) return;
    const first = !this.room;
    const wide = Math.abs(box.width - this.w) >= 1;
    [this.w, this.h, this.dpr] = [box.width, box.height, dpr];
    this.el.width = Math.round(this.w * dpr);
    this.el.height = Math.round(this.h * dpr);
    this.room = drawRoom(this.w, this.h, this.floor, dpr);
    this.world.box = { w: this.w, top: 0, floor: this.floor };
    // 只有變矮（鍵盤打開）不用重來。
    if (first || wide) this.fill();
    else this.world.still = false;
    this.wake();
  }
  /** 換一批蛋（題目變了、畫面寬度變了）。 */
  fill(): void {
    if (!this.w) return;
    this.kinds = [...this.props.balls];
    const r = eggSize(this.w, this.floor, this.kinds.length);
    this.caps.clear();
    this.show = null;
    this.world.fill(this.kinds.length, r, Math.random);
    // 不要動來動去的人，一打開就已經排好了。
    if (this.props.calm) for (let i = 0; i < 400 && !this.world.still; i++) this.world.move(0.05);
    this.wake();
  }
  private cap(g: number, r: number): Capsule {
    const had = this.caps.get(g);
    if (had) return had;
    const made = drawCapsule(r, this.dpr, g);
    this.caps.set(g, made);
    return made;
  }
  draw(): void {
    if (this.show || !this.world.list.length) return;
    const g = this.props.pick();
    const same = this.world.list.map((b, i) => ({ b, i })).filter(({ i }) => this.kinds[i] === g);
    // 挑上面一點的：從一堆底下穿出來不好看。
    const { b, i } = same.sort((p, q) => p.b.y - q.b.y)[0] ?? { b: this.world.list[0]!, i: 0 };
    this.kinds[i] = g;
    const r = Math.max(24, Math.min(this.w * 0.33, this.floor * 0.3, 170));
    this.show = { at: performance.now(), ball: b, g, big: drawCapsule(r, this.dpr, g), r, from: { x: b.x, y: b.y }, beats: new Set(), bits: [], kicks: 0 };
    this.beat("mix");
    this.wake();
  }
  reset(): void {
    const s = this.show;
    if (!s) return;
    // 打開的那一顆從上面掉回來。
    Object.assign(s.ball, { out: false, x: this.w * (0.25 + Math.random() * 0.5), y: -s.ball.r, vx: 0, vy: 0, w: 0, a: 0 });
    this.show = null;
    this.world.still = false;
    this.wake();
  }
  private beat(name: "mix" | "lift" | "open" | "done"): boolean {
    const s = this.show!;
    if (s.beats.has(name)) return false;
    s.beats.add(name);
    this.props.onBeat(name);
    return true;
  }
  /** 手指在畫面上：很快放開＝敲一下，拖著走＝抓著它（或推開），放開就飛出去。正在演抽出來那一段時不接。 */
  hands(e: PointerEvent): void {
    const box = this.el.getBoundingClientRect();
    const [x, y, now] = [e.clientX - box.left, e.clientY - box.top, performance.now()];
    if (e.type === "pointerdown") {
      if (this.hand || this.show) return;
      this.el.setPointerCapture(e.pointerId);
      this.hand = { id: e.pointerId, x, y, at: now, far: 0, last: now };
      this.world.touch(x, y);
      // 碰到的那一刻就要有反應，不等放開。
      const ball = this.world.at(x, y);
      this.props.onBeat("tap", this.taps.hit(x, y, ball, ball ? this.kinds[this.world.list.indexOf(ball)]! : 0, now, this.props.taps));
    } else if (this.hand?.id === e.pointerId) {
      const h = this.hand;
      h.far = Math.max(h.far, Math.hypot(x - h.x, y - h.y));
      if (e.type === "pointermove") {
        this.world.drag(x, y, (now - h.last) / 1000);
        h.last = now;
      } else {
        // 停住才放開的不會飛走。
        if (now - h.last > 90) this.world.drag(x, y, 1);
        this.world.letGo();
        this.hand = null;
        if (h.far < 10 && now - h.at < 350) this.props.onBeat("knock", this.world.knock(h.x, h.y, 1 + Math.min(5, this.taps.combo) * 0.16));
      }
    }
    this.wake();
  }
  wake(): void {
    if (this.raf) return;
    this.last = performance.now();
    this.raf = requestAnimationFrame(this.tick);
  }
  end(): void {
    cancelAnimationFrame(this.raf);
    this.raf = 0;
  }
  private tick = (now: number): void => {
    const dt = Math.min(0.05, Math.max(0, (now - this.last) / 1000));
    this.last = now;
    const moving = this.world.move(dt);
    const showing = this.show ? this.act(now, dt) : false;
    this.paint(now, dt);
    this.idle = moving || showing || this.taps.busy ? 0 : this.idle + 1;
    this.raf = this.idle > 2 ? 0 : requestAnimationFrame(this.tick);
  };
  /** 演到哪裡了；回還要不要繼續畫。 */
  private act(now: number, dt: number): boolean {
    const s = this.show!;
    const t = this.props.calm ? CALM : T;
    const at = now - s.at;
    if (at < t.mix) {
      // 越搖越大力。
      const due = Math.floor(at / 105);
      if (due >= s.kicks) {
        s.kicks = due + 1;
        this.world.kick(0.55 + at / 1500, Math.random, due % 2 ? 0.5 : -0.5);
      }
      s.from = { x: s.ball.x, y: s.ball.y };
      return true;
    }
    if (!s.ball.out) {
      s.ball.out = true;
      s.from = { x: s.ball.x, y: s.ball.y };
    }
    this.beat("lift");
    for (let i = 0; i < 3; i++) {
      if (at < t.lift + i * 220 || s.beats.has(`tick${i}`)) continue;
      s.beats.add(`tick${i}`);
      if (!this.props.calm) this.props.onBeat("tick", i);
    }
    if (at >= t.wobble && this.beat("open") && !this.props.calm) s.bits = this.confetti(s);
    if (at >= t.card) this.beat("done");
    for (const b of s.bits) {
      b.vy += 900 * dt;
      b.vx *= 1 - 1.3 * dt;
      b.vy *= 1 - 0.9 * dt;
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.a += b.w * dt;
    }
    return at < t.end;
  }
  private confetti(s: Show): Bit[] {
    const colors = [...gacha.caps.map((c) => c[1]), gacha.white, gacha.glow];
    return Array.from({ length: 110 }, (_, i) => {
      const at = -Math.PI / 2 + (Math.random() - 0.5) * 2.9;
      const v = 380 + Math.random() * 760;
      return { x: this.w / 2 + (Math.random() - 0.5) * s.r, y: this.floor * HIGH, vx: Math.cos(at) * v, vy: Math.sin(at) * v, a: Math.random() * FULL, w: (Math.random() - 0.5) * 16, size: 5 + Math.random() * 7, color: colors[i % colors.length]!, round: i % 4 === 0 };
    });
  }
  private paint(now: number, dt: number): void {
    const { x, w, h, dpr, floor } = this;
    const s = this.show;
    const t = this.props.calm ? CALM : T;
    const at = s ? now - s.at : 0;
    x.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (this.room) x.drawImage(this.room, 0, 0, w, h);
    // 搖的時候整台機器跟著晃。
    const shake = s && !this.props.calm && at < t.mix ? Math.sin(at / 24) * (2 + (at / t.mix) * 5) : 0;
    x.save();
    x.translate(shake, 0);
    for (const b of this.world.list) if (!b.out) this.shade(b, floor);
    this.world.list.forEach((b, i) => {
      if (b.out) return;
      const c = this.cap(this.kinds[i]!, b.r);
      const jelly = this.taps.shape(b, now);
      if (!jelly) return this.stamp(c, b.x, b.y, 1, b.a);
      const g = x.createRadialGradient(b.x, b.y, b.r * 0.6, b.x, b.y, b.r * 2);
      g.addColorStop(0, fade(gacha.white, 0.85 * jelly.lit));
      g.addColorStop(1, fade(gacha.glow, 0));
      x.fillStyle = g;
      x.fillRect(b.x - b.r * 2, b.y - b.r * 2, b.r * 4, b.r * 4);
      x.save();
      x.translate(b.x, b.y);
      x.scale(jelly.sx, jelly.sy);
      this.stamp(c, 0, 0, 1, b.a);
      x.restore();
    });
    if (!this.props.calm) this.taps.paint(x, now, dt);
    x.restore();
    drawGlass(x, w, floor);
    if (s && at >= t.mix) this.star(s, at, t);
  }
  /** 地上的影子：離地越近越黑。 */
  private shade(b: Ball, floor: number): void {
    const { x } = this;
    const up = Math.max(0, floor - b.y - b.r);
    const k = Math.max(0, 1 - up / (b.r * 5));
    if (!k) return;
    const g = x.createRadialGradient(0, 0, 0, 0, 0, b.r);
    g.addColorStop(0, fade(gacha.edge, 0.55 * k));
    g.addColorStop(1, fade(gacha.edge, 0));
    x.save();
    x.translate(b.x, floor + b.r * 0.04);
    x.scale(1, 0.2);
    x.fillStyle = g;
    x.fillRect(-b.r, -b.r, b.r * 2, b.r * 2);
    x.restore();
  }
  private stamp(c: Capsule, px: number, py: number, k: number, a: number, light = true): void {
    const { x } = this;
    const s = c.half * k;
    x.save();
    x.translate(px, py);
    x.save();
    x.rotate(a);
    for (const pic of [c.cup, c.lid]) x.drawImage(pic, -s, -s, s * 2, s * 2);
    x.restore();
    if (light) x.drawImage(c.light, -s, -s, s * 2, s * 2);
    x.restore();
  }
  /** 抽出來的那一顆：彈到中間、晃三下、打開。 */
  private star(s: Show, at: number, t: typeof T | typeof CALM): void {
    const { x, w, h, floor } = this;
    const [cx, cy] = [w / 2, floor * HIGH];
    const go = part(at, t.mix, t.lift);
    x.fillStyle = fade(gacha.dusk, 0.62 * ease(go));
    x.fillRect(0, 0, w, h);
    const open = part(at, t.wobble, t.wobble + 650);
    // 後面的光：越來越亮，打開時整個爆開。
    const glow = s.r * (1.2 + go * 0.9 + ease(open) * 1.6);
    const g = x.createRadialGradient(cx, cy, 0, cx, cy, glow);
    g.addColorStop(0, fade(gacha.glow, 0.95 * go));
    g.addColorStop(0.45, fade(gacha.tip, 0.45 * go));
    g.addColorStop(1, fade(gacha.tip, 0));
    x.fillStyle = g;
    x.fillRect(cx - glow, cy - glow, glow * 2, glow * 2);
    if (go > 0) this.rays(cx, cy, glow * 1.5, at / 2600, 0.2 * go);
    if (!open) {
      const k = (s.ball.r + (s.r - s.ball.r) * over(go)) / s.r;
      const wob = part(at, t.lift, t.wobble);
      const step = (wob * 3) % 1;
      const swing = wob > 0 && wob < 1 ? Math.sin(step * FULL) * (0.1 + wob * 0.12) * (1 - step * 0.5) : 0;
      const hop = Math.sin(go * Math.PI) * this.h * 0.07;
      const lx = s.from.x + (cx - s.from.x) * ease(go);
      const ly = s.from.y + (cy - s.from.y) * ease(go) - hop;
      this.stamp(s.big, lx + swing * 40, ly - Math.abs(swing) * 60, k, s.ball.a * (1 - go) + swing + go * (1 - go) * 5);
    } else {
      // 蓋子飛走、下半沉下去。
      const e = ease(open);
      const d = s.big.half;
      for (const [pic, dx, dy, a] of [[s.big.cup, 0, e * h * 0.6, e * 0.5], [s.big.lid, e * w * 0.35, -e * h * 0.75, e * 2.4]] as const) {
        x.save();
        x.globalAlpha = Math.max(0, 1 - open * 1.05);
        x.translate(cx + dx, cy + dy);
        x.rotate(a);
        x.drawImage(pic, -d, -d, d * 2, d * 2);
        x.restore();
      }
      const flash = 1 - part(at, t.wobble, t.wobble + 260);
      if (flash > 0) {
        x.fillStyle = fade(gacha.white, 0.75 * flash);
        x.fillRect(0, 0, w, h);
      }
    }
    for (const b of s.bits) {
      x.save();
      x.globalAlpha = 1 - part(at, t.end - 900, t.end);
      x.translate(b.x, b.y);
      x.rotate(b.a);
      x.scale(1, Math.cos(b.a * 1.7));
      x.fillStyle = b.color;
      if (b.round) x.beginPath(), x.arc(0, 0, b.size * 0.5, 0, FULL), x.fill();
      else x.fillRect(-b.size / 2, -b.size * 0.3, b.size, b.size * 0.6);
      x.restore();
    }
  }
  private rays(cx: number, cy: number, r: number, turn: number, alpha: number): void {
    const { x } = this;
    x.fillStyle = fade(gacha.glow, alpha);
    for (let i = 0; i < 10; i++) {
      const a = turn + (i / 10) * FULL;
      x.beginPath();
      x.moveTo(cx, cy);
      x.arc(cx, cy, r, a, a + 0.3);
      x.closePath();
      x.fill();
    }
  }
}
export function Scene(props: SceneProps) {
  const el = useRef<HTMLCanvasElement>(null);
  const stage = useRef<Stage | null>(null);
  useLayoutEffect(() => {
    if (stage.current) stage.current.props = props;
  });
  useEffect(() => {
    const s = (stage.current = new Stage(el.current!, props));
    const node = el.current!;
    const hands = (e: PointerEvent) => s.hands(e);
    const kinds = ["pointerdown", "pointermove", "pointerup", "pointercancel"] as const;
    for (const k of kinds) node.addEventListener(k, hands);
    const look = new ResizeObserver(() => s.size());
    look.observe(el.current!);
    s.size();
    return () => {
      look.disconnect();
      for (const k of kinds) node.removeEventListener(k, hands);
      s.end();
      stage.current = null;
    };
    // 只建一次；後來的 props 由上面那個放進去。
    // eslint-disable-next-line hooks/exhaustive-deps
  }, []);
  // 按鈕那一塊的高度量好了、變了。
  useEffect(() => stage.current?.size(true), [props.floor]);
  // 題目變了（問過一題、換了一位）：換一批蛋。
  const kinds = props.balls.join();
  const was = useRef(kinds);
  useEffect(() => {
    if (was.current !== kinds) stage.current?.fill();
    was.current = kinds;
  }, [kinds]);
  useImperativeHandle(props.ref, () => ({
    draw: () => stage.current?.draw(),
    reset: () => stage.current?.reset(),
    nudge: (power, dx, dy) => {
      stage.current?.world.kick(power, Math.random, dx, dy);
      stage.current?.wake();
    },
    lean: (x, y) => {
      const s = stage.current;
      s?.world.lean(x, y);
      if (s && !s.world.still) s.wake();
    },
  }));
  return <canvas ref={el} aria-hidden style={{ position: "absolute", inset: 0, width: "100%", height: "100%", display: "block", touchAction: "none", cursor: "grab" }} />;
}
