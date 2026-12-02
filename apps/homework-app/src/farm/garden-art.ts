/**
 * 後花園的花園外觀（杜杜龍 2026-12-02）：一座花園＝圓形石牆花壇，裡面的每一格作業項目是一株作物（依繳交狀況變色），
 * 商店買的小動物坐在石牆上、風景裝飾（彩虹、花圃）圍著花壇；有老師標記的優秀作品就在右上角掛一顆發光的金星。
 * 全部是 SVG 文字（viewBox -75～75），一座花園一張小圖，縮放時不糊。
 */
import type { GardenMember } from "@homework/contract";

const INK = "#4a3a5a";
const arc = (r: number, a0: number, a1: number) => {
  const p = (a: number) => `${(Math.cos((a * Math.PI) / 180) * r).toFixed(1)} ${(Math.sin((a * Math.PI) / 180) * r).toFixed(1)}`;
  return `M${p(a0)} A${r} ${r} 0 0 1 ${p(a1)}`;
};

/** 作物：依狀態畫一顆（g 已評分＝紅果實、s 已送出＝黃花、d 草稿＝綠芽、r 退回＝橘、n 還沒開始＝土點）。 */
const crop = (code: string, x: number, y: number, r: number) => {
  if (code === "g") return `<circle cx="${x}" cy="${y}" r="${r}" fill="#ff4d6d" stroke="${INK}" stroke-width="1.6"/><circle cx="${x - r * 0.35}" cy="${y - r * 0.35}" r="${r * 0.28}" fill="#fff" opacity=".8"/><path d="M${x} ${y - r}l${r * 0.5} ${-r * 0.5}" stroke="#3f8f3a" stroke-width="2" stroke-linecap="round"/>`;
  if (code === "s") return `<circle cx="${x}" cy="${y}" r="${r}" fill="#ffd23f" stroke="${INK}" stroke-width="1.6"/><circle cx="${x}" cy="${y}" r="${r * 0.42}" fill="#ff9a3d"/>`;
  if (code === "d") return `<path d="M${x} ${y + r * 0.6}V${y - r * 0.2}M${x} ${y} q${-r} ${-r * 0.2} ${-r * 0.8} ${-r * 0.9} M${x} ${y} q${r} ${-r * 0.2} ${r * 0.8} ${-r * 0.9}" fill="none" stroke="#3f9a3a" stroke-width="2.4" stroke-linecap="round"/>`;
  if (code === "r") return `<circle cx="${x}" cy="${y}" r="${r * 0.9}" fill="#ff9a3d" stroke="${INK}" stroke-width="1.6"/><path d="M${x - r * 0.4} ${y - r * 0.4}l${r * 0.8} ${r * 0.8}M${x + r * 0.4} ${y - r * 0.4}l${-r * 0.8} ${r * 0.8}" stroke="#fff" stroke-width="1.6" stroke-linecap="round"/>`;
  return `<circle cx="${x}" cy="${y}" r="${r * 0.5}" fill="#5a3a1a" opacity=".55"/>`;
};

/** 小動物（很小的圖，坐在石牆右下）。 */
const pet = (id: string) => {
  if (id === "pet_cat") return `<g transform="translate(40 38)"><path d="M-7 -4L-5 -13L0 -6M7 -4L5 -13L0 -6" fill="#ff9a3d" stroke="${INK}" stroke-width="1.6" stroke-linejoin="round"/><circle r="8" fill="#ffb347" stroke="${INK}" stroke-width="1.8"/><circle cx="-3" cy="-1" r="1.2" fill="${INK}"/><circle cx="3" cy="-1" r="1.2" fill="${INK}"/><path d="M-2 3q2 2 4 0" fill="none" stroke="${INK}" stroke-width="1.2" stroke-linecap="round"/></g>`;
  if (id === "pet_bunny") return `<g transform="translate(40 38)"><ellipse cx="-4" cy="-12" rx="2.6" ry="7" fill="#fff" stroke="${INK}" stroke-width="1.6"/><ellipse cx="4" cy="-12" rx="2.6" ry="7" fill="#fff" stroke="${INK}" stroke-width="1.6"/><circle r="8" fill="#fff" stroke="${INK}" stroke-width="1.8"/><circle cx="-3" cy="-1" r="1.2" fill="${INK}"/><circle cx="3" cy="-1" r="1.2" fill="${INK}"/><circle cy="3" r="1.4" fill="#ff6f91"/></g>`;
  if (id === "pet_dog") return `<g transform="translate(40 38)"><ellipse cx="-8" cy="-2" rx="3.4" ry="6" fill="#8a5a2b" stroke="${INK}" stroke-width="1.6"/><ellipse cx="8" cy="-2" rx="3.4" ry="6" fill="#8a5a2b" stroke="${INK}" stroke-width="1.6"/><circle r="8" fill="#e8b878" stroke="${INK}" stroke-width="1.8"/><circle cx="-3" cy="-1" r="1.2" fill="${INK}"/><circle cx="3" cy="-1" r="1.2" fill="${INK}"/><ellipse cy="3" rx="2.6" ry="1.8" fill="${INK}"/></g>`;
  return "";
};

