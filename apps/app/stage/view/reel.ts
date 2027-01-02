/** 一支短影音的畫面。伺服器先畫的第一支、手機自己畫的下一支，都是這一支函式產生的同一段網頁碼。 */
import { BELL, bellWord } from "../../../../packages/shared/src/title-block.ts";
import type { Reel } from "../../../../packages/shared/src/stage.ts";
import { icon } from "./icons.ts";
import { countLine, cssUrl, esc, lengthOf, likedBy, nText, titleOf, url } from "./text.ts";

/** 不知道比例的先當橫式 16:9（YouTube 幾乎都是）。太誇張的數字不採用。 */
export const ratioOf = (r: Pick<Reel, "ratio">): number => (r.ratio && r.ratio > 0.3 && r.ratio < 4 ? Math.round(r.ratio * 1e4) / 1e4 : 1.7778);
/** 影片框的樣式：放在每一頁和播放器上，兩邊套同一個公式（css.ts 的 .fx）。 */
export const frameAttr = (r: Pick<Reel, "ratio">, i: number): string => `style="--i:${i};--r:${ratioOf(r)}"`;
export const isTall = (r: Pick<Reel, "ratio">): boolean => ratioOf(r) < 1;

const side = (act: string, name: string, label: string, aria: string, on = false) => `<button type="button" data-a="${act}" class="${on ? "on" : ""}" aria-label="${esc(aria)}"${act === "like" ? ` aria-pressed="${on}"` : ""}><i>${icon(name)}</i><span>${label}</span></button>`;

export const likeAria = (r: Pick<Reel, "liked" | "likes">) => (r.liked ? `已按讚（${r.likes}），按一下收回` : `按讚（${r.likes}）`);
export const subAria = (r: Pick<Reel, "owner">) => (r.owner.subscribed ? `已訂閱${r.owner.name}，再按一下取消` : `訂閱${r.owner.name}`);

function avatar(r: Reel): string {
  const src = url(r.owner.image);
  return `<span class="av">${src ? `<img src="${esc(src)}" alt="" decoding="async">` : esc([...r.owner.name.trim()][0] ?? "寰")}</span>`;
}
/** 直式影片縮小以後的樣子：工具列最上面的小頭像（按了資訊回來）＋加號（按了直接訂閱；訂閱過的沒有加號）。平常藏著，run/tuck.ts 決定什麼時候換。 */
const small = (r: Reel): string => `<div class="me"><button type="button" data-a="info" aria-label="${esc(`看這支影片的資訊：${r.owner.name}`)}">${avatar(r)}</button><button type="button" class="ad${r.owner.subscribed ? " on" : ""}" data-a="sub" aria-pressed="${r.owner.subscribed}" aria-label="${esc(subAria(r))}"></button></div>`;
/** 誰說讚：最多三個小頭像疊在一起。 */
export function likersHtml(r: Reel): string {
  const t = likedBy(r);
  if (!t) return "";
  const heads = r.likers.slice(0, 3).map((p) => (url(p.avatar) ? `<i><img data-img="face" src="${esc(url(p.avatar))}" alt="" loading="lazy" decoding="async"></i>` : `<i>${esc([...p.name][0] ?? "")}</i>`));
  return `${heads.join("")}<span>${esc(t)}</span>`;
}
const fullText = (r: Reel) => (r.target.kind === "clip" ? "看這個系列" : r.target.kind === "file" ? "看這支影片" : "看完整版");

/** 封面那一層：先墊極小的預覽圖，再疊真的封面。first＝第一支，瀏覽器要最先抓它。 */
export function posterHtml(r: Reel, first: boolean): string {
  const src = url(r.poster);
  const back = r.tiny ? ` style="background-image:${esc(cssUrl(r.tiny))}"` : "";
  return `<div class="ps"${back}>${src ? `<img src="${esc(src)}" alt="" decoding="async"${first ? ' fetchpriority="high" elementtiming="poster"' : ""}>` : ""}</div>`;
}

