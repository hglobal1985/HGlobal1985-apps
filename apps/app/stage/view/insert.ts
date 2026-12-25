/** 穿插在短影音中間的頁：四格（課表與活動、為你推薦）、訪客的「登入，開始長大」。 */
import type { ReelEntry, ReelInsert, Reel } from "../../../../packages/shared/src/stage.ts";
import { icon } from "./icons.ts";
import { esc, url } from "./text.ts";

export const isReel = (e: ReelEntry | undefined): e is Reel => !!e && !("insert" in e);

/** 一格的圖：整張完整顯示、不裁切，後面墊同一張圖的超模糊（杜杜龍 2026-12-22）。 */
const whole = (src: string | null | undefined) => {
  const u = esc(url(src));
  return u ? `<span><img class="b" src="${u}" alt="" loading="lazy" decoding="async"><img src="${u}" alt="" loading="lazy" decoding="async"></span>` : `<span class="no">${icon("play")}</span>`;
};
export function gridHtml(g: ReelInsert & { kind: "grid" }, i: number): string {
  // 頁面上不寫標題和備註小字（杜杜龍 2026-12-22），標題只給看螢幕的輔助工具念。
  const cards = g.cards
    .slice(0, 4)
    .map((c, n) => `<a href="${esc(url(c.href) || "/")}" data-a="card" data-n="${n}" aria-label="${esc(`${c.title} ${c.sub}`)}"><div>${whole(c.image)}${c.image2 ? whole(c.image2) : ""}</div><b>${esc(c.title)}</b><small>${esc(c.sub)}</small></a>`)
    .join("");
  return `<section class="pg fl gd" data-i="${i}" data-id="${esc(g.id)}" style="--i:${i}" aria-label="${esc(g.title)}"><div>${cards}</div></section>`;
}

/** 五顆果實＝登入後才有的功能；功能有增減要同步改，不要再加整行說明文字（杜杜龍 2026-12-22）。 */
export const FRUITS = ["看課程", "按讚", "新課通知", "存照片", "聊天"] as const;
const AT = [[92, 118], [196, 92], [300, 122], [128, 206], [266, 208]] as const;
const COLOR = ["#F5C842", "#E4572E", "#8E5BD0", "#2E86DE", "#F08A24"] as const;
export function promoHtml(id: string, i: number): string {
  const fruit = FRUITS.map((t, n) => `<g class="fr" style="--n:${n}" transform="translate(${AT[n]![0]} ${AT[n]![1]})"><g><path d="M0-34q2-9 11-11" stroke="#3E7A3A" stroke-width="4" fill="none" stroke-linecap="round"/><circle r="37" fill="${COLOR[n]}"/><circle r="37" fill="none" stroke="#fff" stroke-opacity=".55" stroke-width="3"/><text y="6" text-anchor="middle" font-size="${t.length > 3 ? 15.5 : 18}" font-weight="800" fill="${n === 0 ? "#1F1A00" : "#fff"}">${t}</text></g></g>`).join("");
  return `<section class="pg fl pm" data-i="${i}" data-id="${esc(id)}" style="--i:${i}" aria-label="登入，開始長大"><b>登入，開始長大</b>
<svg viewBox="0 0 390 430" aria-hidden="true"><circle cx="330" cy="38" r="24" fill="#FFE08A"/><path d="M-60 372q120-58 260-30t260-16v110H-60z" fill="#A9D59A"/><path d="M-60 398q150-34 300-12t220-8v60H-60z" fill="#7FBF73"/><path d="M186 392q6-80-4-158h30q-10 76 0 158z" fill="#8A6A4B"/><path d="M190 262q-46-14-64-48M206 250q44-12 60-42" stroke="#8A6A4B" stroke-width="11" fill="none" stroke-linecap="round"/><g fill="#4E9F5B"><circle cx="118" cy="152" r="76"/><circle cx="274" cy="152" r="76"/><circle cx="196" cy="104" r="86"/><circle cx="196" cy="188" r="74"/></g><g fill="#6DB973" opacity=".75"><circle cx="104" cy="128" r="42"/><circle cx="178" cy="66" r="44"/><circle cx="284" cy="124" r="40"/></g>${fruit}<g class="wa"><circle cx="84" cy="330" r="13" fill="#FFD9B8"/><path d="M71 327q2-16 14-16t13 14q-14-6-27 2z" fill="#3A2A20"/><path d="M70 346h28l5 40H65z" fill="#0C603C"/><path d="M96 352l24 8" stroke="#FFD9B8" stroke-width="7" stroke-linecap="round"/><path d="M116 350h24v18h-24zM140 354l18-8" fill="#2E86DE" stroke="#2E86DE" stroke-width="4"/><g class="dr" fill="#7CC4F5"><circle cx="164" cy="354" r="3"/><circle cx="170" cy="366" r="3"/><circle cx="166" cy="380" r="3"/></g></g></svg>
<button type="button" data-a="login">免費登入</button><small>往上滑繼續看</small></section>`;
}
export const entryHtml = (e: ReelInsert, i: number): string => (e.kind === "grid" ? gridHtml(e, i) : promoHtml(e.id, i));

