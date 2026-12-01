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

/** 地球上的陸地（經度,緯度；照真實地理，美洲在中間：北美在左上、格陵蘭在上、南美在右下）。 */
const NORTH_AMERICA: [number, number][] = [[-166, 65], [-156, 71], [-141, 70], [-125, 70], [-110, 72], [-95, 72], [-85, 69], [-82, 64], [-92, 60], [-94, 57], [-85, 55], [-79, 52], [-78, 58], [-72, 61], [-64, 60], [-61, 55], [-56, 52], [-66, 47], [-70, 43], [-76, 38], [-76, 34], [-81, 31], [-80, 26], [-82, 26], [-84, 30], [-89, 30], [-94, 29], [-97, 26], [-97, 20], [-92, 18], [-88, 21], [-87, 16], [-83, 15], [-83, 10], [-78, 8], [-80, 7], [-86, 11], [-92, 14], [-97, 16], [-105, 20], [-110, 24], [-112, 29], [-115, 32], [-118, 34], [-122, 37], [-124, 43], [-124, 48], [-128, 51], [-135, 57], [-145, 60], [-153, 58], [-165, 55], [-160, 60]];
const GREENLAND: [number, number][] = [[-73, 78], [-60, 82], [-30, 83], [-20, 78], [-22, 70], [-40, 65], [-44, 60], [-52, 64], [-56, 70], [-68, 76]];
const SOUTH_AMERICA: [number, number][] = [[-77, 8], [-72, 12], [-62, 11], [-52, 5], [-50, 0], [-42, -3], [-35, -7], [-38, -14], [-40, -22], [-48, -26], [-53, -34], [-58, -38], [-62, -40], [-65, -45], [-68, -52], [-72, -54], [-74, -47], [-72, -38], [-71, -30], [-70, -18], [-76, -14], [-81, -6], [-80, -1], [-77, 4]];

/** 不鏽鋼格柵地球（照亞達城總部的地球雕塑）：經緯格柵、北美洲與格陵蘭是銀色實心板、南美洲是古銅色板；沒有中軸（旗桿在它前面）。 */
export function globeXml(cx: number, cy: number, r: number, tilt = 12, centerLon = -72): string {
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
    if (d) g += `<path d="${d}" fill="none" stroke="${INK}" stroke-width="3.2" stroke-linecap="round" opacity=".24"/><path d="${d}" fill="none" stroke="#9fb0c2" stroke-width="1.6" stroke-linecap="round" opacity=".5"/>`;
  });
  grid.forEach((pts) => {
    const d = line(pts, true);
    if (d) g += `<path d="${d}" fill="none" stroke="${INK}" stroke-width="4.6" stroke-linecap="round"/>`;
  });
  grid.forEach((pts) => {
    const d = line(pts, true);
    if (d) g += `<path d="${d}" fill="none" stroke="${STEEL}" stroke-width="2.6" stroke-linecap="round"/><path d="${d}" fill="none" stroke="${STEEL_L}" stroke-width="1" stroke-linecap="round" opacity=".9" transform="translate(-.8 -.8)"/>`;
  });
  g += `<circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="${INK}" stroke-width="4"/><circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="${STEEL}" stroke-width="2"/>`;
  // 大陸板：經緯度投影到球面；繞到背面的點就貼在球的邊緣
  const plate = (poly: [number, number][], fill: string) => {
    const pts = poly.map(([lon, lat]) => {
      const [x, y, z] = pr(lat, lon - centerLon);
      if (z >= 0) return [x, y] as [number, number];
      const dx = x - cx;
      const dy = y - cy;
      const m = Math.hypot(dx, dy) || 1;
      return [cx + (dx / m) * r * 0.97, cy + (dy / m) * r * 0.97] as [number, number];
    });
    const d = "M" + pts.map(([x, y]) => `${x.toFixed(1)} ${y.toFixed(1)}`).join(" L") + "z";
    return `<path d="${d}" fill="${fill}" stroke="${INK}" stroke-width="3" stroke-linejoin="round"/><path d="${d}" fill="none" stroke="#ffffff" stroke-width="1.4" stroke-linejoin="round" opacity=".55" transform="translate(-1.4 -1.4)"/>`;
  };
  g += plate(NORTH_AMERICA, "url(#plate)") + plate(GREENLAND, "url(#plate)") + plate(SOUTH_AMERICA, "url(#bronze)");
  return g;
}

