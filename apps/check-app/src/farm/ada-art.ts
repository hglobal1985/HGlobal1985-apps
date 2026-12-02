/**
 * 「美國總部亞達城」風格的向量素材（杜杜龍 2026-12-02）：照安麗亞達城總部的照片與空拍影片畫的蠟筆風插畫。
 * 規則同 crayon.ts：用 SVG 文字，不用濾鏡（手機的 SVG 不支援），不用 pattern（改用線條畫磚縫），粗深色外框。
 * 整張廣場的座標系是 390 × 640（手機寬度為準，畫面再等比例縮放）。
 */
const INK = "#4a3a5a";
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


/** 世界陸地（經度,緯度；粗略但位置正確）。美洲在最前面，全部陸地統一銀色（杜杜龍 2026-12-02）。 */
const LAND: { poly: [number, number][] }[] = [
  { poly: [[-166, 65], [-156, 71], [-141, 70], [-125, 70], [-110, 72], [-95, 72], [-85, 69], [-82, 64], [-92, 60], [-94, 57], [-85, 55], [-79, 52], [-78, 58], [-72, 61], [-64, 60], [-61, 55], [-56, 52], [-66, 47], [-70, 43], [-76, 38], [-76, 34], [-81, 31], [-80, 26], [-82, 26], [-84, 30], [-89, 30], [-94, 29], [-97, 26], [-97, 20], [-92, 18], [-88, 21], [-87, 16], [-83, 15], [-83, 10], [-78, 8], [-80, 7], [-86, 11], [-92, 14], [-97, 16], [-105, 20], [-110, 24], [-112, 29], [-115, 32], [-118, 34], [-122, 37], [-124, 43], [-124, 48], [-128, 51], [-135, 57], [-145, 60], [-153, 58], [-165, 55], [-160, 60]] },
  { poly: [[-73, 78], [-60, 82], [-30, 83], [-20, 78], [-22, 70], [-40, 65], [-44, 60], [-52, 64], [-56, 70], [-68, 76]] },
  { poly: [[-77, 8], [-72, 12], [-62, 11], [-52, 5], [-50, 0], [-42, -3], [-35, -7], [-38, -14], [-40, -22], [-48, -26], [-53, -34], [-58, -38], [-62, -40], [-65, -45], [-68, -52], [-72, -54], [-74, -47], [-72, -38], [-71, -30], [-70, -18], [-76, -14], [-81, -6], [-80, -1], [-77, 4]] },
  { poly: [[-17, 21], [-10, 29], [-6, 35], [10, 37], [11, 33], [20, 32], [32, 31], [34, 28], [38, 20], [43, 12], [51, 12], [46, 5], [41, -3], [40, -12], [35, -20], [33, -26], [27, -34], [20, -35], [17, -30], [12, -17], [14, -7], [9, -1], [9, 4], [4, 6], [-8, 4], [-13, 8], [-17, 14]] },
  { poly: [[-10, 36], [-9, 43], [-1, 44], [-4, 48], [2, 51], [8, 54], [10, 57], [5, 62], [12, 66], [20, 70], [30, 71], [45, 68], [60, 69], [72, 73], [100, 77], [113, 74], [140, 72], [160, 70], [180, 68], [180, 65], [165, 60], [158, 52], [143, 59], [135, 54], [141, 48], [130, 42], [129, 35], [122, 40], [122, 30], [120, 23], [110, 20], [108, 13], [105, 9], [100, 13], [100, 3], [104, 1], [98, 8], [97, 17], [92, 22], [88, 22], [80, 15], [77, 8], [73, 17], [68, 23], [60, 25], [57, 26], [50, 30], [48, 28], [56, 25], [59, 22], [52, 16], [43, 13], [35, 28], [35, 32], [30, 36], [27, 37], [26, 40], [23, 40], [20, 40], [19, 42], [14, 45], [12, 44], [16, 40], [10, 44], [3, 43], [-5, 36]] },
  { poly: [[114, -22], [114, -34], [124, -34], [131, -31], [138, -35], [145, -39], [150, -37], [153, -28], [146, -19], [142, -11], [136, -12], [130, -12], [122, -17]] },
  { poly: [[-5, 50], [1, 51], [0, 57], [-5, 58]] },
];