export const INSERT_CSS = `
.fl{overflow:hidden}
.gd{background:#0b0f0d;display:flex;align-items:center;justify-content:center;padding:calc(58px + var(--st)) 12px 14px}
.gd>div{width:100%;max-width:560px;height:100%;display:grid;grid-template:1fr 1fr/1fr 1fr;gap:10px}
.gd a{min-width:0;min-height:0;display:flex;flex-direction:column;border-radius:14px;overflow:hidden;background:#1b211e;transition:transform .18s cubic-bezier(.3,1.6,.5,1)}
.gd a:active{transform:scale(.97)}
.gd a>div{flex:1;min-height:0;display:flex;flex-direction:column;gap:2px}
.gd span{position:relative;flex:1;min-height:0;overflow:hidden;background:#2a302d;display:block}
.gd img{position:absolute;inset:0;width:100%;height:100%;object-fit:contain}
.gd img.b{object-fit:cover;filter:blur(18px) brightness(.7);transform:scale(1.2)}
.gd .no{display:grid;place-items:center;color:#fff6}.gd .no svg{width:40px;height:40px}
.gd b,.gd small{display:block;padding:0 9px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.gd b{font-size:calc(14px*var(--fs));margin-top:6px}.gd small{font-size:calc(12px*var(--fs));opacity:.72;margin-bottom:7px}
.w .gd>div{max-width:900px;grid-template:1fr/repeat(4,1fr)}
.pm{background:linear-gradient(#BFE3F5,#EAF6EC 62%,#7FBF73 62%);color:#0C603C;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:10px;padding:calc(52px + var(--st)) 16px 18px;text-align:center}
.pm>b{font-size:calc(27px*var(--fs));font-weight:800}
.pm>svg{flex:0 1 auto;min-height:0;width:100%;max-width:520px;height:auto;max-height:66%;overflow:visible}
.pm button{height:52px;min-width:210px;border-radius:14px;background:#0C603C;color:#fff;font-size:calc(19px*var(--fs));font-weight:800;text-align:center;box-shadow:0 5px 14px #0C603C55}
.pm small{font-size:calc(14px*var(--fs));font-weight:700;color:#0C603C}
.pm .fr>g{transform:scale(0);transform-box:fill-box;transform-origin:50% 50%}
.pm.cu .fr>g{transform:none;transition:transform .5s cubic-bezier(.3,1.7,.5,1) calc(.25s + var(--n)*.28s)}
.pm.cu .dr{animation:dr .8s linear infinite}@keyframes dr{from{transform:translateY(-5px);opacity:1}to{transform:translateY(9px);opacity:0}}
.w .pm{padding:20px}.w .pm>svg{max-height:62%}
@media(prefers-reduced-motion:reduce){.pm .fr>g{transform:none!important;transition:none!important}}
`;