/** 交誼廳：圓形建築（高角度鳥瞰）——深色金屬屋頂放射接縫、正中央有一個小圓形的突起（天窗塔）、外圈一圈玻璃帷幕與米色橫帶、石砌基座、正面入口。 */
function roundHallXml(cx: number, cy: number, rx: number, ry: number): string {
  let g = `<ellipse cx="${cx}" cy="${cy + ry + 8}" rx="${rx + 6}" ry="${ry * 0.34}" fill="#000" opacity=".16"/>`;
  g += E(cx, cy + 40, rx, ry, "#8a5f44", 3.2); // 石砌基座（磚褐色）
  g += E(cx, cy + 28, rx, ry, "#4f7b92", 3); // 玻璃帷幕
  g += E(cx, cy + 15, rx, ry, "#efe3c8", 3); // 米色混凝土橫帶
  for (let k = 0; k < 44; k += 1) {
    const a = (k / 44) * Math.PI;
    const x = cx + Math.cos(a) * (rx - 2);
    const yy = cy + Math.sin(a) * (ry - 1);
    g += `<path d="M${x.toFixed(1)} ${(yy + 17).toFixed(1)}V${(yy + 28).toFixed(1)}" stroke="#2f4a5a" stroke-width="1.6"/>`;
    if (k % 3 === 0) g += `<path d="M${x.toFixed(1)} ${(yy + 30).toFixed(1)}V${(yy + 40).toFixed(1)}" stroke="#5d3f2c" stroke-width="1.4"/>`;
  }
  g += E(cx, cy, rx, ry, "#4a4a54", 3.4); // 屋頂外圈
  for (let k = 0; k < 60; k += 1) {
    const a = (k / 60) * Math.PI * 2;
    g += `<path d="M${(cx + Math.cos(a) * rx * 0.46).toFixed(1)} ${(cy + Math.sin(a) * ry * 0.46).toFixed(1)}L${(cx + Math.cos(a) * rx * 0.99).toFixed(1)} ${(cy + Math.sin(a) * ry * 0.99).toFixed(1)}" stroke="#34343c" stroke-width="1.1"/>`;
  }
  g += `<path d="M${cx - rx * 0.85} ${cy - ry * 0.1}Q${cx} ${cy - ry * 0.95} ${cx + rx * 0.85} ${cy - ry * 0.1}" fill="none" stroke="#8a8b98" stroke-width="2" opacity=".55"/>`;
  g += E(cx, cy, rx * 0.46, ry * 0.46, "#5e5f6c", 3); // 內圈台階
  // 正中央的小圓形（天窗塔）
  g += E(cx, cy + 9, 38, 17, "#3a3a44", 3) + E(cx, cy + 3, 38, 17, "#8d93a4", 3);
  for (let k = 0; k < 16; k += 1) {
    const a = (k / 16) * Math.PI * 2;
    if (Math.sin(a) > -0.2) g += `<rect x="${(cx + Math.cos(a) * 31 - 3).toFixed(1)}" y="${(cy + 3 + Math.sin(a) * 13 - 3).toFixed(1)}" width="6" height="6" fill="#bfe6f6" stroke="${INK}" stroke-width="1"/>`;
  }
  g += E(cx, cy - 2, 26, 11, "#6a6b79", 2.6) + E(cx, cy - 4, 14, 6, "#d6dbe6", 2.2);
  // 正面入口：雨遮、玻璃雙門、台階
  const ey = cy + ry + 16;
  g += R(cx - 46, ey - 10, 92, 12, "#efe3c8", 3) + R(cx - 34, ey + 2, 68, 22, "#2b4a5c", 3) + `<path d="M${cx} ${ey + 2}V${ey + 24}" stroke="#9fd0e6" stroke-width="2"/>` + R(cx - 52, ey + 24, 104, 6, "#e4d4b0", 2, 2.6) + R(cx - 60, ey + 30, 120, 6, "#d9cfb6", 2, 2.6);
  return g;
}


const bush = (x: number, y: number, s = 1, c = "#3fae4a") => `<g transform="translate(${x} ${y}) scale(${s})">${E(0, 0, 24, 17, c)}${E(-13, 5, 13, 10, "#6fd070", 2.4)}${E(12, 4, 11, 9, "#58bf5c", 2.4)}${C(-6, -5, 3, "#ff6fb5", 1.8)}${C(9, -3, 3, "#ffd23f", 1.8)}</g>`;
const tree = (x: number, y: number, s = 1, c = "#3fae4a") => `<g transform="translate(${x} ${y}) scale(${s})">${R(-5, 14, 10, 34, "#8a5a34", 2, 2.8)}${E(0, -2, 30, 26, c)}${E(-16, 8, 16, 14, "#7fd27a", 2.4)}${E(14, 4, 14, 12, "#2f8f4a", 2.4)}</g>`;
const lamp = (x: number, y: number, s = 1) => `<g transform="translate(${x} ${y}) scale(${s})">${rubble(-12, 6, 24, 30)}${R(-15, 2, 30, 8, STONE, 2)}${C(0, -8, 10, "#fffdf0")}</g>`;
const bench = (x: number, y: number) => `${R(x, y, 46, 10, "#d8d0c0", 2, 2.6)}${R(x + 4, y + 10, 6, 8, STONE_D, 1, 2)}${R(x + 36, y + 10, 6, 8, STONE_D, 1, 2)}`;

