/**
 * 引導頁的排版（只算數字，可以測試）。花園用自己的座標：畫布寬 360、門的正中間 x＝180，拱門頂 y≈98、門前草地到 y＝GROUND。
 * u＝一格座標等於幾個畫素；px(x)＝ox＋x·u、py(y)＝oy＋y·u。全部由下往上排：花排貼著底、按鈕貼著花、花園貼著按鈕，
 * 多出來的高度留給天空，標題放在天空裡靠下的位置（杜杜龍 2026-12-23：標題往下移、下方不要留白）。
 */
export type View = { w: number; h: number; /** 手機瀏海、底部橫條的安全區。 */ top: number; bottom: number };
export type Layout = {
  u: number;
  ox: number;
  oy: number;
  /** 標題中心點與放大倍數。 */ title: { x: number; y: number; scale: number };
  button: { x: number; y: number; w: number; h: number; font: number };
  /** 最下面一整排花：高度與放大倍數。 */ strip: { h: number; scale: number };
  /** 手機橫放：從這裡往右是標題與按鈕，不種高的植物（花園座標）。 */ clearFrom?: number;
  /** 太陽、月亮、雲的高度（花園座標）：永遠在標題下面、樹的上面。 */ skyY: number;
};
export const ARCH_TOP = 98;
export const GROUND = 390;
/** 標題（標誌＋六個字）原尺寸。 */
export const TITLE_W = 262;
export const TITLE_H = 56;
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

export function layoutOf({ w, h, top, bottom }: View): Layout {
  const big = Math.min(w, h) >= 700;
  const side = w > h && h < 560; // 手機橫放：左邊花園、右邊標題與按鈕
  const btnH = big ? 92 : side ? 68 : 76;
  const strip = { h: (big ? 105 : side ? 44 : 70) + bottom, scale: big ? 1.5 : side ? 0.72 : 1 };
  const span = GROUND - ARCH_TOP;
  if (side) {
    const u = clamp((h - strip.h - top - 12) / span, 0.4, 1.6);
    const cx = w * 0.29;
    const colW = w * 0.42;
    const scale = clamp((colW - 12) / TITLE_W, 0.7, 1.3);
    const bx = w * 0.56;
    return {
      u,
      ox: cx - 180 * u,
      oy: h - strip.h - GROUND * u,
      title: { x: bx + colW / 2 - 6, y: top + (h - top - strip.h) * 0.3, scale },
      button: { x: bx, y: top + (h - top - strip.h) * 0.56, w: colW - 12, h: btnH, font: 26 },
      strip,
      clearFrom: (bx - cx) / u + 180 - 30,
      skyY: 118,
    };
  }
  const btnY = h - strip.h + (big ? 12 : 4) - btnH; // 花排上緣留給花瓣尖，按鈕可以靠近一點
  const foot = btnY - (big ? 10 : 4);
  const scale = clamp((w - 36) / TITLE_W, 0.8, big ? 2.1 : 1.34);
  const titleH = TITLE_H * scale;
  const u = clamp(Math.min(w / (big ? 380 : 315), (foot - top - titleH - 34) / span), 0.4, 2.6);
  const oy = foot - GROUND * u;
  const arch = oy + ARCH_TOP * u;
  const free = arch - top - titleH;
  const titleY = top + clamp(free * 0.6, 8, Math.max(8, free - 14)) + titleH / 2;
  const btnW = Math.min(w - 40, big ? 580 : 470);
  return {
    u,
    ox: w / 2 - 180 * u,
    oy,
    title: { x: w / 2, y: titleY, scale },
    button: { x: (w - btnW) / 2, y: btnY, w: btnW, h: btnH, font: big ? 34 : 28 },
    strip,
    skyY: clamp((titleY + titleH / 2 - oy) / u + 36, 62, 124),
  };
}
