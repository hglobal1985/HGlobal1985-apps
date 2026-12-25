/** 播放器放哪裡、多大（純計算，測試看 tests/lap.test.ts）。 */
export type Box = { x: number; y: number; w: number; h: number };

/** 影片維持原本的比例，整個看得到（旁邊用模糊的封面補）。 */
export function fitBox(w: number, h: number, ratio: number): { w: number; h: number } {
  return w / h > ratio ? { w: Math.round(h * ratio), h } : { w, h: Math.round(w / ratio) };
}
/** 頁面最上面那一格多高：橫的影片 16:9，但不超過看得到的一半（手機橫放時才看得到下面）；直的影片放大到六成二。 */
export const stageHeight = (w: number, see: number, ratio: number | null): number => Math.round(ratio !== null && ratio < 1 ? Math.min(w / ratio, see * 0.62) : Math.min((w * 9) / 16, Math.max(180, see * 0.56)));
