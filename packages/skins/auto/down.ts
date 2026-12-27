/** 自動套色：升級中、沒有網路的整頁。s＝要不要穿的條件。 */
import type { SkinColors } from "../colors.ts";

export const autoDown = (s: string, x: SkinColors): string => `${s} body{background:linear-gradient(${x.sky[0]},${x.sky[1]} 60%,${x.sky[2]});color:#fff}${s} p{color:#ffffffe0}${s} button{background:#fff;color:${x.plain.main}}`;
