/** 交誼廳四大基石展板的位置（場景座標系寬 390）：牆面、字、聚光燈共用。 */
export const W0 = 390;
/** 玻璃展板：x、y、寬、高（越右邊越近、越大，照照片的透視）與上面的字。 */
export const PANELS: { x: number; y: number; w: number; h: number; word: string; size: number }[] = [
  // 左右各留 18 的邊（杜杜龍 2026-12-02：以前右邊貼邊、整排沒置中）
  { x: 18, y: 80, w: 60, h: 112, word: "FREEDOM", size: 7.6 },
  { x: 96, y: 68, w: 70, h: 124, word: "FAMILY", size: 9.2 },
  { x: 186, y: 54, w: 80, h: 138, word: "HOPE", size: 11.6 },
  { x: 286, y: 34, w: 86, h: 158, word: "REWARD", size: 13.4 },
];

export type Panel = (typeof PANELS)[number];
/** 橫式（寬畫面，杜杜龍 2026-12-03）：場景高度固定 480、寬度依畫面比例變寬；展板高度不變，位置依寬度攤開、略為加寬。 */
export const WIDE_H0 = 480;
/** 橫式時展板底座（黑色基座）所在的高度：約佔畫面 60%，上方留給國旗彩旗串。 */
export const WIDE_LEDGE = 415;
export function widePanels(vw: number, x0 = 0, hk = 1): Panel[] {
  const aw = vw - x0; // 可用寬度（x0＝左邊讓給功能按鈕的寬度）
  const spread = Math.min(2.4, Math.max(1, (aw * 0.92) / (W0 - 36))); // 整排約佔可用寬度 92%
  const ws = Math.min(1.9, spread, hk * 1.15); // 展板寬度跟著高度走（保持原本直立的比例），多出來的橫向空間變成展板之間的間距 // 寬度最多加寬 1.5 倍（高度不變），避免太扁
  return PANELS.map((p) => {
    const nw = p.w * ws;
    const nh = p.h * hk; // 高度依上方可用空間拉高，底座位置（190）不變
    const c = x0 + aw / 2 + (p.x + p.w / 2 - W0 / 2) * spread;
    return { ...p, x: c - nw / 2, w: nw, y: 190 - nh, h: nh, size: p.size * Math.min(ws, 1.3, hk) };
  });
}

/**
 * 直式展板（場景座標）：vw＝場景寬（手機＝390；平板更寬時依寬度攤開、寬度最多加寬 40%）。
 * extra＝底座往下移（頂端不動、展板變高）；minTop＝由左到右各展板頂端不得高於這些值（避開資訊卡，形成階梯）；dy0＝沒有 extra 時的整體下移量。
 */
export function portraitPanels(vw: number, extra = 0, minTop?: number[], dy0 = 0): Panel[] {
  if (vw <= W0 + 0.5) return PANELS;
  const k = vw / W0;
  const ws = Math.min(k, 1.4);
  return PANELS.map((p, i) => {
    const top = Math.max(p.y + dy0, minTop && i < minTop.length ? minTop[i]! : -999); // 頂端（場景座標）
    const bottom = 190 + dy0 + extra; // 底座
    return { ...p, x: vw / 2 + (p.x + p.w / 2 - W0 / 2) * k - (p.w * ws) / 2, w: p.w * ws, size: p.size * ws, y: top - dy0 - extra, h: bottom - top };
  });
}

/** 展板上的字級：字寬（含字距，以每字 1 倍字級估算，iPad 的 Georgia 也放得下）不得超過展板寬度。 */
export const fitSize = (p: Panel): number => Math.min(p.size, (p.w - 12) / (p.word.length * 1.0));
/** 四大基石的字一樣大（杜杜龍 2026-12-04）：取四塊裡放得下的最小字級。 */
export const uniformSize = (ps: Panel[]): number => Math.min(...ps.map(fitSize));

/** 橫式幾何（交誼廳與國名標示共用）：reserveR＝右側高展板上方要空出的像素（彩旗串）、reserveL＝最左邊 FREEDOM 展板上方要空出的像素（選中的旗子＋國名）；展板高度依此拉高，最高 1.7 倍。 */
export function wideGeom(width: number, height: number, left: number, reserveR: number, reserveL: number) {
  const s = height / WIDE_H0;
  const vw = width / s;
  const hk = Math.max(0.8, Math.min(2.1, (WIDE_LEDGE - (reserveR + 8) / s) / 158, (WIDE_LEDGE - (reserveL + 8) / s) / 112));
  return { s, vw, hk, dy: WIDE_LEDGE - 190, panels: widePanels(vw, left / s, hk) };
}

