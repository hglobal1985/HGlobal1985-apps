/** 會一直重複鋪過去的小圖：主選單上緣的金粉、卡片上緣的彩旗。App 和伺服器先畫的外框用同一份，接手時才看不出來。 */
const picture = (w: number, h: number, body: string): string => `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${body}</svg>`)}`;
const C = ["#FFD66B", "#FF8AB0", "#8FE8FF", "#FFF3D0"];
/** 金粉：愈靠上緣愈多、愈亮。 */
export const GLITTER = { w: 150, h: 11, src: picture(150, 11, Array.from({ length: 46 }, (_, i) => { const r = (k: number) => Math.abs(Math.sin((i + 1) * k) * 43758.5) % 1; const y = r(78.233) ** 1.8 * 10; return `<circle cx="${(3 + r(12.9898) * 144).toFixed(1)}" cy="${(0.6 + y).toFixed(1)}" r="${(0.5 + r(39.425) * 0.7).toFixed(1)}" fill="${C[i % 4]}" opacity="${(0.95 - y * 0.06).toFixed(2)}"/>`; }).join("")) } as const;
/** 彩旗：一條繩子掛三角旗。 */
export const FLAGS = { w: 120, h: 14, src: picture(120, 14, `<path d="M0 1.500Q30 5 60 1.500T120 1.500" fill="none" stroke="#8C80C9" stroke-width="1.200"/>${["#FFC94D", "#F0719B", "#56C4E0", "#8B78E6", "#FFC94D", "#F0719B"].map((c, i) => { const x = 4 + i * 20; return `<path d="M${x} ${i % 3 === 1 ? 3.4 : 2.4}h12l-6 9.500z" fill="${c}"/>`; }).join("")}`) } as const;
