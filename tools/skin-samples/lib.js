/* 共用的畫圖小工具 */
const TAU = Math.PI * 2, clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x)), mix = (a, b, k) => a + (b - a) * k;
const span = (t, a, b) => clamp((t - a) / (b - a)), out3 = (k) => 1 - (1 - k) ** 3, inOut = (k) => (k < 0.5 ? 4 * k ** 3 : 1 - (-2 * k + 2) ** 3 / 2);
const back = (k) => 1 + 2.7 * (k - 1) ** 3 + 1.7 * (k - 1) ** 2;
const rng = (s) => () => { s |= 0; s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const hash = (n) => rng(n * 7919 + 13)();
const DPR = () => (globalThis.NYE_DPR ?? 2);
const lg = (g, x0, y0, x1, y1, st) => { const q = g.createLinearGradient(x0, y0, x1, y1); st.forEach((c, i) => (Array.isArray(c) ? q.addColorStop(c[0], c[1]) : q.addColorStop(i / (st.length - 1), c))); return q; };
const rg = (g, x, y, r, st, r0 = 0) => { const q = g.createRadialGradient(x, y, r0, x, y, r); st.forEach((c, i) => (Array.isArray(c) ? q.addColorStop(c[0], c[1]) : q.addColorStop(i / (st.length - 1), c))); return q; };
const hexA = (h, a) => h + Math.round(clamp(a) * 255).toString(16).padStart(2, "0");
const blend = (a, b, k) => "#" + [1, 3, 5].map((i) => Math.round(mix(parseInt(a.slice(i, i + 2), 16), parseInt(b.slice(i, i + 2), 16), k)).toString(16).padStart(2, "0")).join("");
const box = new Map();
/** 不會動的先畫好存著。 */
function kept(key, w, h, draw) {
  const k = `${key}:${Math.round(w)}x${Math.round(h)}`;
  let c = box.get(k);
  if (!c) { c = document.createElement("canvas"); c.width = Math.ceil(w * DPR()); c.height = Math.ceil(h * DPR()); const g = c.getContext("2d"); g.scale(DPR(), DPR()); draw(g, w, h); box.set(k, c); }
  return c;
}
const put = (g, c, x, y, w, h) => g.drawImage(c, x, y, w, h);
const circle = (g, x, y, r, fill) => { g.beginPath(); g.arc(x, y, Math.max(0, r), 0, TAU); g.fillStyle = fill; g.fill(); };
const at = (g, x, y, rot, s, fn) => { g.save(); g.translate(x, y); if (rot) g.rotate(rot); if (s !== 1) Array.isArray(s) ? g.scale(s[0], s[1]) : g.scale(s, s); fn(g); g.restore(); };
function words(g, str, x, y, size, o = {}) {
  g.save(); g.font = `${o.w ?? 900} ${size}px ${o.f ?? "Serif9"}`; g.textAlign = o.align ?? "center"; g.textBaseline = "middle"; if (o.ls) g.letterSpacing = `${o.ls}px`;
  g.globalAlpha *= o.a ?? 1;
  if (o.glow) { g.shadowColor = o.glow; g.shadowBlur = (o.blur ?? 18) * DPR(); }
  if (o.line) { g.lineJoin = "round"; g.lineWidth = o.lw ?? 6; g.strokeStyle = o.line; g.strokeText(str, x, y); }
  g.fillStyle = o.fill ?? "#fff"; g.fillText(str, x, y); g.restore();
}
/** 字變成一點一點的位置。 */
const dotBox = new Map();
function dots(str, size, font, step) {
  const k = str + size + font + step; if (dotBox.has(k)) return dotBox.get(k);
  const c = document.createElement("canvas"); c.width = size * str.length * 0.75 + 40; c.height = size * 1.3; const g = c.getContext("2d");
  g.font = `900 ${size}px ${font}`; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText(str, c.width / 2, c.height / 2);
  const d = g.getImageData(0, 0, c.width, c.height).data, list = [];
  for (let y = 0; y < c.height; y += step) for (let x = 0; x < c.width; x += step) if (d[(y * c.width + x) * 4 + 3] > 120) list.push([x - c.width / 2, y - c.height / 2]);
  dotBox.set(k, list); return list;
}
/** 彩紙、花瓣、紅包：從上面飄下來，一直循環。 */
function fall(g, w, h, t, n, seed, draw, speed = 46) {
  const r = rng(seed);
  for (let i = 0; i < n; i++) { const [a, b, c, d] = [r(), r(), r(), r()]; const v = speed * (0.6 + c * 0.8), y = ((b * (h + 60) + t * v) % (h + 60)) - 30, x = a * w + Math.sin(t * (0.6 + d) + i) * 16; at(g, x, y, Math.sin(t * 0.9 + i * 2) * 1.1 + i, 0.6 + d * 0.7, () => draw(g, i, t)); }
}
/** 噴出來：u＝噴了幾秒。 */
function spray(g, x, y, u, n, seed, o, draw) {
  if (u < 0 || u > (o.life ?? 2)) return; const r = rng(seed), life = o.life ?? 2;
  for (let i = 0; i < n; i++) { const a = (o.a0 ?? 0) + (r() - 0.5) * (o.fan ?? TAU), v = (o.v ?? 260) * (0.35 + r() * 0.8), k = 1 - Math.exp(-u * 2.6), gx = x + Math.cos(a) * v * k * 0.62, gy = y + Math.sin(a) * v * k * 0.62 + (o.g ?? 90) * u * u * 0.5 * (0.6 + r() * 0.7), s = (0.6 + r() * 0.8) * (1 - span(u, life * 0.72, life)); if (s > 0.02) at(g, gx, gy, u * (r() - 0.5) * 12 + i, s, () => draw(g, i, u)); }
}
const bit = (g, c, w = 7, h = 11, flip = 1) => { g.scale(1, flip); g.fillStyle = c; g.fillRect(-w / 2, -h / 2, w, h); };