export const VIEW_W = 390;
export const VIEW_H = 590;
/** 交誼廳（圓形建築）的點擊範圍與在畫面上的位置。 */
export const HALL = { cx: 195, cy: 104, rx: 176, ry: 70, x: 19, y: 34, w: 352, h: 190 };
export const GLOBE = { cx: 195, cy: 244, r: 62 };
export const PLANTER = { cx: 195, cy: 420, rx: 136, ry: 98 };
/** 旗桿：台灣國旗掛在桿頂（旗面是 App 畫面上會飄的元件，不在 SVG 裡）。 */
export const POLE = { x: 197, top: 62, base: 304 };
/** 石牌（AMWAY 刻字）在花壇正後方、地球底下。 */
export const SIGN = { x: 133, y: 290, w: 124, h: 40 };
const PLAZA = { cx: 195, cy: 440, rx: 250, ry: 212 };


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
  const defs = `<defs><linearGradient id="plate" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#eef2f8"/><stop offset=".45" stop-color="#a9b8c9"/><stop offset="1" stop-color="#6d7f93"/></linearGradient><linearGradient id="bronze" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#e8c98a"/><stop offset=".5" stop-color="#b8894a"/><stop offset="1" stop-color="#6e4a22"/></linearGradient></defs>`;
  let g = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${VIEW_W} ${VIEW_H}">${defs}`;
  // 草地（高角度鳥瞰：整片都是地面）
  g += `<rect x="0" y="0" width="390" height="${VIEW_H}" fill="#86d374"/>`;
  for (let i = 0; i < 46; i += 1) g += `<path d="M${(i * 83) % 390} ${(i * 47) % 560} l3 -8 l3 8" stroke="#4fb04f" stroke-width="2" fill="none" stroke-linecap="round"/>`;
  // 左右兩側：光禿的樹、白花灌木、圓形灌木（照空拍影片）
  const blossom = (x: number, y: number, s: number) => `<g transform="translate(${x} ${y}) scale(${s})">${E(0, 4, 26, 18, "#f4f0f4")}${E(-12, 0, 14, 11, "#fff", 2.4)}${E(11, 2, 14, 11, "#fbe6ee", 2.4)}${C(-4, -6, 3, "#ffb3cf", 1.6)}${C(8, 5, 3, "#ffb3cf", 1.6)}</g>`;
  const bare = (x: number, y: number, s: number) => `<g transform="translate(${x} ${y}) scale(${s})"><path d="M0 22V0M0 8L-12 -6M0 4L11 -8M0 -2L-6 -14M0 -2L7 -15" stroke="${INK}" stroke-width="3" fill="none" stroke-linecap="round"/><path d="M0 22V0M0 8L-12 -6M0 4L11 -8" stroke="#a88a6a" stroke-width="1.4" fill="none" stroke-linecap="round"/></g>`;
  g += bare(18, 150, 1.1) + bare(374, 150, 1.1) + blossom(36, 232, 1.0) + blossom(356, 232, 1.0) + bush(22, 300, 0.9, "#4fb04f") + bush(368, 300, 0.9, "#4fb04f") + tree(366, 96, 0.9, "#9b2f3f") + tree(26, 90, 0.8, "#c8503a");
  // 圓形的交誼廳
  g += roundHallXml(HALL.cx, HALL.cy, HALL.rx, HALL.ry);
  // 磚地廣場（放射狀紅磚；十字路連到交誼廳門口）
  g += E(PLAZA.cx, PLAZA.cy, PLAZA.rx, PLAZA.ry, "#c25a40", 3.4);
  for (let k = 1; k < 16; k += 2) {
    const a0 = (k / 16) * Math.PI * 2;
    const a1 = ((k + 1) / 16) * Math.PI * 2;
    const pt = (r: number, a: number) => `${(PLAZA.cx + Math.cos(a) * PLAZA.rx * r).toFixed(1)} ${(PLAZA.cy + Math.sin(a) * PLAZA.ry * r).toFixed(1)}`;
    g += `<path d="M${pt(0.5, a0)}L${pt(0.97, a0)}A${PLAZA.rx * 0.97} ${PLAZA.ry * 0.97} 0 0 1 ${pt(0.97, a1)}L${pt(0.5, a1)}z" fill="#dc8f52" stroke="${INK}" stroke-width="1.4"/>`;
  }
  [0.62, 0.72, 0.82, 0.9].forEach((r) => (g += `<ellipse cx="${PLAZA.cx}" cy="${PLAZA.cy}" rx="${PLAZA.rx * r}" ry="${PLAZA.ry * r}" fill="none" stroke="#8f3b2c" stroke-width="1.1" stroke-dasharray="7 6" opacity=".7"/>`));
  [0.5, 0.97].forEach((r) => (g += `<ellipse cx="${PLAZA.cx}" cy="${PLAZA.cy}" rx="${PLAZA.rx * r}" ry="${PLAZA.ry * r}" fill="none" stroke="#f0dcb5" stroke-width="7"/><ellipse cx="${PLAZA.cx}" cy="${PLAZA.cy}" rx="${PLAZA.rx * r}" ry="${PLAZA.ry * r}" fill="none" stroke="${INK}" stroke-width="1.6"/>`));
  g += P("M146 206L244 206L268 262L122 262z", "#dc8f52") + `<path d="M154 218H236M150 232H240M146 246H244" stroke="#a8602d" stroke-width="1.2" stroke-dasharray="7 6"/>`;
  g += lamp(34, 262, 0.7) + lamp(356, 262, 0.7) + lamp(44, 540, 0.8) + lamp(346, 540, 0.8) + bench(298, 292) + bench(46, 296);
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
  // 地球、石牌（AMWAY 刻字）、旗桿
  g += globeXml(GLOBE.cx, GLOBE.cy, GLOBE.r, 12) + bush(130, 304, 0.8) + bush(260, 304, 0.8);
  g += rubble(SIGN.x, SIGN.y, SIGN.w, SIGN.h, 3.2) + R(SIGN.x + 8, SIGN.y + 8, SIGN.w - 16, SIGN.h - 16, "#d8cdb0", 2, 2.6) + R(SIGN.x - 8, SIGN.y + SIGN.h - 4, SIGN.w + 16, 8, "#efe3c8", 2, 3);
  g += `<path d="M${POLE.x} ${POLE.base}V${POLE.top}" stroke="${INK}" stroke-width="7" stroke-linecap="round"/><path d="M${POLE.x} ${POLE.base}V${POLE.top}" stroke="#c9ccd6" stroke-width="3.4" stroke-linecap="round"/>` + C(POLE.x, POLE.top - 3, 4.5, "#e8b23a", 2.4);
  return g + "</svg>";
}