/** 一座花園的 SVG（viewBox -75 -75 150 150）。 */
export function gardenSvg(m: GardenMember): string {
  let g = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-75 -75 150 150">`;
  if (m.decos.includes("deco_rainbow")) {
    ["#ff5d5d", "#ffa94d", "#ffe14d", "#6fd36f", "#4da6ff", "#8a6bff"].forEach((c, i) => {
      g += `<path d="${arc(66 - i * 2.6, 200, 340)}" fill="none" stroke="${c}" stroke-width="2.8" stroke-linecap="round" opacity=".9"/>`;
    });
  }
  if (m.mine) g += `<circle r="68" fill="none" stroke="#3d8bf2" stroke-width="4" stroke-dasharray="9 6"/>`;
  g += `<circle r="57" fill="#e8dcc4" stroke="${INK}" stroke-width="3"/><circle r="52" fill="none" stroke="#b9a883" stroke-width="7" stroke-dasharray="11 5"/>`;
  g += `<circle r="45" fill="#8b5a2b" stroke="#5a3a1a" stroke-width="2"/>`;
  if (m.decos.includes("deco_flowers")) {
    for (let i = 0; i < 12; i += 1) {
      const a = (i / 12) * Math.PI * 2;
      g += `<circle cx="${(Math.cos(a) * 55).toFixed(1)}" cy="${(Math.sin(a) * 55).toFixed(1)}" r="3.6" fill="${i % 2 ? "#ff8fb3" : "#fff"}" stroke="${INK}" stroke-width="1.2"/><circle cx="${(Math.cos(a) * 55).toFixed(1)}" cy="${(Math.sin(a) * 55).toFixed(1)}" r="1.2" fill="#ffd23f"/>`;
    }
  }
  // 作物：外圈、內圈、中心依序擺
  const L = m.crops.length;
  const r = L > 18 ? 4.4 : L > 10 ? 5.6 : 7;
  const rings: [number, number][] = [[31, Math.max(6, Math.min(14, Math.floor((2 * Math.PI * 31) / (r * 2.6))))], [17, Math.max(4, Math.min(8, Math.floor((2 * Math.PI * 17) / (r * 2.6))))], [0, 1]];
  let k = 0;
  for (const [rad, cap] of rings) {
    for (let i = 0; i < cap && k < L; i += 1, k += 1) {
      const a = (i / cap) * Math.PI * 2 - Math.PI / 2 + (rad === 17 ? 0.4 : 0);
      g += crop(m.crops[k], Number((Math.cos(a) * rad).toFixed(1)), Number((Math.sin(a) * rad).toFixed(1)), r);
    }
  }
  if (!L) g += `<path d="M-14 6q14 -16 28 0" fill="none" stroke="#6e4521" stroke-width="3" stroke-linecap="round" opacity=".5"/>`;
  if (m.pet) g += pet(m.pet);
  if (m.picks.length) {
    // 優秀作品：右上角一顆發光的金星（光暈＋放射線＋星）；超過一件在星裡寫件數
    g += `<g transform="translate(46 -46)"><circle r="21" fill="#ffe27a" opacity=".55"/><circle r="15" fill="#fff3a8" opacity=".8"/>`;
    for (let i = 0; i < 8; i += 1) g += `<path d="M0 -19L0 -25" stroke="#ffc928" stroke-width="2.6" stroke-linecap="round" transform="rotate(${i * 45})"/>`;
    g += `<path d="M0 -13L4 -4.5L13 -4L6 2.5L8.5 11.5L0 6.5L-8.5 11.5L-6 2.5L-13 -4L-4 -4.5Z" fill="#ffc928" stroke="${INK}" stroke-width="2" stroke-linejoin="round"/>`;
    if (m.picks.length > 1) g += `<circle cx="10" cy="-11" r="6.5" fill="#f0453a" stroke="#fff" stroke-width="1.6"/><text x="10" y="-8" text-anchor="middle" font-size="9" font-weight="900" fill="#fff" font-family="sans-serif">${m.picks.length}</text>`;
    g += `</g>`;
  }
  return g + "</svg>";
}
