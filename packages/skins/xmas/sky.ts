/** 雪夜的背景：夜空、星星、月亮、遠遠的雪丘。首頁的小樹卡（App 和伺服器先畫的）、通行證抬頭、短影音的推薦頁、登入頁共用。 */
import { wrap } from "../wrap.ts";

export const XMAS_NIGHT = "linear-gradient(#10273F, #1B4059 62%, #28587A)";
const star = (x: number, y: number, r: number, tw: number): string => `<circle class="tw${tw}" cx="${x}" cy="${y}" r="${r}" fill="#FFF6D6"/>`;
export const XMAS_STARS = wrap(400, 90, [[24, 34, 1.4, 1], [96, 22, 1.1, 2], [150, 44, 1.5, 3], [204, 26, 1.2, 1], [262, 40, 1.4, 2], [318, 24, 1.1, 3], [380, 46, 1.3, 1]].map((s) => star(s[0]!, s[1]!, s[2]!, s[3]!)).join("")).replace("<svg ", '<svg preserveAspectRatio="xMidYMin slice" ');
export const XMAS_MOON = wrap(60, 60, '<circle cx="30" cy="30" r="29" fill="#FFE9A8" opacity=".16"/><circle cx="30" cy="30" r="20" fill="#FFE9A8" opacity=".25"/><path d="M36 14a17 17 0 1 0 10 25A15 15 0 0 1 36 14z" fill="#FFEDB5"/>');
export const XMAS_HILLS = wrap(400, 44, '<path d="M0 22Q70 0 150 18T300 14T400 20V44H0z" fill="#33607F"/><path d="M0 34Q90 18 190 32T400 28V44H0z" fill="#4C7C9B"/>').replace("<svg ", '<svg preserveAspectRatio="none" ');
