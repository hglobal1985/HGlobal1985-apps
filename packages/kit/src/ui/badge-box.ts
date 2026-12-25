/** 獎章圖怎麼擺（純計算，測試看 tests/badge.test.ts）。圖片四周有透明空白，只顯示圖案本體那一塊。 */
import type { Badge } from "../../../shared/src/member.ts";

/** 基準：這一格寬 48 時，獎章本身寬 34、最高 80。 */
const BASE = 48;
const BODY = 34;
const TALL = 80;
export type BadgeBox = { w: number; h: number; img: { w: number; h: number; x: number; y: number } };

/** 每一張獎章「本身」顯示成一樣寬（斜著拍的也一樣），太高的整個縮小。 */
export function badgeBox(b: Badge, width = BASE): BadgeBox {
  const okY = b.bottom > b.top && b.top >= 0 && b.bottom <= b.height;
  const [t, d] = okY ? [b.top, b.bottom] : [0, b.height];
  const okX = b.left !== undefined && b.right !== undefined && b.right > b.left && b.left >= 0 && b.right <= b.width;
  const [l, r] = okX ? [b.left!, b.right!] : [0, b.width];
  const max = (TALL * width) / BASE;
  let k = b.plate ? (BODY * width) / BASE / b.plate : width / (r - l);
  if ((d - t) * k > max) k = max / (d - t);
  return { w: Math.max(1, Math.round((r - l) * k)), h: Math.max(1, Math.round((d - t) * k)), img: { w: b.width * k, h: b.height * k, x: -l * k, y: -t * k } };
}