/** 一整頁。i＝第幾頁（決定它在哪個高度）。 */
export function reelHtml(r: Reel, i: number, first = false): string {
  const line = r.desc.replace(/\s+/g, " ").trim() || r.who.trim();
  const likers = likersHtml(r);
  return `<section class="pg fx${isTall(r) ? " v" : ""}" data-i="${i}" data-id="${esc(r.id)}" ${frameAttr(r, i)} aria-label="${esc(titleOf(r))}">${posterHtml(r, first)}<div class="vl"></div><div class="cp" aria-hidden="true"><span></span></div>
<div class="sd">${small(r)}${side("like", "like", nText(r.likes), likeAria(r), r.liked)}${side("comments", "talk", nText(r.comments), `留言（${r.comments}）`)}${side("save", "save", "收藏", "收藏")}${side("share", "share", "分享", "分享")}</div>
<div class="tx"><div class="ow"><button type="button" data-a="owner" aria-label="${esc(r.owner.name)}">${avatar(r)}</button><div class="nm"><b>${esc(r.owner.name)}</b><small>${countLine(r)}</small></div><button type="button" class="sb${r.owner.subscribed ? " on" : ""}" data-a="sub" aria-pressed="${r.owner.subscribed}" aria-label="${esc(subAria(r))}">${icon(BELL.off)}${icon(BELL.on)}<small>${bellWord(r.owner.subscribed)}</small></button></div>
<button type="button" class="ti" data-a="desc" aria-label="${esc(`看說明：${r.title}`)}">${r.nas ? `<em class="nas" title="來自 NAS">${icon("nas")}</em>` : ""}<b>${esc(titleOf(r))}</b>${line ? `<br><span>${esc(line)}</span>` : ""}</button>
<button type="button" class="lk" data-a="likers"${likers ? "" : " hidden"}>${likers}</button>
<a class="fu" data-a="full" href="${esc(url(r.href) || "/")}">${icon("play")}${fullText(r)}<i></i></a></div></section>`;
}

/**
 * 播放器的外框。第一支由伺服器直接寫進網頁：小程式還沒開始跑，瀏覽器就已經在抓影片了。
 * YouTube：一律靜音自動播（瀏覽器才准）；上下多出來的部分由外框裁掉，看不到它的標題和標誌。
 */
export function youtubeSrc(id: string, start: number, origin: string): string {
  return `https://www.youtube-nocookie.com/embed/${encodeURIComponent(id)}?enablejsapi=1&autoplay=1&mute=1&playsinline=1&controls=0&rel=0&modestbranding=1&iv_load_policy=3&disablekb=1&fs=0&start=${Math.floor(start)}&origin=${encodeURIComponent(origin)}`;
}
export const IFRAME_ATTRS = 'title="短影音" allow="autoplay; encrypted-media; picture-in-picture" referrerpolicy="strict-origin-when-cross-origin" tabindex="-1" aria-hidden="true"';
export const VIDEO_ATTRS = 'muted playsinline webkit-playsinline preload="auto" disablepictureinpicture disableremoteplayback x-webkit-airplay="deny" controlslist="nodownload noremoteplayback nofullscreen" tabindex="-1" aria-hidden="true"';

export function playerHtml(r: Reel, i: number, origin: string, ios: boolean): string {
  const s = r.source;
  let inner = "";
  if (s.type === "yt") inner = `<iframe src="${esc(youtubeSrc(s.id, r.start, origin))}" ${IFRAME_ATTRS}></iframe>`;
  else if (s.type === "mp4") inner = `<video ${VIDEO_ATTRS} autoplay src="${esc(url(s.url))}"></video>`;
  // 串流：iPhone 自己會播，直接寫網址；其他要等播放程式（hls.js），由小程式接上。
  else inner = `<video ${VIDEO_ATTRS}${ios ? ` autoplay src="${esc(url(s.url))}"` : ""}></video>`;
  return `<div class="pl fx cu${isTall(r) ? " v" : ""}" data-k="${s.type === "yt" ? "yt" : "video"}" ${frameAttr(r, i)}>${inner}</div>`;
}

/** 「看完整版」旁邊的剩餘秒數。 */
export const leftText = (r: Reel, sec: number): string => `${Math.max(0, Math.ceil(lengthOf(r) - sec))} 秒`;