/**
 * 不鏽鋼格柵地球（照亞達城總部的地球雕塑）：經緯格柵＋實心陸地板，南美洲是古銅色。
 * lon＝正對鏡頭的經度，一直改它就是 360 度轉動；陸地會被球的邊緣正確裁切。回傳完整的 SVG 文字（含漸層定義）。
 */
export function globeSvg(cx: number, cy: number, r: number, lon: number, tilt = 14): string {
  const t = (tilt * Math.PI) / 180;
  const vec = (lat: number, lo: number): [number, number, number] => {
    const p = (lat * Math.PI) / 180;
    const l = ((lo - lon) * Math.PI) / 180;
    const vx = Math.cos(p) * Math.sin(l);
    const vy = Math.sin(p);
    const vz = Math.cos(p) * Math.cos(l);
    return [cx + r * vx, cy - r * (vy * Math.cos(t) - vz * Math.sin(t)), r * (vz * Math.cos(t) + vy * Math.sin(t))];
  };
  const split = (pts: [number, number, number][], front: boolean) => {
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
    for (let l = -180; l <= 180; l += 10) pts.push(vec(phi, lon + l));
    grid.push(pts);
  }
  for (let lam = 0; lam < 360; lam += 15) {
    const pts: [number, number, number][] = [];
    for (let p = -90; p <= 90; p += 10) pts.push(vec(p, lam));
    grid.push(pts);
  }
  const k = r / 42;
  let g = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${cx - r - 6} ${cy - r - 6} ${2 * r + 12} ${2 * r + 12}"><defs><linearGradient id="plate" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#eef2f8"/><stop offset=".45" stop-color="#a9b8c9"/><stop offset="1" stop-color="#6d7f93"/></linearGradient></defs>`;
  grid.forEach((pts) => {
    const d = split(pts, false);
    if (d) g += `<path d="${d}" fill="none" stroke="${INK}" stroke-width="${2.6 * k}" stroke-linecap="round" opacity=".22"/><path d="${d}" fill="none" stroke="#9fb0c2" stroke-width="${1.4 * k}" stroke-linecap="round" opacity=".5"/>`;
  });
  grid.forEach((pts) => {
    const d = split(pts, true);
    if (d) g += `<path d="${d}" fill="none" stroke="${INK}" stroke-width="${4 * k}" stroke-linecap="round"/>`;
  });
  grid.forEach((pts) => {
    const d = split(pts, true);
    if (d) g += `<path d="${d}" fill="none" stroke="${STEEL}" stroke-width="${2.2 * k}" stroke-linecap="round"/><path d="${d}" fill="none" stroke="${STEEL_L}" stroke-width="${0.9 * k}" stroke-linecap="round" opacity=".9" transform="translate(-.6 -.6)"/>`;
  });
  g += `<circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="${INK}" stroke-width="${3.6 * k}"/><circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="${STEEL}" stroke-width="${1.8 * k}"/>`;
  // 陸地：邊緣穿過球的輪廓時，補上輪廓上的交點，並沿輪廓補一小段弧
  LAND.forEach(({ poly }) => {
    const pts = poly.map(([lo, la]) => vec(la, lo));
    const n = pts.length;
    const out: [number, number][] = [];
    const ang = (p: [number, number, number]) => Math.atan2(p[1] - cy, p[0] - cx);
    const onLimb = (a: [number, number, number], b: [number, number, number]) => {
      const tt = a[2] / (a[2] - b[2]);
      const x = a[0] + (b[0] - a[0]) * tt;
      const y = a[1] + (b[1] - a[1]) * tt;
      const m = Math.hypot(x - cx, y - cy) || 1;
      return [cx + ((x - cx) / m) * r, cy + ((y - cy) / m) * r, 0] as [number, number, number];
    };
    const arc = (a0: number, a1: number) => {
      let d = a1 - a0;
      while (d > Math.PI) d -= Math.PI * 2;
      while (d < -Math.PI) d += Math.PI * 2;
      const steps = Math.max(1, Math.ceil(Math.abs(d) / 0.35));
      for (let s = 1; s < steps; s += 1) out.push([cx + Math.cos(a0 + (d * s) / steps) * r, cy + Math.sin(a0 + (d * s) / steps) * r]);
    };
    let pending: number | null = null;
    let firstEntry: number | null = null;
    for (let i = 0; i < n; i += 1) {
      const a = pts[i];
      const b = pts[(i + 1) % n];
      if (a[2] >= 0) out.push([a[0], a[1]]);
      if (a[2] >= 0 !== b[2] >= 0) {
        const q = onLimb(a, b);
        if (a[2] >= 0) {
          out.push([q[0], q[1]]);
          pending = ang(q);
        } else {
          if (pending !== null) arc(pending, ang(q));
          else firstEntry = ang(q);
          pending = null;
          out.push([q[0], q[1]]);
        }
      }
    }
    if (pending !== null && firstEntry !== null) arc(pending, firstEntry);
    if (out.length < 3) return;
    const d = "M" + out.map(([x, y]) => `${x.toFixed(1)} ${y.toFixed(1)}`).join(" L") + "z";
    g += `<path d="${d}" fill="url(#plate)" stroke="${INK}" stroke-width="${2.8 * k}" stroke-linejoin="round"/><path d="${d}" fill="none" stroke="#fff" stroke-width="${1.2 * k}" stroke-linejoin="round" opacity=".5" transform="translate(-1 -1)"/>`;
  });
  return g + "</svg>";
}

/**
 * 交誼廳：八角形低矮建築（杜杜龍 2026-12-02 選定「B 低角度仰視」）——蹲低往上看，高大、有氣勢；
 * 外牆三層（磚基座、玻璃帷幕、米色橫帶）、深色金屬屋頂（放射接縫）、八角玻璃天窗鼓、頂上小圓天窗、正面入口。
 * 用簡單的 3D 投影（輕微透視）畫出來，左右比螢幕寬、被畫面裁掉。座標單位＝畫面像素（390 寬）。
 */
const HALL_VIEW = { pitch: 1, R: 300, baseY: 250, persp: 0.7, h1: 14, h2: 54, h3: 66, roof: 24, drum: 26, cap: 10, rr: 0.55, rc: 0.34 };
const HALL_ROOF_Y = 215;

type V3 = [number, number, number];
type HallFace = { pts: V3[]; fill: string; layer: number; nrm?: V3; sw: number; extra: string; deco?: boolean; depthOf?: V3[] };

function hallXml(cx = 195): string {
  const { pitch, R, baseY, persp, h1, h2, h3, roof, drum, cap, rr, rc } = HALL_VIEW;
  const p = (pitch * Math.PI) / 180;
  const cp = Math.cos(p);
  const sp = Math.sin(p);
  const proj = (X: number, Y: number, Z: number): V3 => {
    const depth = Z * cp + Y * sp;
    const f = 1400 / (1400 - depth * persp);
    return [cx + X * f, baseY - (Y * cp - Z * sp) * f, depth];
  };
  const f1 = (n: number) => n.toFixed(1);
  const line = (a: V3, b: V3, stroke: string, w: number) => `<path d="M${f1(a[0])} ${f1(a[1])}L${f1(b[0])} ${f1(b[1])}" stroke="${stroke}" stroke-width="${w}"/>`;
  const ang = (k: number) => ((k * 45 + 22.5) * Math.PI) / 180;
  const ring = (r: number, y: number): V3[] => Array.from({ length: 8 }, (_, k) => [r * Math.cos(ang(k)), y, r * Math.sin(ang(k))] as V3);
  const faces: HallFace[] = [];
  const add = (pts: V3[], fill: string, layer: number, nrm?: V3, sw = 2.6) => {
    faces.push({ pts: pts.map((q) => proj(...q)), fill, layer, nrm, sw, extra: "" });
    return faces[faces.length - 1].pts;
  };
  const deco = (extra: string, layer: number, depthOf: V3[]) => faces.push({ pts: [], fill: "none", layer, sw: 0, extra, deco: true, depthOf });
  const cam: V3 = [0, sp, cp];
  const facing = (n: V3) => n[0] * cam[0] + n[1] * cam[1] + n[2] * cam[2] > 0.0001;
  const y3 = h3;
  const y4 = h3 + roof;
  const y5 = y4 + drum;
  const y6 = y5 + cap;
  const R1 = R * rr;
  const R3 = R * rc;
  const rO = ring(R, 0);
  const rI = ring(R1, 0);
  const midOf = (k: number) => (ang(k) + ang(k + 1)) / 2;
  const frontest = Math.max(...Array.from({ length: 8 }, (_, k) => Math.sin(midOf(k))));
  for (let k = 0; k < 8; k += 1) {
    const m = midOf(k);
    const n: V3 = [Math.cos(m), 0, Math.sin(m)];
    if (!facing(n)) continue;
    const a = rO[k];
    const b = rO[(k + 1) % 8];
    const band = (y0: number, y1: number, fill: string) => add([[a[0], y0, a[2]], [b[0], y0, b[2]], [b[0], y1, b[2]], [a[0], y1, a[2]]], fill, 1, n);
    band(0, h1, "#8a5f44");
    const glass = band(h1, h2, "#3f6f88");
    band(h2, h3, "#efe3c8");
    const N = Math.max(5, Math.round(Math.hypot(b[0] - a[0], b[2] - a[2]) / 11));
    let ex = "";
    for (let i = 1; i < N; i += 1) {
      const t = i / N;
      const X = a[0] + (b[0] - a[0]) * t;
      const Z = a[2] + (b[2] - a[2]) * t;
      ex += line(proj(X, h1, Z), proj(X, h2, Z), "#25404f", 1.4);
    }
    ex += line(proj(a[0], (h1 + h2) / 2, a[2]), proj(b[0], (h1 + h2) / 2, b[2]), "#25404f", 1.2);
    deco(ex, 1.01, glass);
    if (Math.abs(Math.sin(m) - frontest) < 0.001) {
      const A: [number, number] = [a[0] + (b[0] - a[0]) * 0.36, a[2] + (b[2] - a[2]) * 0.36];
      const B: [number, number] = [a[0] + (b[0] - a[0]) * 0.64, a[2] + (b[2] - a[2]) * 0.64];
      const dq = ([[A[0], 0, A[1]], [B[0], 0, B[1]], [B[0], h2 - 3, B[1]], [A[0], h2 - 3, A[1]]] as V3[]).map((q) => proj(...q));
      const dm = proj((A[0] + B[0]) / 2, 0, (A[1] + B[1]) / 2);
      const dt = proj((A[0] + B[0]) / 2, h2 - 3, (A[1] + B[1]) / 2);
      deco(`<polygon points="${dq.map((q) => `${f1(q[0])},${f1(q[1])}`).join(" ")}" fill="#243f50" stroke="${INK}" stroke-width="2.4"/>${line(dm, dt, "#9fd0e6", 1.6)}`, 1.5, glass);
    }
  }
  // 屋頂斜面（深色金屬、放射接縫）與頂蓋
  const roofRing = (rA: number, yA: number, rB: number, yB: number, layer: number, fill: string, seams: number) => {
    const A = ring(rA, yA);
    const B = ring(rB, yB);
    for (let k = 0; k < 8; k += 1) {
      const m = midOf(k);
      const l = Math.hypot(rA - rB, yB - yA) || 1;
      const n: V3 = [(Math.cos(m) * (yB - yA)) / l, (rA - rB) / l, (Math.sin(m) * (yB - yA)) / l];
      if (!facing(n)) continue;
      const a0 = A[k];
      const b0 = A[(k + 1) % 8];
      const a1 = B[k];
      const b1 = B[(k + 1) % 8];
      const pts = add([a0, b0, b1, a1], fill, layer, n);
      let ex = "";
      for (let i = 1; i < seams; i += 1) {
        const t = i / seams;
        ex += line(proj(a0[0] + (b0[0] - a0[0]) * t, yA, a0[2] + (b0[2] - a0[2]) * t), proj(a1[0] + (b1[0] - a1[0]) * t, yB, a1[2] + (b1[2] - a1[2]) * t), "#2c2d36", 1);
      }
      deco(ex, layer + 0.01, pts);
    }
  };
  roofRing(R, y3, R1, y4, 2, "#4a4c57", 7);
  for (let k = 0; k < 8; k += 1) {
    const m = midOf(k);
    const n: V3 = [Math.cos(m), 0, Math.sin(m)];
    if (!facing(n)) continue;
    const a = rI[k];
    const b = rI[(k + 1) % 8];
    const pts = add([[a[0], y4, a[2]], [b[0], y4, b[2]], [b[0], y5, b[2]], [a[0], y5, a[2]]], "#6aa6c2", 3, n);
    let ex = "";
    for (let i = 1; i < 4; i += 1) {
      const X = a[0] + ((b[0] - a[0]) * i) / 4;
      const Z = a[2] + ((b[2] - a[2]) * i) / 4;
      ex += line(proj(X, y4, Z), proj(X, y5, Z), "#25404f", 1.2);
    }
    deco(ex, 3.01, pts);
  }
  roofRing(R1 * 1.02, y5, R3, y6, 4, "#5a5c69", 5);
  const top = faces.length;
  add(ring(R3, y6), "#6a6b79", 5, [0, 1, 0]);
  const tc = proj(0, y6, 0);
  const tr = R3 * 0.45;
  deco(`<ellipse cx="${f1(tc[0])}" cy="${f1(tc[1] - 1)}" rx="${f1(tr)}" ry="${f1(Math.max(1.6, tr * sp))}" fill="#d6dbe6" stroke="${INK}" stroke-width="2"/>`, 5.1, faces[top].pts);
  const depth = (f: HallFace) => {
    const pts = f.depthOf ?? f.pts;
    return pts.length ? pts.reduce((a, q) => a + q[2], 0) / pts.length : 0;
  };
  faces.sort((a, b) => a.layer - b.layer || depth(a) - depth(b));
  let g = `<ellipse cx="${cx}" cy="${baseY + 2}" rx="${R * 1.1}" ry="${Math.max(6, R * sp * 0.5)}" fill="#000" opacity=".12"/>`;
  for (const f of faces) {
    if (f.deco) {
      g += f.extra;
      continue;
    }
    const pts = f.pts.map((q) => `${f1(q[0])},${f1(q[1])}`).join(" ");
    g += `<polygon points="${pts}" fill="${f.fill}" stroke="${INK}" stroke-width="${f.sw}" stroke-linejoin="round"/>`;
    if (f.nrm) {
      const sh = Math.max(0, Math.min(0.32, 0.18 - (f.nrm[0] * -0.5 + f.nrm[1] * 0.6 + f.nrm[2] * 0.55) * 0.22));
      if (sh > 0.02) g += `<polygon points="${pts}" fill="#1a1a2e" opacity="${sh.toFixed(2)}"/>`;
    }
  }
  return g;
}

/** 圓形灌木（空拍影片裡沿著步道排成一列的白花灌木）：單一圓形，不畫多個小圈圈。 */
const shrub = (x: number, y: number, r: number) => `${E(x, y + 3, r, r * 0.86, "#b8d8b0", 2.6)}${E(x, y, r, r * 0.86, "#eaf3ea", 2.6)}${`<path d="M${x - r * 0.5} ${y - r * 0.1}q${r * 0.3} ${-r * 0.4} ${r * 0.6} ${-r * 0.1}M${x - r * 0.1} ${y + r * 0.3}q${r * 0.3} ${-r * 0.2} ${r * 0.5} ${0}" fill="none" stroke="#b8d0c0" stroke-width="1.6" stroke-linecap="round"/>`}`;
const bench = (x: number, y: number) => `${R(x, y, 34, 8, "#f0ece0", 2, 2.4)}${R(x + 3, y + 8, 5, 6, STONE_D, 1, 1.8)}${R(x + 26, y + 8, 5, 6, STONE_D, 1, 1.8)}`;

export const VIEW_W = 390;
export const VIEW_H = 640;
/** 交誼廳（八角形建築）的位置與點擊範圍。 */
export const HALL = { x: 0, y: HALL_ROOF_Y - 100, w: 390, h2: HALL_VIEW.baseY - (HALL_ROOF_Y - 100) };
export const GLOBE = { cx: 195, cy: 262, r: 42 };
/** 花壇（杜杜龍 2026-12-02：放大，幾乎填滿左右）。 */
export const PLANTER = { cx: 195, cy: 440, rx: 172, ry: 88 };
/** 旗桿：插在地球正上方中央，台灣國旗掛在桿頂（旗面是 App 畫面上會飄的元件，不在 SVG 裡）。 */
export const POLE = { x: 195, top: 150, base: GLOBE.cy - GLOBE.r };
/** 石牌（AMWAY 刻字）在花壇後緣、地球底下。 */
export const SIGN = { x: 140, y: 306, w: 110, h: 34 };


export type PlotState = "none" | "draft" | "submitted" | "leader_ok" | "graded" | "returned";
const SOIL = "#a8692f";
const GRASS = "#58bf5c";
const LEAF = "#2f8f4a";

/** 一朵花（依作業狀態）：草稿＝發芽含苞、已繳＝粉紅花、組長通過＝金花、老師批改＝盛開的大花。 */
function flowerSvg(x: number, y: number, r: number, st: PlotState): string {
  let g = `<path d="M${x.toFixed(1)} ${(y + r * 1.2).toFixed(1)}V${(y + r * 0.2).toFixed(1)}" stroke="${LEAF}" stroke-width="${Math.max(1.6, r * 0.22).toFixed(1)}" stroke-linecap="round"/>`;
  g += E(x - r * 0.62, y + r * 0.8, r * 0.55, r * 0.26, "#7fd27a", 1.5) + E(x + r * 0.62, y + r * 0.8, r * 0.55, r * 0.26, "#7fd27a", 1.5);
  if (st === "draft") return g + C(x, y, r * 0.42, "#ffe27a", 1.6);
  const petals = st === "graded" ? 8 : st === "leader_ok" ? 6 : 5;
  const col = st === "graded" ? ["#e8208c", "#ff9ed0"] : st === "leader_ok" ? ["#ffc83a", "#ffe27a"] : ["#ff6fb5", "#ff6fb5"];
  const R0 = st === "graded" ? r * 1.15 : r;
  for (let k = 0; k < petals; k += 1) {
    const a = (k / petals) * Math.PI * 2 - Math.PI / 2;
    g += C(x + Math.cos(a) * R0 * 0.62, y + Math.sin(a) * R0 * 0.62, R0 * 0.42, col[k % 2], 1.5);
  }
  return g + C(x, y, R0 * 0.3, st === "graded" ? "#ffffff" : "#ffd23f", 1.4) + (st === "graded" ? C(x, y, R0 * 0.13, "#ffd23f", 1) : "");
}

/** 一堂花圃裡每個作業一格田：未繳＝土色，已繳或草稿＝綠色＋對應的花；格子在扇形裡排成 2 欄 × 多列（由外往內）。 */
function cellsOf(states: PlotState[], mid: number, step: number, gap: number): string {
  const list = states.slice(0, 8);
  const k = list.length;
  if (!k) return "";
  const cols = k <= 1 ? 1 : 2;
  const rows = Math.ceil(k / cols);
  const aSpan = step - gap * 2 - 3;
  const r0 = 0.25;
  const r1 = 0.92;
  const arc = (r: number, from: number, to: number) => {
    const pts: string[] = [];
    const m = Math.max(2, Math.ceil(Math.abs(to - from) / 8));
    for (let i = 0; i <= m; i += 1) pts.push(planterPoint(r, from + ((to - from) * i) / m).map((v) => v.toFixed(1)).join(" "));
    return pts;
  };
  let g = "";
  list.forEach((st, i) => {
    const col = i % cols;
    const row = Math.floor(i / cols);
    const left = cols === 1 ? 1 : cols;
    const a0 = mid - aSpan / 2 + (aSpan * col) / left + 0.8;
    const a1 = mid - aSpan / 2 + (aSpan * (col + 1)) / left - 0.8;
    const rb = r1 - ((r1 - r0) * row) / rows; // 外緣
    const ra = r1 - ((r1 - r0) * (row + 1)) / rows; // 內緣
    const planted = st === "draft" || st === "submitted" || st === "leader_ok" || st === "graded";
    const d = "M" + arc(rb - 0.02, a0, a1).join(" L") + " L" + arc(ra + 0.02, a1, a0).join(" L") + "z";
    if (planted) g += `<path d="${d}" fill="${GRASS}" stroke="#2f7a3a" stroke-width="1.4" stroke-linejoin="round"/>`; // 未繳的格子不畫，直接露出土色
    const [cx, cy] = planterPoint((ra + rb) / 2, (a0 + a1) / 2);
    const [x0, y0] = planterPoint(rb, a0);
    const [x1, y1] = planterPoint(rb, a1);
    const wid = Math.hypot(x1 - x0, y1 - y0);
    const hei = ((rb - ra) * PLANTER.ry) * 0.9;
    const rad = Math.max(4.5, Math.min(wid * 0.3, hei * 0.42, 16));
    if (planted) g += flowerSvg(cx, cy - rad * 0.3, rad, st);
    else if (st === "returned") g += `<path d="M${(cx - 4).toFixed(1)} ${(cy + 3).toFixed(1)}q3 -7 8 -2" stroke="#6b4a24" stroke-width="2" fill="none" stroke-linecap="round"/>`;
    else g += `<path d="M${(cx - 5).toFixed(1)} ${(cy + 2).toFixed(1)}h3M${(cx + 2).toFixed(1)} ${(cy - 2).toFixed(1)}h3" stroke="#7a4a1f" stroke-width="1.6" stroke-linecap="round" opacity=".6"/>`;
  });
  return g;
}

export type Wedge = { d: string; hit: string; cx: number; cy: number; mid: number };

/** 某個角度、半徑比例在花壇橢圓上的位置。 */
export const planterPoint = (r: number, deg: number): [number, number] => [PLANTER.cx + Math.cos((deg * Math.PI) / 180) * PLANTER.rx * r, PLANTER.cy + Math.sin((deg * Math.PI) / 180) * PLANTER.ry * r];

/** 把花壇切成 n 塊扇形：從正上方（地球、石牌擋住的位置）開始當分界線，所以不管幾堂都不會有一堂被擋住。 */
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
    const [cx, cy] = planterPoint(n > 8 ? 0.76 : 0.68, mid);
    return { d, hit, cx, cy, mid };
  });
}

/** 整張廣場（不含地球和旗：地球會轉、旗會飄，各自是獨立元件）。plots＝每堂每個作業項目的狀態：一個作業一格田，未繳是土色，已繳／草稿是綠色並長出對應的花。 */
export function plazaXml(plots: PlotState[][]): string {
  const n = plots.length;
  let g = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${VIEW_W} ${VIEW_H}"><defs><linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#9ad7ff"/><stop offset="1" stop-color="#d6efff"/></linearGradient></defs>`;
  // 整片素雅的藍天（杜杜龍 2026-12-02：不畫遠景的牆、草、樹），草地從建築底下開始
  g += `<rect width="${VIEW_W}" height="${VIEW_H}" fill="url(#sky)"/><rect y="${HALL_ROOF_Y}" width="${VIEW_W}" height="${VIEW_H}" fill="#86d374"/>`;
  for (let i = 0; i < 40; i += 1) if (70 + ((i * 47) % 560) > 300) g += `<path d="M${(i * 83) % 390} ${70 + ((i * 47) % 560)} l3 -8 l3 8" stroke="#4fb04f" stroke-width="2" fill="none" stroke-linecap="round"/>`;
  // 磚地：直向主步道、橫向步道、建築物前左右兩側的道路（照空拍圖的比例：上窄下寬），淺色鑲邊＋磚縫
  const road = (d: string, fill: string) => P(d, fill, 3);
  g += road("M-12 214L52 214L74 430L-30 430z", "#bda98c");
  g += road("M338 214L402 214L420 430L316 430z", "#bda98c");
  g += `<path d="M52 214L74 430M338 214L316 430" stroke="#f0dcb5" stroke-width="5"/>`;
  for (let y = 226; y < 430; y += 14) g += `<path d="M-12 ${y}H${52 + (y - 214) * 0.1}" stroke="#8f7d62" stroke-width="1" stroke-dasharray="7 5" opacity=".7"/><path d="M${338 - (y - 214) * 0.1} ${y}H402" stroke="#8f7d62" stroke-width="1" stroke-dasharray="7 5" opacity=".7"/>`;
  g += road("M152 216L238 216L313 640L77 640z", "#c8664a");
  g += road("M-4 384L394 384L394 428L-4 428z", "#c8664a");
  g += `<path d="M152 216L77 640M238 216L313 640" stroke="#f0dcb5" stroke-width="6"/><path d="M-4 390H394M-4 422H394" stroke="#f0dcb5" stroke-width="6"/>`;
  for (let y = 230; y < 636; y += 16) g += `<path d="M${152 - (y - 216) * 0.178 + 8} ${y}H${238 + (y - 216) * 0.178 - 8}" stroke="#9a4a34" stroke-width="1.1" stroke-dasharray="8 6" opacity=".75"/>`;
  for (let x = 6; x < 390; x += 16) g += `<path d="M${x} 396V418" stroke="#9a4a34" stroke-width="1.1" stroke-dasharray="6 5" opacity=".75"/>`;
  // 八角形交誼廳（比螢幕還寬，左右被畫面裁掉）
  g += hallXml();
  // 長椅（交誼廳下方的圓形灌木已移除：杜杜龍 2026-12-02）
  g += bench(2, 528) + bench(354, 528);
  [[60, 560], [92, 566], [60, 604], [92, 610]].forEach(([x, y]) => (g += shrub(x, y, 16) + shrub(390 - x, y, 16)));
  // 石牆圓花壇
  const { cx, cy, rx, ry } = PLANTER;
  g += E(cx, cy + 24, rx + 10, ry + 8, RUB, 3.2) + E(cx, cy + 9, rx + 10, ry + 8, RUB, 3.2) + E(cx, cy, rx + 10, ry + 8, "#f4e9d4", 3.2) + E(cx, cy, rx, ry, "#3a7d3a", 3);
  for (let i = 0; i < 12; i += 1) {
    const [x, y] = planterPoint(1.08, (i / 12) * 360);
    if (y > cy) g += `<path d="M${x.toFixed(1)} ${(y + 4).toFixed(1)}v16" stroke="#b9a07a" stroke-width="1.2"/>`;
  }
  const step = 360 / Math.max(1, n);
  wedgesOf(n).forEach((w, i) => {
    g += `<path d="${w.d}" fill="${SOIL}" stroke="${INK}" stroke-width="2.6" stroke-linejoin="round"/>`;
    g += cellsOf(plots[i] ?? [], w.mid, step, n > 8 ? 1.2 : 2);
  });
  g += E(cx, cy, rx * 0.18, ry * 0.18, STONE_D) + E(cx, cy - 2, rx * 0.14, ry * 0.14, WATER, 2);
  // 石牌（AMWAY 刻字）與旗桿
  g += rubble(SIGN.x, SIGN.y, SIGN.w, SIGN.h, 3.2) + R(SIGN.x + 8, SIGN.y + 8, SIGN.w - 16, SIGN.h - 16, "#d8cdb0", 2, 2.6) + R(SIGN.x - 8, SIGN.y + SIGN.h - 4, SIGN.w + 16, 8, "#efe3c8", 2, 3);
  g += `<path d="M${POLE.x} ${POLE.base}V${POLE.top}" stroke="${INK}" stroke-width="6" stroke-linecap="round"/><path d="M${POLE.x} ${POLE.base}V${POLE.top}" stroke="#c9ccd6" stroke-width="3" stroke-linecap="round"/>` + C(POLE.x, POLE.top - 3, 4, "#e8b23a", 2.2);
  return g + "</svg>";
}

