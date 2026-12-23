import { archPath, DOOR } from "./door";
import type { Garden, Put } from "./gardens";
import { makePlants, mix, n1, seeded } from "./plants";

/** 引導頁的整張畫面（字串 svg）。畫布 360×380，門在正中間；左右多畫很多，平板、電腦、橫放時會自動露出來。 */
export function sceneSvg(g: Garden, dark: boolean): { scene: string; strip: string; ground: string; door: [string, string, string] } {
  const k = makePlants(dark);
  const rnd = seeded(g.seed);
  const id = (s: string) => `og-${s}`;
  let order = 0;
  // 花草依序從土裡長出來；手機看得到的範圍才隨風搖，其他的不動（省電、舊手機也順）。
  const put: Put = (x, y, s, body, sway = true) => {
    const grow = n1(0.1 + (order++ % 14) * 0.07);
    const swing = sway && x > -40 && x < 420 ? ` class="og-sw" style="animation-delay:-${n1(rnd() * 4)}s"` : "";
    return `<g transform="translate(${n1(x)} ${n1(y)}) scale(${n1(s * 10) / 10})"><g class="og-gr" style="animation-delay:${grow}s"><g${swing}>${body}</g></g></g>`;
  };
  const { x: X, base: B, half: HW, spring: SP } = DOOR;
  const path = k.W(g.path);

  const stars = Array.from({ length: 70 }, () => `<circle${rnd() < 0.35 ? ` class="og-tw" style="animation-delay:-${n1(rnd() * 4)}s"` : ""} cx="${n1(-330 + rnd() * 1020)}" cy="${n1(-20 + rnd() * 215)}" r="${n1(0.7 + rnd() * 1.3)}" fill="#FFF3C9"/>`).join("");
  const sun = `<g class="og-ray" style="transform-origin:306px 62px">${Array.from({ length: 12 }, (_, i) => `<path d="M302 62L306 8L310 62Z" fill="#FFE08A" opacity=".55" transform="rotate(${i * 30} 306 62)"/>`).join("")}</g><circle cx="306" cy="62" r="25" fill="#FFD25E"/><circle cx="306" cy="62" r="19" fill="#FFE08A"/>`;
  const moon = `<circle cx="306" cy="58" r="40" fill="#FFE9A8" opacity=".12"/><path d="M302 32A27 27 0 1 0 330 71A24 24 0 0 1 302 32Z" fill="#FFE9A8"/>`;
  const cloud = (x: number, y: number, s: number, d: number) => `<g transform="translate(${x} ${y}) scale(${s})"><g class="og-cl" style="animation-delay:-${d}s" fill="${dark ? "#2C5560" : "#fff"}" opacity="${dark ? 0.5 : 0.92}"><ellipse rx="38" ry="13"/><circle cx="-14" cy="-9" r="14"/><circle cx="10" cy="-13" r="18"/></g></g>`;
  const bird = (x: number, y: number, d: number) => `<g transform="translate(${x} ${y})"><path class="og-cl" style="animation-delay:-${d}s" d="M-9-4Q-4-8 0 0Q4-8 9-4" fill="none" stroke="#5B7468" stroke-width="2" stroke-linecap="round"/></g>`;
  const hill = (y: number, a: number, c: string) => `<path d="M-620 ${y}${`q40 ${-a} 80 0t80 0`.repeat(10)}V3000H-620Z" fill="${c}"/>`;

  // 拱門爬藤：沿著門框一路長葉子，隔幾片開一朵花。
  const w = HW + 12;
  const pts: [number, number][] = [];
  for (let y = B - 8; y > SP; y -= 13) pts.push([X - w, y]);
  for (let a = 180; a <= 360; a += 11) pts.push([X + Math.cos((a * Math.PI) / 180) * w, SP + Math.sin((a * Math.PI) / 180) * w]);
  for (let y = SP + 10; y < B; y += 13) pts.push([X + w, y]);
  const vineLeaves = pts
    .map(([x, y], i) => {
      const a = rnd() * 360;
      return [0, 130, 235].map((t) => `<path d="M0 0C5-4 6-11 0-16C-6-11-5-4 0 0Z" fill="${[k.g1, k.g2, k.g3][(i + t) % 3]}" transform="translate(${n1(x)} ${n1(y)}) rotate(${n1(a + t)})"/>`).join("");
    })
    .join("");
  const vineFlowers = pts
    .map(([x, y], i) => {
      if (i % g.vine.step !== 1) return "";
      const c = g.vine.colors[i % g.vine.colors.length]!;
      const flower = g.vine.kind === "rose" ? k.rose(c, 7.2 + rnd() * 2) : `${k.petals(c, 5, 3.4, 4.6, 4.4)}<circle r="2.6" fill="${k.F("#F5C842")}"/>`;
      return `<g transform="translate(${n1(x + rnd() * 6 - 3)} ${n1(y + rnd() * 6 - 3)})"><g class="og-gr" style="animation-delay:${n1(0.5 + i * 0.03)}s">${flower}</g></g>`;
    })
    .join("");
  const vine = `<path d="M${pts.map((p) => `${n1(p[0])} ${n1(p[1])}`).join("L")}" fill="none" stroke="${k.g4}" stroke-width="3"/>${vineLeaves}${vineFlowers}`;

  // 門裡：暖光、翻開的書、慢慢長大的小樹苗（和 App 圖示同一株）。
  const leaf = "M0 0C-4-26-34-40-62-34C-54-8-28 6 0 0Z";
  const inside = `<path d="${archPath(HW)}" fill="url(#${id("in")})"/><g clip-path="url(#${id("cp")})"><g class="og-ray" style="transform-origin:180px 270px">${[-60, -40, -20, 0, 20, 40, 60].map((a) => `<path d="M180 270L168 90H192Z" fill="#fff" opacity=".45" transform="rotate(${a} 180 270)"/>`).join("")}</g>
<g transform="translate(180 306) scale(.72)"><g class="og-spr"><path d="M0-8C0-40-2-62 0-92" stroke="#3F9A4E" stroke-width="7" stroke-linecap="round" fill="none"/><g transform="translate(0 -80)"><g class="og-sw"><path d="${leaf}" fill="url(#${id("lf")})"/></g><g transform="scale(-1.12 1.12)"><g class="og-sw"><path d="${leaf}" fill="#5DB34E"/><path d="M-4-2C-22-10-38-20-54-30" stroke="#E9F7C8" stroke-width="2" fill="none" opacity=".7"/></g></g></g></g><path d="M0 2C-24-18-54-22-78-14V-2C-52-10-24-4 0 14C24-4 52-10 78-2V-14C54-22 24-18 0 2Z" fill="#D9A62B"/><path d="M0-2C-24-22-54-26-76-20V-8C-52-14-24-10 0 8C24-10 52-14 76-8V-20C54-26 24-22 0-2Z" fill="#FFFDF4"/></g></g>`;

  const falling = Array.from({ length: 9 }, (_, i) => `<g transform="translate(${n1(-40 + rnd() * 440)} 20)"><path class="og-pt" style="animation-delay:-${n1(i * 1.2)}s;animation-duration:${n1(8 + rnd() * 4)}s" d="M0 0C5-7 12-4 10 3C8 8 2 8 0 0Z" fill="${k.F(g.petals[i % g.petals.length]!)}"/></g>`).join("");
  const fireflies = Array.from({ length: 22 }, () => `<circle class="og-ff" style="animation-delay:-${n1(rnd() * 6)}s;animation-duration:${n1(4 + rnd() * 3)}s" cx="${n1(-60 + rnd() * 480)}" cy="${n1(150 + rnd() * 230)}" r="${n1(1.6 + rnd() * 1.3)}" fill="#FFE36E"/>`).join("");
  const butterfly = (c: string, route: string, dur: number, d: number) =>
    `<g><g class="og-fl"><path d="M0 0C-4-12-15-13-14-4C-13 2-5 3 0 0C-7 3-10 10-5 11C-1 11 0 5 0 0Z" fill="${c}"/><path d="M0 0C4-12 15-13 14-4C13 2 5 3 0 0C7 3 10 10 5 11C1 11 0 5 0 0Z" fill="${mix(c, "#ffffff", 0.2)}"/><path d="M0-6V8" stroke="#3D3A33" stroke-width="1.8" stroke-linecap="round"/></g><animateMotion dur="${dur}s" begin="-${d}s" repeatCount="indefinite" path="${route}"/></g>`;
  const life = dark
    ? fireflies
    : butterfly("#F08A5D", "M60 210C90 150 150 190 120 120S230 60 260 130S300 230 230 250S60 280 60 210", 17, 2) + butterfly("#7FA8E0", "M300 250C340 200 280 160 310 120S220 90 210 150S260 280 300 250", 14, 6) + butterfly("#F2C94C", "M20 270C60 230 30 180 80 160S130 260 90 290S0 300 20 270", 15, 9);

  const stop = (o: number, c: string, a = 1) => `<stop offset="${o}" stop-color="${c}" stop-opacity="${a}"/>`;
  const defs = `<defs><radialGradient id="${id("in")}" cx=".5" cy=".6" r=".7">${stop(0, "#FFFBE6")}${stop(0.6, "#FFE7A0")}${stop(1, dark ? "#F2B544" : "#FFD36B")}</radialGradient><radialGradient id="${id("gl")}">${stop(0, "#FFD873", 0.36)}${stop(1, "#FFD873", 0)}</radialGradient><linearGradient id="${id("pa")}" gradientUnits="userSpaceOnUse" x1="0" x2="0" y1="318" y2="392">${stop(0, path)}${stop(0.45, path)}${stop(1, path, 0)}</linearGradient><linearGradient id="${id("sp")}" x2="0" y2="1">${stop(0, "#FFEFB8", 0.95)}${stop(1, "#FFE9A8", 0)}</linearGradient><linearGradient id="${id("lf")}">${stop(0, "#D9E84A")}${stop(1, "#3F9A4E")}</linearGradient><clipPath id="${id("cp")}"><path d="${archPath(HW)}"/></clipPath></defs>`;

  const scene = `${defs}${dark ? stars + moon : sun}${cloud(60, 64, 0.9, 0)}${cloud(-150, 40, 1.2, 4)}${cloud(500, 90, 1.1, 2)}${dark ? "" : bird(110, 96, 1) + bird(130, 86, 3) + bird(238, 34, 5)}
${hill(236, 30, k.H(g.hills[0]))}${g.far(k, put)}${hill(272, -20, k.H(g.hills[1]))}${g.mid(k, put)}${hill(306, 10, k.H(g.hills[2]))}${g.back(k, put)}
${dark ? `<ellipse cx="${X}" cy="226" rx="190" ry="180" fill="url(#${id("gl")})"/>` : ""}<path d="${archPath(HW + 15)}" fill="${k.W(g.frame)}"/><path d="${archPath(HW + 10)}" fill="none" stroke="${k.W(mix(g.frame, "#ffffff", 0.25))}" stroke-width="2"/>${inside}
<path d="M${X - HW} ${B}H${X + HW}L${X + 106} 392H${X - 106}Z" fill="url(#${id("pa")})"/><path class="og-spill" d="M${X - HW} ${B}H${X + HW}L${X + 128} 392H${X - 128}Z" fill="url(#${id("sp")})"/>${vine}<g data-doors=""></g>${g.front(k, put)}${falling}${life}`;
  return {
    scene,
    strip: g.strip(k, put),
    ground: k.H(g.hills[2]),
    door: [k.W(g.door), k.W(mix(g.door, "#10301f", 0.22)), k.W(mix(g.door, "#ffffff", 0.2))],
  };
}
