/**
 * 訪客的邀請頁「登入，開始長大」（杜杜龍 2026-12-22 從五款設計圖選的）：小人澆水，樹上一顆一顆長出五顆果實。
 * 每顆果實＝登入後才有的功能，只放真的有的，不要再加整行說明文字；功能有增減要同步改 FRUITS。
 * 樹本身是一張圖（tree.ts，打包時把 __TREE__ 換成檔名），這裡只有會動的果實、水滴、雲。
 * 大小：整個畫面的 1 單位＝--s，照寬和高都放得下的最大比例；山丘永遠鋪滿寬度、貼著底部。
 */
import { icon } from "./icons.ts";
import { SPOTS } from "./tree.ts";
import { esc } from "./text.ts";

const own = (d: string) => `<svg viewBox="0 0 512 512" fill="currentColor" aria-hidden="true"><path d="${d}"/></svg>`;
const BELL = own("M242 40Q247 39 256 38Q264 38 269 40Q300 48 313 80L315 87L326 92Q343 100 355 111Q391 141 399 198Q399 205 400 232Q401 269 406 288Q412 313 438 345Q447 357 448 370Q448 378 445 384Q438 399 422 404Q418 406 256 406H94L89 404Q74 398 67 384Q64 378 64 370Q65 357 74 345Q100 313 106 288Q111 270 112 232Q113 194 118 176Q132 119 186 92L197 87L199 80Q212 48 242 40ZM187 439Q188 438 256 438Q324 438 325 439Q328 442 323 449Q306 475 275 484Q256 488 237 484Q206 475 189 449Q184 442 187 439Z");
const CLOUD = own("M239 55Q260 52 282 56Q329 64 363 95Q397 126 410 174Q413 185 415 187Q418 192 431 196Q483 210 503 250Q523 291 502 334Q481 377 423 388Q413 389 343 390H272V423Q272 457 271 460Q267 470 256 470Q245 470 241 460Q240 457 240 423V390H185Q135 390 120 389Q104 388 88 382Q66 375 48 362Q-2 324 0 263Q1 230 19 203Q23 197 34 186Q44 176 51 171Q73 157 101 150Q112 147 114 145Q117 143 122 133Q140 100 170 80Q201 59 239 55ZM262 183Q259 182 256 182Q253 182 250 183Q246 185 212 219Q179 253 178 255Q175 263 179 270Q182 275 188 277Q194 279 199 276Q202 275 221 256L240 237V313V390H256H272V313V237L291 256Q310 275 313 276Q318 279 324 277Q331 275 333 270Q337 263 334 255Q333 253 300 219Q266 185 262 183Z");
/** 果實：名稱、顏色、圖示；位置在 tree.ts 的 SPOTS。 */
const FRUITS = [["看課程", "#F2545B", icon("play")], ["按讚", "#E07F0C", icon("like")], ["新課通知", "#8E5BD0", BELL], ["存照片", "#2F80ED", CLOUD], ["聊天", "#E23D88", icon("chat")]] as const;

export function promoHtml(id: string, i: number): string {
  const fruits = FRUITS.map(([t, c, pic], n) => {
    const [x, y, r] = SPOTS[n]!;
    return `<i style="--n:${n};--x:${x};--y:${y - 158};--r:${r};--l:${t.length > 3 ? 0.37 : 0.42}"><b style="background:${c}">${pic}<span>${t}</span></b></i>`;
  }).join("");
  return `<section class="pg fl pm" data-i="${i}" data-id="${esc(id)}" style="--i:${i}" aria-label="登入，開始長大"><u></u><svg class="cl" viewBox="24 162 90 36" aria-hidden="true"><path d="M28 196q4-24 28-20q12-22 34-8q24-2 22 28z" fill="#fff" opacity=".9"/></svg><svg class="hl" viewBox="0 500 390 200" preserveAspectRatio="none" aria-hidden="true"><path d="M0 560Q110 500 215 545T390 525V700H0Z" fill="#7CC576"/><path d="M0 600Q130 545 250 590T390 575V700H0Z" fill="#3E9B57"/></svg><div class="tr2"><s></s><s></s><s></s>${fruits}</div><h2>登入，開始長大</h2><div class="go2"><button type="button" data-a="login" aria-label="免費登入或註冊">免費登入<svg viewBox="0 0 512 512" aria-hidden="true"><path d="M268 112l144 144-144 144M392 256H100" fill="none" stroke="currentColor" stroke-width="48" stroke-linecap="round" stroke-linejoin="round"/></svg></button><small><svg viewBox="0 0 512 512" aria-hidden="true"><path d="M112 328l144-144 144 144" fill="none" stroke="currentColor" stroke-width="56" stroke-linecap="round" stroke-linejoin="round"/></svg>往上滑繼續看</small></div></section>`;
}

