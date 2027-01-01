/** 「賀新年」的小東西：飄的、灑的、掛在角落的。檔案要小，主選單和整個畫面的小動畫一打開就會用到。 */
import { wrap } from "../wrap.ts";

const PETALS = Array.from({ length: 5 }, (_, i) => `<ellipse cy="-6.200" rx="4.300" ry="4.900" transform="rotate(${i * 72})"/>`).join("");
/** 一朵梅花。 */
export const plum = (body: string, heart: string): string =>
  wrap(24, 24, `<g transform="translate(12 12)"><g fill="${body}">${PETALS}</g><path d="${Array.from({ length: 5 }, (_, i) => { const a = i * 1.2566 + 0.63; return `M0 0L${(Math.cos(a) * 4.4).toFixed(1)} ${(Math.sin(a) * 4.4).toFixed(1)}`; }).join("")}" stroke="#FFE08A" stroke-width="1" stroke-linecap="round"/><circle r="1.900" fill="${heart}"/></g>`);
export const PLUM = plum("#F7A8B8", "#C93A5A");
export const PLUM_RED = plum("#E2455A", "#8E1228");
/** 一片花瓣：顏色由放它的地方給。 */
export const PETAL = wrap(16, 16, '<path d="M8 1C13 4 14 10 8.500 15C3 11 2.500 4.500 8 1z" fill="currentColor"/><path d="M8 3.500Q8.800 8 8.400 12.500" stroke="#fff" stroke-width=".8" fill="none" opacity=".45"/>');
/** 一片金箔紙。 */
export const GOLD_BIT = wrap(12, 12, '<path d="M2 3.500L9 1.500L10.500 8L4 10.500z" fill="#F5C04A"/><path d="M2 3.500L9 1.500L6 6z" fill="#FFE9A8"/>');
/** 一小片紅紙（放完鞭炮的紙屑）。 */
export const RED_BIT = wrap(12, 12, '<path d="M1.500 4L9.500 2L11 7.500L3 10z" fill="#D92B22"/>');
export const RED_PACKET = wrap(
  24,
  34,
  '<rect x="1" y="1" width="22" height="32" rx="3" fill="#D92B22"/><path d="M1 4Q12 16 23 4V3a2 2 0 0 0-2-2H3a2 2 0 0 0-2 2z" fill="#A51518"/><circle cx="12" cy="13" r="4.600" fill="#FFD25E"/><path d="M12 10.400v5.200M9.400 13h5.200" stroke="#B5231C" stroke-width="1.100"/><path d="M7 22.500h10M7 26.500h10" stroke="#FFD77A" stroke-width="1.300" stroke-linecap="round"/>',
);
export const COIN_BIT = wrap(20, 20, '<circle cx="10" cy="10" r="9.400" fill="#C8871C"/><circle cx="10" cy="10" r="7.900" fill="#FFD25E"/><path d="M7.300 7.300h5.400v5.400H7.300z" fill="#C8871C"/>');
/** 小燈籠：掛在主選單、提示畫面的角落。 */
export const MINI_LAMP = wrap(
  22,
  32,
  '<path d="M11 0v4" stroke="#F5C04A" stroke-width="1.400"/><ellipse cx="11" cy="13" rx="10" ry="8.600" fill="#F2432B"/><path d="M11 4.400v17.200M5.600 5.800q-3 7.200 0 14.400M16.400 5.800q3 7.200 0 14.400" fill="none" stroke="#9B0F17" stroke-width=".8"/><ellipse cx="11" cy="12.400" rx="5" ry="5.400" fill="#FFC46A" opacity=".65"/><path d="M6.500 3.400h9v2.600h-9zM6.500 20h9v2.600h-9z" fill="#F5C04A"/><path d="M8.500 23v6M11 23v8M13.500 23v6" stroke="#FF7A4A" stroke-width="1.200"/>',
);
/** 天燈：慢慢往上飄，裡面有火光。 */
export const SKY_LAMP = wrap(
  44,
  58,
  '<radialGradient id="ctl" cy=".82" r=".8"><stop stop-color="#FFF1B8"/><stop offset=".45" stop-color="#FFB24A"/><stop offset="1" stop-color="#E4572B"/></radialGradient><path d="M6 8Q22-5 38 8Q45 26 34 50Q22 54 10 50Q-1 26 6 8z" fill="url(#ctl)"/><path d="M15 3.500Q9 26 16 51.500M29 3.500Q35 26 28 51.500" fill="none" stroke="#B5401C" stroke-width=".8" opacity=".5"/><ellipse cx="22" cy="51" rx="12" ry="2.600" fill="#8A2A14"/><circle cx="22" cy="51" r="3.200" fill="#FFF7D8"/>',
);
