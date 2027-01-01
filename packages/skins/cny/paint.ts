/** 會一直重複鋪過去的小圖：主選單上緣的回紋、卡片上緣的小燈籠。App 和伺服器先畫的外框用同一份，接手時才看不出來。 */
const picture = (w: number, h: number, body: string): string => `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${body}</svg>`)}`;
/** 回紋：很細的金線。 */
export const FRET = { w: 18, h: 11, src: picture(18, 11, '<path d="M0 .6H18M0 10.400H18M1 8.600V2.600H13V8.200H5V5.400H9.500" fill="none" stroke="#FFD77A" stroke-width="1" opacity=".72"/>') };
/** 一條繩子掛小燈籠和小春聯。 */
export const LAMPS = {
  w: 72,
  h: 20,
  src: picture(
    72,
    20,
    `<path d="M0 1Q18 5 36 1T72 1" fill="none" stroke="#B98A4A" stroke-width="1"/>${[10, 46].map((x) => `<path d="M${x} 3v2m0 9v4" stroke="#E0A93C"/><ellipse cx="${x}" cy="9.600" rx="6" ry="4.800" fill="#DD2C22"/><path d="M${x} 4.800v9.600M${x - 3} 5.600q-1.600 4 0 8M${x + 3} 5.600q1.600 4 0 8" fill="none" stroke="#9B0F17" stroke-width=".5"/><path d="M${x - 2.6} 4.400h5.200v1.500h-5.200zM${x - 2.6} 13.300h5.200v1.500h-5.200z" fill="#F5C04A"/>`).join("")}${[28, 64].map((x) => `<path d="M${x} 3l5.600 5.600-5.600 5.600-5.600-5.600z" fill="#C9211D"/><path d="M${x} 5l3.600 3.600-3.600 3.600-3.600-3.600z" fill="none" stroke="#F5C04A" stroke-width=".8"/>`).join("")}`,
  ),
};
