import { ScopedSvgXml } from "./svg-ids";

/**
 * 交誼廳功能鈕的專屬圖示（杜杜龍 2026-12-02：後花園、商店、小屋換新圖示）。蠟筆風：深紫描邊、飽和色。
 * - garden：綠色花園地圖＋中間小噴水池與三朵花、一棵樹。
 * - shop：紅白條紋遮雨棚的小店，門口掛金幣招牌。
 * - cabin：圓木小屋：疊起來的圓木牆、藍綠色屋頂、冒煙的煙囪、黃色小門。
 */
const S = 'stroke="#4a3a5a" stroke-width="2.2" stroke-linejoin="round" stroke-linecap="round"';
const XML = {
  garden: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48"><rect x="4" y="6" width="40" height="36" rx="8" fill="#7ed957" ${S}/><circle cx="24" cy="24" r="8" fill="#8fd8ff" ${S}/><circle cx="24" cy="24" r="3" fill="#fff" stroke="none"/><g ${S}><circle cx="12" cy="15" r="3.2" fill="#ff6f91"/><circle cx="37" cy="17" r="3.2" fill="#ffd23f"/><circle cx="14" cy="35" r="3.2" fill="#ffd23f"/></g><path d="M36 27 v8" ${S}/><circle cx="36" cy="25" r="5" fill="#2fa84f" ${S}/></svg>`,
  shop: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48"><rect x="8" y="22" width="32" height="20" rx="2" fill="#ffe9b8" ${S}/><path d="M5 22 L9 9 H39 L43 22 Z" fill="#fff" ${S}/><path d="M9 9 L11 22 M17 9 L18 22 M25 9 V22 M33 9 L32 22 M39 9 L37 22" stroke="#f0453a" stroke-width="5"/><path d="M5 22 L9 9 H39 L43 22" fill="none" ${S}/><path d="M5 22 q4.8 5 9.6 0 q4.8 5 9.6 0 q4.8 5 9.6 0 q4.8 5 9.6 0" fill="#f0453a" ${S}/><rect x="19" y="30" width="10" height="12" rx="1.5" fill="#d9964a" ${S}/><circle cx="38" cy="33" r="3.6" fill="#ffc928" ${S}/></svg>`,
  // 花園（杜杜龍 2026-12-10；可移除）：浮空小島上一朵粉紅花、一朵向日葵、一棵豌豆藤
  flowers: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48"><path d="M5 34 Q24 28 43 34 L36 42 Q24 46 12 42 Z" fill="#7ed957" ${S}/><path d="M14 33 V20 M24 31 V13 M34 33 V22" ${S}/><path d="M24 22 q-5 -1 -6 4 M24 25 q5 -1 6 3" fill="none" ${S}/><g ${S}><circle cx="14" cy="16" r="4.2" fill="#ff6f91"/><circle cx="24" cy="10" r="6" fill="#ffd23f"/><circle cx="34" cy="19" r="3.6" fill="#b388ff"/></g><circle cx="24" cy="10" r="2.4" fill="#a8662a" stroke="none"/><circle cx="14" cy="16" r="1.6" fill="#fff" stroke="none"/></svg>`,
  cabin: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48"><rect x="33" y="6" width="6" height="12" fill="#a8662a" ${S}/><path d="M36 3 q-3 -2 0 -4" fill="none" stroke="#9aa5b1" stroke-width="2"/><rect x="9" y="23" width="30" height="19" rx="2" fill="#d9964a" ${S}/><path d="M9 29 H39 M9 35 H39" ${S}/><path d="M5 25 L24 8 L43 25 Z" fill="#2bb5a6" ${S}/><rect x="20" y="31" width="9" height="11" rx="1.5" fill="#ffd23f" ${S}/><circle cx="26.5" cy="37" r="1" fill="#4a3a5a" stroke="none"/></svg>`,
};
export type HallIconKind = keyof typeof XML;
export function HallIcon({ kind, size = 40 }: { kind: HallIconKind; size?: number }) {
  return <ScopedSvgXml xml={XML[kind]} width={size} height={size} />;
}
