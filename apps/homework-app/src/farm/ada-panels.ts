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
