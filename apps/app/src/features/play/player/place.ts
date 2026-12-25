/** 播放器放哪裡、多大（純計算，測試看 tests/lap.test.ts）。 */
export type Box = { x: number; y: number; w: number; h: number };

/** 影片維持原本的比例，整個看得到（旁邊用模糊的封面補）。 */
export function fitBox(w: number, h: number, ratio: number): { w: number; h: number } {
  return w / h > ratio ? { w: Math.round(h * ratio), h } : { w, h: Math.round(w / ratio) };
}
/** 頁面最上面那一格多高：橫的影片 16:9，但不超過看得到的一半（手機橫放時才看得到下面）；直的影片放大到六成二。 */
export const stageHeight = (w: number, see: number, ratio: number | null): number => Math.round(ratio !== null && ratio < 1 ? Math.min(w / ratio, see * 0.62) : Math.min((w * 9) / 16, Math.max(180, see * 0.56)));

/** 縮小以後是小圓球還是小視窗。 */
export type Small = "ball" | "mini";
export type Pos = { x: number; y: number };
export const GAP = 8;
export const BALL = 84;
export const MINI_BAR = 34;
export const miniWidth = (w: number): number => Math.round(Math.min(240, Math.max(180, w * 0.55)));
/** 小的那一塊放哪裡：自己拖過的照拖的（不超出畫面），沒拖過的在右下角、分頁列上方。 */
export function smallBox(kind: Small, win: { w: number; h: number }, floor: number, at: Pos | null): Box {
  const w = kind === "ball" ? BALL : miniWidth(win.w);
  const h = kind === "ball" ? BALL : Math.round((w * 9) / 16) + MINI_BAR;
  const fit = (p: Pos): Pos => ({ x: Math.min(win.w - w - GAP, Math.max(GAP, p.x)), y: Math.min(win.h - h - GAP, Math.max(GAP, p.y)) });
  return { ...fit(at ?? { x: win.w - w - 12, y: win.h - floor - h - 12 }), w, h };
}