/** 小雞（走在花壇上的角色）。 */
export const chickXml = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48"><path d="M20 38V43M28 38V43" stroke="#4a3a5a" stroke-width="4.6" stroke-linecap="round"/><path d="M20 38V43M28 38V43" stroke="#f0453a" stroke-width="2.2" stroke-linecap="round"/><circle cx="24" cy="28" r="12.5" fill="#ffd23f" stroke="${INK}" stroke-width="2.4"/><circle cx="24" cy="15.5" r="8.5" fill="#ffd23f" stroke="${INK}" stroke-width="2.4"/><path d="M30 15L37 17.5L30 20z" fill="#ff9a3d" stroke="${INK}" stroke-width="2" stroke-linejoin="round"/><circle cx="27.5" cy="13.8" r="1.7" fill="${INK}"/><ellipse cx="17.5" cy="29" rx="5.5" ry="3.8" fill="#e69a00" stroke="${INK}" stroke-width="2" transform="rotate(-20 17.5 29)"/><path d="M22 7.5q1-4 3-1q1-3 3 0" fill="#f0453a" stroke="${INK}" stroke-width="1.8" stroke-linejoin="round"/></svg>`;
export const cloudXml = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 60 28"><path d="M8 24q-7-1-6-8q1-6 8-5q2-8 11-7q8 0 10 6q9-2 12 5q2 8-6 9z" fill="#fff" stroke="${INK}" stroke-width="2.2" stroke-linejoin="round"/></svg>`;
export const butterflyXml = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 30 24"><path d="M15 12C8 -2 -2 2 3 11C-1 17 8 24 15 13z" fill="#ff6fb5" stroke="${INK}" stroke-width="1.8" stroke-linejoin="round"/><path d="M15 12C22 -2 32 2 27 11C31 17 22 24 15 13z" fill="#b07cff" stroke="${INK}" stroke-width="1.8" stroke-linejoin="round"/><path d="M15 6V19" stroke="${INK}" stroke-width="2.4" stroke-linecap="round"/></svg>`;
export const sparkXml = (c = "#ffffff") => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path d="M12 1l2.4 8.6L23 12l-8.6 2.4L12 23l-2.4-8.6L1 12l8.6-2.4z" fill="${c}" stroke="${INK}" stroke-width="1.6" stroke-linejoin="round"/></svg>`;