export const PROMO_CSS = `
.pm{--cx:50%;--k:min(var(--tx,1),1.18);--bh:calc(54px*var(--k));--ft2:calc(var(--bh) + 46px);--s:max(.5px,min(100*var(--cw)/390,(100*var(--ch) - var(--st) - var(--hb) - var(--rt) - 100px - .6*var(--ft2))/488,1.7px));--hh:calc(var(--ft2) + 96*var(--s));--t0:calc(100*var(--ch) - .6*var(--hh) - 430*var(--s));--tk:min(1.45px,max(.85px,var(--s)));background:linear-gradient(#BFE8F7,#EAF7E1 70%);color:#14532D;text-align:center}
.pm>*{position:absolute}
.pm u{left:calc(var(--cx) + 101*var(--s));top:calc(var(--t0) + 12*var(--s));width:calc(84*var(--s));height:calc(84*var(--s));border-radius:50%;background:#FFD75E;box-shadow:0 0 0 calc(18*var(--s)) #FFD75E47}
.pm .cl{left:calc(var(--cx) - 171*var(--s));top:calc(var(--t0) + 2*var(--s));width:calc(90*var(--s));height:calc(36*var(--s))}
.pm .hl{left:0;bottom:0;width:100%;height:var(--hh)}
.tr2{left:calc(var(--cx) - 195*var(--s));top:var(--t0);width:calc(390*var(--s));height:calc(442*var(--s));background:url(__TREE__) 0 0/100% 100% no-repeat}
.tr2>*{position:absolute}
.tr2 s{left:calc(181*var(--s));top:calc(372*var(--s));width:calc(6*var(--s));height:calc(8*var(--s));border-radius:calc(4*var(--s));background:#2F9BEF;opacity:0}
.tr2 s+s{left:calc(187*var(--s));animation-delay:-.4s!important}.tr2 s+s+s{left:calc(184*var(--s));animation-delay:-.8s!important}
.tr2 i{--R:calc(var(--r)*var(--s)*(1 + (var(--k) - 1)*.78));left:calc(var(--x)*var(--s) - var(--R));top:calc(var(--y)*var(--s) - var(--R));width:calc(2*var(--R));height:calc(2*var(--R));transform-origin:50% calc(-22*var(--s))}
.tr2 b{position:absolute;inset:0;border-radius:50%;color:#fff;display:flex;flex-direction:column;align-items:center;justify-content:center;transform-origin:50% calc(-22*var(--s))}
.tr2 b:before{content:"";position:absolute;left:18%;top:13%;width:25%;height:12%;border-radius:50%;background:#ffffff80;transform:rotate(-32deg)}
.tr2 svg{width:calc(.76*var(--R));height:calc(.76*var(--R));margin-top:5%}
.tr2 span{font-weight:700;font-size:calc(var(--l)*var(--R));line-height:calc(.54*var(--R));white-space:nowrap}
.pm h2{margin:0;left:0;right:0;top:max(calc(var(--st) + var(--hb) + var(--rt) + 54px),calc((var(--st) + var(--hb) + var(--rt) + 54px + var(--t0) - 58*var(--tk))/2));font-size:calc(34*var(--tk)*var(--k));line-height:1.3;font-weight:900}
.go2{left:0;right:0;bottom:10px;color:#fff;font-weight:700}
.go2 button{width:76%;max-width:380px;height:var(--bh);border-radius:var(--bh);background:var(--m);font-size:calc(21px*var(--k));font-weight:900;display:flex;align-items:center;justify-content:center;gap:8px;margin:0 auto;transition:transform .18s cubic-bezier(.3,1.6,.5,1)}
.go2 button:active{transform:scale(.96)}
.go2 button svg{width:calc(22px*var(--k));height:calc(22px*var(--k))}
.go2 small{display:flex;align-items:center;justify-content:center;gap:4px;margin-top:6px;font-size:calc(13px*var(--k));line-height:18px}
.go2 small svg{width:16px;height:16px}
@media(max-height:480px) and (min-width:560px){.pm{--cx:72%;--s:max(.5px,(100*var(--ch) - var(--st) - 24px)/500);--t0:calc(100*var(--ch) - 442*var(--s))}.pm .hl{height:38%}.pm h2{right:50%;top:26%}.go2{right:50%;bottom:12%}}
@media(prefers-reduced-motion:no-preference){
.tr2 b{transform:scale(0)}
.pm.cu .tr2 b{transform:none;transition:transform .62s cubic-bezier(.3,1.75,.5,1) calc(var(--n)*.14s + .12s)}
.pm.cu .tr2 i{animation:sway 1.8s ease-in-out calc(var(--n)*-.72s) infinite alternate}@keyframes sway{from{transform:rotate(-4deg)}to{transform:rotate(4deg)}}
.pm.cu .cl{animation:clo 1.8s ease-in-out infinite alternate}@keyframes clo{from{transform:translateX(-5px)}to{transform:translateX(5px)}}
.pm.cu .tr2 s{animation:drp 1.2s linear infinite}@keyframes drp{0%{transform:none;opacity:1}84%{opacity:1}85%,100%{transform:translateY(calc(52*var(--s)));opacity:0}}
}
.sg.lt .tb{color:#14532D;text-shadow:none}.sg.lt .tb .on:after{background:#14532D}
`;
