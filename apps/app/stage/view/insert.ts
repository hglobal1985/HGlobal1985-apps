/** 穿插在短影音中間的頁：四格（課表與活動、為你推薦）、訪客的邀請頁（promo.ts）。 */
import type { ReelEntry, ReelInsert, Reel } from "../../../../packages/shared/src/stage.ts";
import { icon } from "./icons.ts";
import { promoHtml } from "./promo.ts";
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
  return `<section class="pg fl gd" data-i="${i}" data-id="${esc(g.id)}" style="--i:${i}" aria-label="${esc(g.title)}"><div class="n${Math.min(4, g.cards.length)}">${cards}</div></section>`;
}

export const entryHtml = (e: ReelInsert, i: number): string => (e.kind === "grid" ? gridHtml(e, i) : promoHtml(e.id, i));

export const INSERT_CSS = `
.fl{overflow:hidden}
.sg.in .tr{display:none}
.gd{background:#0b0f0d;display:flex;align-items:center;justify-content:center;padding:calc(58px + var(--hb) + var(--rt) + var(--st)) 12px 14px}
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
.gd>.n1{grid-template:1fr/1fr}.gd>.n2{grid-template:56%/1fr 1fr;align-content:center}.gd>.n3 a:last-child{grid-column:1/3}
.w .gd>div{max-width:900px;grid-template:1fr/repeat(4,1fr)}.w .gd>.n1{max-width:460px;grid-template:1fr/1fr}.w .gd>.n2{max-width:560px}.w .gd>.n3{grid-template:1fr/repeat(3,1fr)}.w .gd>.n3 a:last-child{grid-column:auto}
`;
