/** 引導頁的大門。兩片門板各畫一次，之後由手機的顯示晶片轉動（CSS 立體旋轉），舊手機也順。 */
export const DOOR = { x: 180, half: 60, spring: 176, base: 318 } as const;
/** 門板畫布的上緣（留一點邊）。 */
export const DOOR_TOP = DOOR.spring - DOOR.half - 2;

/** 拱門形狀的外框，w＝半寬。 */
export const archPath = (w: number) => `M${DOOR.x - w} ${DOOR.base}V${DOOR.spring}A${w} ${w} 0 0 1 ${DOOR.x + w} ${DOOR.spring}V${DOOR.base}Z`;

/** 一片門板（關著、正面看），side＝-1 左、1 右。 */
export function doorLeaf(side: -1 | 1, color: string, panel: string, light: string): string {
  const { x, half: w, spring, base } = DOOR;
  // u＝離門軸多遠：門軸在門框邊、門縫在正中間。
  const at = (u: number) => (x + side * (w - u)).toFixed(1);
  const top = (u: number) => spring - Math.sqrt(Math.max(0, w * w - (w - u) * (w - u)));
  const sweep = side < 0 ? 1 : 0;
  const upper = Array.from({ length: 9 }, (_, i) => 12 + (38 * i) / 8).map((u, i) => `L${at(u)} ${(top(u) + 16 + (1 - i / 8) * 10).toFixed(1)}`);
  const box = (y1: number, y2: number) => `M${at(12)} ${y1}H${at(50)}V${y2}H${at(12)}Z`;
  return `<path d="M${at(0)} ${base}V${spring}A${w} ${w} 0 0 ${sweep} ${x} ${spring - w}V${base}Z" fill="${color}" stroke="${panel}" stroke-width="1.5"/><path d="M${at(12)} 232${upper.join("")}L${at(50)} 232Z${box(242, 266)}${box(276, 306)}" fill="${panel}"/><path d="M${at(31)} 228V172M${at(2.5)} 312V${spring}" stroke="${light}" stroke-width="2" fill="none"/><circle cx="${at(54)}" cy="254" r="3.6" fill="#F5C842"/>`;
}
