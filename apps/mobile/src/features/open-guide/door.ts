/** 引導頁的兩扇門：真的照立體透視算，向外打開（svg 內層不支援瀏覽器的立體效果，所以自己算每個點）。 */
export const DOOR = { x: 180, half: 60, spring: 176, base: 318 } as const;
const OPEN_DEG = 108;
const FOCAL = 430;
const EYE_Y = 250;

/** 拱門形狀的外框，w＝半寬。 */
export const archPath = (w: number) => `M${DOOR.x - w} ${DOOR.base}V${DOOR.spring}A${w} ${w} 0 0 1 ${DOOR.x + w} ${DOOR.spring}V${DOOR.base}Z`;

/** open＝0 關著、1 全開。回傳兩扇門的 svg 內容。 */
export function doorSvg(open: number, color: string, panel: string, light: string): string {
  const th = (open * Math.PI * OPEN_DEG) / 180;
  const w = DOOR.half;
  const pt = (dir: 1 | -1, u: number, y: number): [string, string] => {
    const x = -dir * w + dir * u * Math.cos(th);
    const s = FOCAL / (FOCAL - u * Math.sin(th));
    return [(DOOR.x + x * s).toFixed(1), (EYE_Y + (y - EYE_Y) * s).toFixed(1)];
  };
  const top = (u: number) => DOOR.spring - Math.sqrt(Math.max(0, w * w - (w - u) * (w - u)));
  const poly = (pts: [string, string][]) => `M${pts.map((p) => p.join(" ")).join("L")}Z`;
  const leaf = (dir: 1 | -1) => {
    const edge: [string, string][] = [pt(dir, 0, DOOR.base)];
    for (let i = 0; i <= 12; i++) {
      const u = w * (1 - Math.cos(((i / 12) * Math.PI) / 2));
      edge.push(pt(dir, u, top(u)));
    }
    edge.push(pt(dir, w, DOOR.base));
    const upper: [string, string][] = [pt(dir, 12, 232)];
    for (let i = 0; i <= 8; i++) {
      const u = 12 + (38 * i) / 8;
      upper.push(pt(dir, u, top(u) + 16 + (1 - i / 8) * 10));
    }
    upper.push(pt(dir, 50, 232));
    const box = (y1: number, y2: number) => poly([pt(dir, 12, y1), pt(dir, 50, y1), pt(dir, 50, y2), pt(dir, 12, y2)]);
    const knob = pt(dir, 54, 254);
    return `<path d="${poly(edge)}" fill="${color}" stroke="${panel}" stroke-width="1.5"/><path d="${poly(upper)}${box(242, 266)}${box(276, 306)}" fill="${panel}"/><path d="M${pt(dir, 31, 228).join(" ")}L${pt(dir, 31, 172).join(" ")}" stroke="${light}" stroke-width="2"/><circle cx="${knob[0]}" cy="${knob[1]}" r="3.6" fill="#F5C842"/>`;
  };
  return leaf(1) + leaf(-1);
}

/** 開門的進度：先停 0.9 秒讓花草長出來，再用 1.7 秒打開。 */
export const DOOR_DELAY = 0.9;
export const DOOR_TIME = 1.7;
export function doorProgress(sec: number): number {
  const t = Math.min(1, Math.max(0, (sec - DOOR_DELAY) / DOOR_TIME));
  return 1 - Math.pow(1 - t, 3);
}
