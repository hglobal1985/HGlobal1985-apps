/**
 * 「美國總部亞達城」風格的向量素材（杜杜龍 2026-12-02）：照安麗亞達城總部的照片與空拍影片畫的蠟筆風插畫。
 * 規則同 crayon.ts：用 SVG 文字，不用濾鏡（手機的 SVG 不支援），不用 pattern（改用線條畫磚縫），粗深色外框。
 * 整張廣場的座標系是 390 × 590（手機寬度為準，畫面再等比例縮放）。
 */
const INK = "#4a3a5a";
const STONE = "#f4e9d4";
const STONE_D = "#d9c7a6";
const WATER = "#8fd6ff";
const STEEL = "#c3ced9";
const STEEL_L = "#f4f8fc";
const RUB = "#e4d2ae";

const P = (d: string, fill: string, sw = 3) => `<path d="${d}" fill="${fill}" stroke="${INK}" stroke-width="${sw}" stroke-linejoin="round" stroke-linecap="round"/>`;
const C = (x: number, y: number, r: number, fill: string, sw = 3) => `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${r}" fill="${fill}" stroke="${INK}" stroke-width="${sw}"/>`;
const E = (x: number, y: number, rx: number, ry: number, fill: string, sw = 3) => `<ellipse cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" rx="${rx}" ry="${ry}" fill="${fill}" stroke="${INK}" stroke-width="${sw}"/>`;
const R = (x: number, y: number, w: number, h: number, fill: string, rx = 3, sw = 3) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${rx}" fill="${fill}" stroke="${INK}" stroke-width="${sw}"/>`;
/** 亂石砌的牆面：米色底＋幾條石縫。 */
const rubble = (x: number, y: number, w: number, h: number, sw = 3) => {
  let g = R(x, y, w, h, RUB, 2, sw);
  const rows = Math.max(1, Math.round(h / 9));
  for (let r = 1; r < rows; r += 1) {
    const yy = y + (h * r) / rows;
    g += `<path d="M${x} ${yy.toFixed(1)}H${x + w}" stroke="#b9a07a" stroke-width="1.2"/>`;
    for (let c = r % 2 ? 4 : 11; c < w; c += 15) g += `<path d="M${x + c} ${yy.toFixed(1)}v${(h / rows).toFixed(1)}" stroke="#b9a07a" stroke-width="1.2"/>`;
  }
  return g;
};

export const petalColors = ["#e8208c", "#ff6fb5", "#a45be0", "#ffffff", "#ffd23f"];
export const fillOf = (ratio: number): number => (ratio >= 1 ? 1 : ratio >= 0.6 ? 0.7 : ratio > 0 ? 0.35 : 0.06);