export const chickXml = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48"><path d="M20 38V43M28 38V43" stroke="#4a3a5a" stroke-width="4.6" stroke-linecap="round"/><path d="M20 38V43M28 38V43" stroke="#f0453a" stroke-width="2.2" stroke-linecap="round"/><circle cx="24" cy="28" r="12.5" fill="#ffd23f" stroke="${INK}" stroke-width="2.4"/><circle cx="24" cy="15.5" r="8.5" fill="#ffd23f" stroke="${INK}" stroke-width="2.4"/><path d="M30 15L37 17.5L30 20z" fill="#ff9a3d" stroke="${INK}" stroke-width="2" stroke-linejoin="round"/><circle cx="27.5" cy="13.8" r="1.7" fill="${INK}"/><ellipse cx="17.5" cy="29" rx="5.5" ry="3.8" fill="#e69a00" stroke="${INK}" stroke-width="2" transform="rotate(-20 17.5 29)"/><path d="M22 7.5q1-4 3-1q1-3 3 0" fill="#f0453a" stroke="${INK}" stroke-width="1.8" stroke-linejoin="round"/></svg>`;
export const cloudXml = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 60 28"><path d="M8 24q-7-1-6-8q1-6 8-5q2-8 11-7q8 0 10 6q9-2 12 5q2 8-6 9z" fill="#fff" stroke="${INK}" stroke-width="2.2" stroke-linejoin="round"/></svg>`;
export const butterflyXml = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 30 24"><path d="M15 12C8 -2 -2 2 3 11C-1 17 8 24 15 13z" fill="#ff6fb5" stroke="${INK}" stroke-width="1.8" stroke-linejoin="round"/><path d="M15 12C22 -2 32 2 27 11C31 17 22 24 15 13z" fill="#b07cff" stroke="${INK}" stroke-width="1.8" stroke-linejoin="round"/><path d="M15 6V19" stroke="${INK}" stroke-width="2.4" stroke-linecap="round"/></svg>`;
export const sparkXml = (c = "#ffffff") => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path d="M12 1l2.4 8.6L23 12l-8.6 2.4L12 23l-2.4-8.6L1 12l8.6-2.4z" fill="${c}" stroke="${INK}" stroke-width="1.6" stroke-linejoin="round"/></svg>`;
