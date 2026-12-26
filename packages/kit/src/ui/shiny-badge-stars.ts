/** 大獎章上四顆星星的位置和快慢（杜杜龍定稿）；網頁版、手機版同一份。 */
import type { Badge } from "../../../shared/src/member.ts";

export type ShinyBadgeProps = { badge: Badge | null | undefined; width?: number; label?: string };
export const STARS = [
  { x: 0.28, y: 0.12, size: 15, delay: 0, period: 2600 },
  { x: 0.74, y: 0.42, size: 12, delay: 900, period: 3000 },
  { x: 0.36, y: 0.74, size: 14, delay: 1700, period: 2800 },
  { x: 0.8, y: 0.9, size: 10, delay: 2300, period: 3200 },
] as const;
/** 規矩例外：這是圖上的反光，不是介面的顏色，深色淺色都一樣。 */
export const STAR_COLOR = "#fffdf0";
