/**
 * 手指點蛋的效果（杜杜龍 2027-01-01：點了要有酷炫的反應）：蛋像果凍一樣壓扁再彈開、發光，光圈往外擴、噴出同色的星星和彩色小點。
 * 連續點會越來越大、聲音越來越高，第三下開始寫「×3」，一直數下去；每幾下整片放一次煙火（後台設，平常五下）。沒點到蛋不算，也不會斷掉。只管畫；蛋怎麼飛在 balls.ts。
 */
import { fade } from "@kit/theme";
import { gacha } from "@kit/theme/tokens.ts";
import type { Ball } from "./balls.ts";

const FULL = Math.PI * 2;
/** 點到第幾下以後，光圈和彩色小點就不再變大、變多：再多手機會卡。 */
const TOP = 5;
type Bit = { x: number; y: number; vx: number; vy: number; a: number; w: number; size: number; color: string; star: boolean; at: number; life: number };
type Ring = { x: number; y: number; r: number; to: number; color: string; at: number; life: number; line: number };
type Jelly = { at: number; power: number };
const star = (x: CanvasRenderingContext2D, r: number): void => {
  x.beginPath();
  for (let i = 0; i < 10; i++) {
    const d = i % 2 ? r * 0.44 : r;
    const a = (i / 10) * FULL - Math.PI / 2;
    x.lineTo(Math.cos(a) * d, Math.sin(a) * d);
  }
  x.closePath();
  x.fill();
};
export class Taps {
  private bits: Bit[] = [];
  private rings: Ring[] = [];
  private jelly = new Map<Ball, Jelly>();
  private said: { x: number; y: number; n: number; at: number; boom: boolean; tip: string } | null = null;
  private last = -Infinity;
  /** 現在是連續第幾下。 */
  combo = 0;

  /** 點了一下；ball＝點到的那一顆，沒點到是 null。回現在是連續第幾下（沒點到回 0）。how＝隔多久以內算連續（毫秒）、每幾下放煙火；tip＝「×幾」下面多寫的一行。 */
  hit(x: number, y: number, ball: Ball | null, kind: number, now: number, how: { chain: number; boom: number; tip: (n: number) => string }): number {
    if (ball) {
      this.combo = now - this.last < how.chain ? this.combo + 1 : 1;
      this.last = now;
    }
    const all = this.combo;
    const n = Math.min(TOP, all);
    const boom = all % how.boom === 0;
    const [hi, base] = gacha.caps[kind] ?? gacha.caps[0];
    const r = ball?.r ?? 24;
    const ring = (to: number, color: string, wait: number, line: number, life = 520) => this.rings.push({ x, y, r: r * 0.5, to, color, at: now + wait, life, line });
    if (!ball) return ring(r * 2.4, gacha.white, 0, 4), this.spray(x, y, 6, 150, [gacha.white, gacha.glow], now), 0;
    this.jelly.set(ball, { at: now, power: 0.3 + n * 0.05 });
    ring(r * (2.2 + n * 0.35), gacha.white, 0, 6);
    ring(r * (2.9 + n * 0.5), base, 70, 5);
    this.spray(x, y, 14 + n * 6, 260 + n * 55, [hi, base, gacha.white, gacha.glow], now);
    if (boom) {
      ring(r * 9, gacha.glow, 120, 10, 800);
      for (let i = 0; i < 3; i++) this.spray(x + (i - 1) * r * 1.6, y - r, 22, 620, gacha.caps.map((c) => c[1]), now + i * 90);
    }
    this.said = all >= 3 ? { x, y: y - r * 1.4, n: all, at: now, boom, tip: how.tip(all) } : null;
    return all;
  }
  private spray(x: number, y: number, n: number, v: number, colors: readonly string[], at: number): void {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * FULL;
      const k = v * (0.45 + Math.random() * 0.75);
      this.bits.push({ x, y, vx: Math.cos(a) * k, vy: Math.sin(a) * k - v * 0.35, a: Math.random() * FULL, w: (Math.random() - 0.5) * 14, size: 4 + Math.random() * 7, color: colors[i % colors.length]!, star: i % 2 === 0, at, life: 520 + Math.random() * 420 });
    }
  }
  /** 這一顆現在被壓成什麼樣子：寬、高各幾倍、有多亮。 */
  shape(b: Ball, now: number): { sx: number; sy: number; lit: number } | null {
    const j = this.jelly.get(b);
    if (!j) return null;
    const t = (now - j.at) / 620;
    if (t >= 1) return this.jelly.delete(b), null;
    // 先壓扁，再越彈越小。
    const k = j.power * Math.cos(t * 21) * (1 - t) ** 2;
    return { sx: 1 + k, sy: 1 - k, lit: (1 - t) ** 2 };
  }
  get busy(): boolean {
    return !!(this.bits.length || this.rings.length || this.jelly.size || this.said);
  }
  paint(x: CanvasRenderingContext2D, now: number, dt: number): void {
    for (const g of this.rings) {
      const t = (now - g.at) / g.life;
      if (t < 0 || t >= 1) continue;
      const e = 1 - (1 - t) ** 3;
      x.strokeStyle = fade(g.color, 0.9 * (1 - t));
      x.lineWidth = g.line * (1 - t * 0.7);
      x.beginPath();
      x.arc(g.x, g.y, g.r + (g.to - g.r) * e, 0, FULL);
      x.stroke();
    }
    this.rings = this.rings.filter((g) => now - g.at < g.life);
    for (const b of this.bits) {
      const t = (now - b.at) / b.life;
      if (t < 0 || t >= 1) continue;
      b.vy += 620 * dt;
      b.vx *= 1 - 2.2 * dt;
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.a += b.w * dt;
      x.save();
      x.globalAlpha = Math.min(1, (1 - t) * 1.8);
      x.translate(b.x, b.y);
      x.rotate(b.a);
      x.fillStyle = b.color;
      if (b.star) star(x, b.size);
      else x.beginPath(), x.arc(0, 0, b.size * 0.5, 0, FULL), x.fill();
      x.restore();
    }
    this.bits = this.bits.filter((b) => now - b.at < b.life);
    const s = this.said;
    if (!s) return;
    const t = (now - s.at) / 700;
    if (t >= 1) return void (this.said = null);
    const size = (26 + Math.min(TOP + (s.boom ? 2 : 0), s.n) * 5) * Math.min(1, 0.4 + t * 5);
    x.save();
    x.globalAlpha = Math.min(1, (1 - t) * 2);
    x.font = `900 ${size}px system-ui, sans-serif`;
    x.textAlign = "center";
    x.lineJoin = "round";
    x.lineWidth = size * 0.24;
    x.strokeStyle = gacha.ink;
    x.fillStyle = s.boom ? gacha.tip : gacha.white;
    x.strokeText(`×${s.n}`, s.x, s.y - t * 46);
    x.fillText(`×${s.n}`, s.x, s.y - t * 46);
    if (s.tip) {
      x.font = "900 17px system-ui, sans-serif";
      x.lineWidth = 5;
      x.fillStyle = gacha.white;
      x.strokeText(s.tip, s.x, s.y - t * 46 + 24);
      x.fillText(s.tip, s.x, s.y - t * 46 + 24);
    }
    x.restore();
  }
}