/** 不鏽鋼格柵地球：經緯格柵＋北美、南美大陸板＋中軸鐵桿（照亞達城地球雕塑）。 */
export function globeXml(cx: number, cy: number, r: number, tilt = 13): string {
  const t = (tilt * Math.PI) / 180;
  const pr = (phi: number, lam: number): [number, number, number] => {
    const p = (phi * Math.PI) / 180;
    const l = (lam * Math.PI) / 180;
    return [cx + r * Math.cos(p) * Math.sin(l), cy - r * Math.sin(p) * Math.cos(t) + r * Math.cos(p) * Math.cos(l) * Math.sin(t), r * (Math.cos(p) * Math.cos(l) * Math.cos(t) + Math.sin(p) * Math.sin(t))];
  };
  const line = (pts: [number, number, number][], front: boolean) => {
    const segs: [[number, number, number][], boolean][] = [];
    let cur: [number, number, number][] = [];
    let curF = true;
    let started = false;
    pts.forEach((p) => {
      const f = p[2] >= 0;
      if (!started || f === curF) {
        cur.push(p);
        curF = f;
        started = true;
      } else {
        cur.push(p);
        segs.push([cur, curF]);
        cur = [p];
        curF = f;
      }
    });
    if (cur.length) segs.push([cur, curF]);
    return segs.filter(([, f]) => f === front).map(([s]) => "M" + s.map((p) => `${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join(" L")).join(" ");
  };
  const grid: [number, number, number][][] = [];
  for (let phi = -75; phi <= 75; phi += 15) {
    const pts: [number, number, number][] = [];
    for (let l = -180; l <= 180; l += 8) pts.push(pr(phi, l));
    grid.push(pts);
  }
  for (let lam = -180; lam < 180; lam += 15) {
    const pts: [number, number, number][] = [];
    for (let p = -90; p <= 90; p += 8) pts.push(pr(p, lam));
    grid.push(pts);
  }
  let g = "";
  grid.forEach((pts) => {
    const d = line(pts, false);
    if (d) g += `<path d="${d}" fill="none" stroke="${INK}" stroke-width="3.4" stroke-linecap="round" opacity=".26"/><path d="${d}" fill="none" stroke="#9fb0c2" stroke-width="1.8" stroke-linecap="round" opacity=".5"/>`;
  });
  g += `<path d="M${cx} ${cy - r * 1.08}V${cy + r * 1.08}" stroke="${INK}" stroke-width="7" stroke-linecap="round"/><path d="M${cx} ${cy - r * 1.08}V${cy + r * 1.08}" stroke="${STEEL}" stroke-width="3.4" stroke-linecap="round"/>`;
  grid.forEach((pts) => {
    const d = line(pts, true);
    if (d) g += `<path d="${d}" fill="none" stroke="${INK}" stroke-width="5" stroke-linecap="round"/>`;
  });
  grid.forEach((pts) => {
    const d = line(pts, true);
    if (d) g += `<path d="${d}" fill="none" stroke="${STEEL}" stroke-width="2.8" stroke-linecap="round"/><path d="${d}" fill="none" stroke="${STEEL_L}" stroke-width="1" stroke-linecap="round" opacity=".9" transform="translate(-.8 -.8)"/>`;
  });
  g += `<circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="${INK}" stroke-width="4"/><circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="${STEEL}" stroke-width="2"/>`;
  const plate = (pts: [number, number][]) => {
    const d = "M" + pts.map(([x, y]) => `${(cx + x * r).toFixed(1)} ${(cy + y * r).toFixed(1)}`).join(" L") + "z";
    return `<path d="${d}" fill="url(#plate)" stroke="${INK}" stroke-width="3.2" stroke-linejoin="round"/><path d="${d}" fill="none" stroke="${STEEL_L}" stroke-width="1.5" stroke-linejoin="round" opacity=".7" transform="translate(-1.5 -1.5)"/>`;
  };
  g += plate([[-0.02, -0.72], [0.18, -0.86], [0.5, -0.8], [0.7, -0.58], [0.82, -0.3], [0.8, 0], [0.7, 0.22], [0.58, 0.34], [0.5, 0.18], [0.4, 0.02], [0.28, -0.1], [0.12, -0.14], [0.02, -0.3], [-0.06, -0.5]]);
  g += plate([[-0.84, -0.04], [-0.62, -0.14], [-0.34, -0.06], [-0.14, 0.12], [-0.12, 0.3], [-0.24, 0.52], [-0.34, 0.76], [-0.44, 0.7], [-0.52, 0.5], [-0.66, 0.28], [-0.8, 0.12]]);
  g += plate([[-0.3, -0.66], [-0.14, -0.78], [-0.02, -0.72], [-0.06, -0.58], [-0.2, -0.54]]);
  return g;
}

/** 交誼廳：低矮橫向現代建築——深色出簷屋頂、上層玻璃帷幕、米色橫帶、下層石砌柱＋玻璃窗、中央凸出入口雨遮（照影片）。 */
function hallXml(x: number, y: number, w: number): string {
  let g = `<g transform="translate(${x} ${y})">`;
  g += R(-10, 0, w + 20, 15, "#3a2c36") + R(-2, 15, w + 4, 6, "#7a6470", 2, 2.6) + `<path d="M-10 4H${w + 10}" stroke="#6b5560" stroke-width="1.4"/>`;
  g += R(0, 21, w, 38, "#4f7b92", 3.2);
  for (let i = 1; i < w / 11; i += 1) g += `<path d="M${i * 11} 21V59" stroke="#2f4a5a" stroke-width="2"/>`;
  g += `<path d="M0 34H${w}M0 47H${w}" stroke="#2f4a5a" stroke-width="1.8"/>`;
  for (let i = 0; i < 4; i += 1) g += `<path d="M${14 + i * (w / 4)} 21L${46 + i * (w / 4)} 21L${30 + i * (w / 4)} 59L${i * (w / 4) - 2} 59z" fill="#fff" opacity=".18"/>`;
  g += `<path d="M0 59H${w}" stroke="${INK}" stroke-width="3"/>`;
  g += R(-6, 59, w + 12, 11, "#efe3c8") + R(-6, 70, w + 12, 4, "#c9b894", 2, 2.4);
  const piers = Math.round(w / 40);
  g += R(0, 74, w, 50, "#3d6b82", 3.2);
  for (let i = 0; i <= piers; i += 1) g += rubble(((w - 14) * i) / piers, 74, 14, 50);
  for (let i = 0; i < piers; i += 1) {
    const px = ((w - 14) * i) / piers + 14;
    const pw = (w - 14) / piers - 14;
    if (Math.abs(px + pw / 2 - w / 2) < 36) continue;
    g += `<path d="M${px + pw / 2} 74V124M${px} 96H${px + pw}" stroke="#2f4a5a" stroke-width="1.8"/><path d="M${px + 3} 78l${pw * 0.4} 0l-${pw * 0.3} 36l-${pw * 0.2} 0z" fill="#fff" opacity=".16"/>`;
  }
  g += R(w / 2 - 50, 66, 100, 9, "#4a3a44") + rubble(w / 2 - 46, 75, 6, 49, 2.6) + rubble(w / 2 + 40, 75, 6, 49, 2.6);
  g += R(w / 2 - 36, 80, 72, 44, "#2b4a5c", 3) + `<path d="M${w / 2} 80V124M${w / 2 - 36} 94H${w / 2 + 36}" stroke="#9fd0e6" stroke-width="2"/><path d="M${w / 2 - 33} 83l22 0l-14 38l-8 0z" fill="#fff" opacity=".2"/>`;
  g += C(w / 2 - 20, 74, 3, "#fff3c0", 1.6) + C(w / 2 + 20, 74, 3, "#fff3c0", 1.6);
  g += R(w / 2 - 54, 124, 108, 6, "#efe3c8", 2, 2.6) + R(w / 2 - 62, 130, 124, 6, "#e4d4b0", 2, 2.6) + R(-10, 124, w + 20, 6, "#d9cfb6", 2, 2.6);
  return g + "</g>";
}

const bush = (x: number, y: number, s = 1, c = "#3fae4a") => `<g transform="translate(${x} ${y}) scale(${s})">${E(0, 0, 24, 17, c)}${E(-13, 5, 13, 10, "#6fd070", 2.4)}${E(12, 4, 11, 9, "#58bf5c", 2.4)}${C(-6, -5, 3, "#ff6fb5", 1.8)}${C(9, -3, 3, "#ffd23f", 1.8)}</g>`;
const tree = (x: number, y: number, s = 1, c = "#3fae4a") => `<g transform="translate(${x} ${y}) scale(${s})">${R(-5, 14, 10, 34, "#8a5a34", 2, 2.8)}${E(0, -2, 30, 26, c)}${E(-16, 8, 16, 14, "#7fd27a", 2.4)}${E(14, 4, 14, 12, "#2f8f4a", 2.4)}</g>`;
const lamp = (x: number, y: number, s = 1) => `<g transform="translate(${x} ${y}) scale(${s})">${rubble(-12, 6, 24, 30)}${R(-15, 2, 30, 8, STONE, 2)}${C(0, -8, 10, "#fffdf0")}</g>`;
const bench = (x: number, y: number) => `${R(x, y, 46, 10, "#d8d0c0", 2, 2.6)}${R(x + 4, y + 10, 6, 8, STONE_D, 1, 2)}${R(x + 36, y + 10, 6, 8, STONE_D, 1, 2)}`;

export const VIEW_W = 390;
export const VIEW_H = 590;
export const HALL = { x: 52, y: 22, w: 276 };
export const GLOBE = { cx: 195, cy: 250, r: 62 };
export const PLANTER = { cx: 195, cy: 392, rx: 136, ry: 98 };
const PLAZA = { cx: 195, cy: 412, rx: 250, ry: 212 };

export type Wedge = { d: string; hit: string; cx: number; cy: number; mid: number };

/** 某個角度、半徑比例在花壇橢圓上的位置。 */
export const planterPoint = (r: number, deg: number): [number, number] => [PLANTER.cx + Math.cos((deg * Math.PI) / 180) * PLANTER.rx * r, PLANTER.cy + Math.sin((deg * Math.PI) / 180) * PLANTER.ry * r];

/** 把花壇切成 n 塊扇形：從正上方（地球擋住的位置）開始當分界線，所以不管幾堂都不會有一堂被地球擋住。 */
export function wedgesOf(n: number): Wedge[] {
  const step = 360 / Math.max(1, n);
  const arc = (r: number, from: number, to: number) => {
    const pts: string[] = [];
    const k = Math.max(3, Math.ceil(Math.abs(to - from) / 6));
    for (let i = 0; i <= k; i += 1) pts.push(planterPoint(r, from + ((to - from) * i) / k).map((v) => v.toFixed(1)).join(" "));
    return pts;
  };
  return Array.from({ length: n }, (_, i) => {
    const gap = n > 8 ? 1.2 : 2;
    const a0 = -90 + i * step + gap;
    const a1 = -90 + (i + 1) * step - gap;
    const d = "M" + arc(0.95, a0, a1).join(" L") + " L" + arc(0.18, a1, a0).join(" L") + "z";
    const hit = "M" + arc(1.04, -90 + i * step, -90 + (i + 1) * step).join(" L") + " L" + arc(0.1, -90 + (i + 1) * step, -90 + i * step).join(" L") + "z";
    const mid = -90 + (i + 0.5) * step;
    const [cx, cy] = planterPoint(n > 8 ? 0.74 : 0.68, mid);
    return { d, hit, cx, cy, mid };
  });
}

/** 整張廣場（交誼廳、樹、磚地、石牆花壇、地球），fills＝每堂的完成度 0～1（決定花開幾朵、空地還是花）。 */
export function plazaXml(fills: number[]): string {
  const n = fills.length;
  const defs = `<defs><linearGradient id="plate" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#e8eef5"/><stop offset=".45" stop-color="#9fb0c2"/><stop offset="1" stop-color="#6d7f93"/></linearGradient></defs>`;
  let g = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${VIEW_W} ${VIEW_H}">${defs}`;
  // 遠景樹林與交誼廳
  g += `<rect x="0" y="-2" width="390" height="178" fill="#a9d8ff"/>`;
  g += `<rect x="0" y="108" width="390" height="48" fill="#58bf5c" stroke="${INK}" stroke-width="3"/>`;
  g += tree(10, 112, 0.9) + tree(36, 124, 0.75, "#58bf5c") + tree(356, 100, 1, "#9b2f3f") + tree(334, 122, 0.8) + hallXml(HALL.x, HALL.y, HALL.w);
  g += bush(70, 164, 0.8) + bush(122, 168, 0.7, "#2f8f4a") + bush(268, 168, 0.7, "#2f8f4a") + bush(320, 164, 0.8);
  // 地面與圓形磚廣場（放射狀紅磚，磚縫用虛線畫）
  g += `<rect x="0" y="158" width="390" height="${VIEW_H - 158}" fill="#d9cdb6" stroke="${INK}" stroke-width="3"/>`;
  g += E(PLAZA.cx, PLAZA.cy, PLAZA.rx, PLAZA.ry, "#c25a40", 3.4);
  for (let k = 1; k < 16; k += 2) {
    const a0 = (k / 16) * Math.PI * 2;
    const a1 = ((k + 1) / 16) * Math.PI * 2;
    const pt = (r: number, a: number) => `${(PLAZA.cx + Math.cos(a) * PLAZA.rx * r).toFixed(1)} ${(PLAZA.cy + Math.sin(a) * PLAZA.ry * r).toFixed(1)}`;
    g += `<path d="M${pt(0.5, a0)}L${pt(0.97, a0)}A${PLAZA.rx * 0.97} ${PLAZA.ry * 0.97} 0 0 1 ${pt(0.97, a1)}L${pt(0.5, a1)}z" fill="#dc8f52" stroke="${INK}" stroke-width="1.4"/>`;
  }
  [0.62, 0.72, 0.82, 0.9].forEach((r) => (g += `<ellipse cx="${PLAZA.cx}" cy="${PLAZA.cy}" rx="${PLAZA.rx * r}" ry="${PLAZA.ry * r}" fill="none" stroke="#8f3b2c" stroke-width="1.1" stroke-dasharray="7 6" opacity=".7"/>`));
  [0.5, 0.97].forEach((r) => (g += `<ellipse cx="${PLAZA.cx}" cy="${PLAZA.cy}" rx="${PLAZA.rx * r}" ry="${PLAZA.ry * r}" fill="none" stroke="#f0dcb5" stroke-width="7"/><ellipse cx="${PLAZA.cx}" cy="${PLAZA.cy}" rx="${PLAZA.rx * r}" ry="${PLAZA.ry * r}" fill="none" stroke="${INK}" stroke-width="1.6"/>`));
  g += P("M140 158L250 158L272 214L118 214z", "#dc8f52") + `<path d="M150 170H240M146 186H244M142 202H248" stroke="#a8602d" stroke-width="1.2" stroke-dasharray="7 6"/>`;
  g += lamp(30, 214, 0.7) + lamp(360, 214, 0.7) + lamp(40, 520, 0.8) + lamp(350, 520, 0.8) + bench(300, 270) + bench(44, 276);
  // 石牆圓花壇
  const { cx, cy, rx, ry } = PLANTER;
  g += E(cx, cy + 26, rx + 10, ry + 8, RUB, 3.2) + E(cx, cy + 10, rx + 10, ry + 8, RUB, 3.2) + E(cx, cy, rx + 10, ry + 8, "#f4e9d4", 3.2) + E(cx, cy, rx, ry, "#3a7d3a", 3);
  for (let i = 0; i < 12; i += 1) {
    const [x, y] = planterPoint(1.08, (i / 12) * 360);
    if (y > cy) g += `<path d="M${x.toFixed(1)} ${(y + 4).toFixed(1)}v18" stroke="#b9a07a" stroke-width="1.2"/>`;
  }
  const ws = wedgesOf(n);
  ws.forEach((w, i) => {
    const f = fills[i] ?? 0;
    g += `<path d="${w.d}" fill="${f < 0.15 ? "#a8692f" : "#58bf5c"}" stroke="${INK}" stroke-width="2.6" stroke-linejoin="round"/>`;
    const count = Math.max(3, Math.round((3 + f * 16) * Math.min(1, 6 / n + 0.15)));
    const step = 360 / n;
    for (let k = 0; k < count; k += 1) {
      const dd = w.mid + (((k * 0.618 + 0.1) % 1) - 0.5) * step * 0.8;
      const r = 0.26 + ((k * 0.7549 + 0.3) % 1) * 0.62;
      const [x, y] = planterPoint(r, dd);
      g += C(x, y, 4.2 + (k % 3) * 0.8, f < 0.15 ? "#e0a43a" : petalColors[k % 5], 1.7);
    }
  });
  g += E(cx, cy, rx * 0.18, ry * 0.18, STONE_D) + E(cx, cy - 2, rx * 0.14, ry * 0.14, WATER, 2);
  // 地球與灌木
  g += globeXml(GLOBE.cx, GLOBE.cy, GLOBE.r, 14) + R(GLOBE.cx - 12, GLOBE.cy + GLOBE.r + 2, 24, 18, STONE_D, 2, 2.6);
  g += bush(136, 296, 0.8) + bush(254, 296, 0.8) + bush(166, 302, 0.6, "#2f8f4a") + bush(224, 302, 0.6, "#2f8f4a");
  return g + "</svg>";
}

/** 小雞（走在花壇上的角色）。 */
export const chickXml = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48"><path d="M20 38V43M28 38V43" stroke="#4a3a5a" stroke-width="4.6" stroke-linecap="round"/><path d="M20 38V43M28 38V43" stroke="#f0453a" stroke-width="2.2" stroke-linecap="round"/><circle cx="24" cy="28" r="12.5" fill="#ffd23f" stroke="${INK}" stroke-width="2.4"/><circle cx="24" cy="15.5" r="8.5" fill="#ffd23f" stroke="${INK}" stroke-width="2.4"/><path d="M30 15L37 17.5L30 20z" fill="#ff9a3d" stroke="${INK}" stroke-width="2" stroke-linejoin="round"/><circle cx="27.5" cy="13.8" r="1.7" fill="${INK}"/><ellipse cx="17.5" cy="29" rx="5.5" ry="3.8" fill="#e69a00" stroke="${INK}" stroke-width="2" transform="rotate(-20 17.5 29)"/><path d="M22 7.5q1-4 3-1q1-3 3 0" fill="#f0453a" stroke="${INK}" stroke-width="1.8" stroke-linejoin="round"/></svg>`;
export const cloudXml = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 60 28"><path d="M8 24q-7-1-6-8q1-6 8-5q2-8 11-7q8 0 10 6q9-2 12 5q2 8-6 9z" fill="#fff" stroke="${INK}" stroke-width="2.2" stroke-linejoin="round"/></svg>`;
export const butterflyXml = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 30 24"><path d="M15 12C8 -2 -2 2 3 11C-1 17 8 24 15 13z" fill="#ff6fb5" stroke="${INK}" stroke-width="1.8" stroke-linejoin="round"/><path d="M15 12C22 -2 32 2 27 11C31 17 22 24 15 13z" fill="#b07cff" stroke="${INK}" stroke-width="1.8" stroke-linejoin="round"/><path d="M15 6V19" stroke="${INK}" stroke-width="2.4" stroke-linecap="round"/></svg>`;
export const sparkXml = (c = "#ffffff") => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path d="M12 1l2.4 8.6L23 12l-8.6 2.4L12 23l-2.4-8.6L1 12l8.6-2.4z" fill="${c}" stroke="${INK}" stroke-width="1.6" stroke-linejoin="round"/></svg>`;
