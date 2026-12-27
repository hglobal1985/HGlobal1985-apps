/**
 * 短影音頁（打開網站看到的第一頁）：伺服器直接把第一支畫好送出去。
 *
 * 為什麼快：網頁本身就有樣式、第一支的畫面、播放器和舞台程式，不等任何檔案；封面和影片在網頁還沒收完時就開始下載；
 * App 的大檔案等第一支真的播了才在背後載入（舞台的 run/boot.ts）。目標與成績見 docs/new/09-速度.md。
 *
 * 分四段送：開頭（樣式，每個人都一樣）一收到請求就送；接著是第一支、舞台的程式、資料。
 * 第一支排在程式前面，封面和影片才能早點開始抓（早 0.2 秒）；資料查太久時程式先送（index.ts 的 inParts）。
 */
import type { ReelFeed } from "../../../../packages/shared/src/stage.ts";
import type { StageBoot } from "../../../app/stage/run/boot.ts";
import { isReel } from "../../../app/stage/view/insert.ts";
import { ROW_BOOT, stageHtml } from "../../../app/stage/view/stage.ts";
import { esc, url } from "../../../app/stage/view/text.ts";
import { type Fest, NO_FEST } from "./fest.ts";
import { bootBlock, headHtml } from "./head.ts";
import { pageFiles, type BootData, type Meta, type ShellAssets, type Who } from "./types.ts";

export type ReelPage = {
  /** 第一批（建議 6～8 支，前幾支帶 tiny）；null＝讀不到，由舞台自己再抓。 */
  feed: ReelFeed | null;
  who: Who;
  boot: BootData;
  assets: ShellAssets;
  meta: Meta;
  /** 這個請求的瀏覽器識別字串：蘋果手機的串流可以直接寫網址。 */
  ua: string;
  /** 分享網址打不開的原因（密碼不對、影片下架）；寫在 feed.lost 也可以。 */
  lost?: string;
  /** 聊天的未讀數。 */
  unread?: number;
  fest?: Fest;
};
export const isApple = (ua: string): boolean => /iPhone|iPad|iPod/.test(ua);

/** 幾乎每個人前三支裡都有 YouTube：還不知道第一支是誰，就先跟放封面、放影片的兩台連好線。 */
const YOUTUBE = '<link rel="preconnect" href="https://i.ytimg.com"><link rel="preconnect" href="https://www.youtube-nocookie.com">';
/** 第一支要最先抓的：封面最優先；影片那一頭先連線。 */
function hints(feed: ReelFeed | null): string {
  const r = feed?.items[0];
  if (feed?.lost || !isReel(r)) return "";
  const poster = url(r.poster);
  const img = poster ? `<link rel="preload" as="image" fetchpriority="high" href="${esc(poster)}">` : "";
  if (r.source.type === "yt") return `${img}<link rel="preconnect" href="https://www.google.com" crossorigin>`;
  const host = /^https?:\/\/[^/]+/.exec(r.source.url)?.[0];
  return host ? `${img}<link rel="preconnect" href="${esc(host)}" crossorigin>` : img;
}

export const reelTop = ({ meta, assets: a, fest = NO_FEST }: Pick<ReelPage, "meta" | "assets" | "fest">): string =>
  `<!DOCTYPE html><html lang="zh-Hant"${fest.attr}>${headHtml({ meta, skin: fest.skin, assets: a, css: a.css + fest.css, dark: true, end: YOUTUBE })}<body>`;
/** 舞台的程式。寫成 module：瀏覽器等整頁都到了才執行，所以排在第一支的前面、後面都可以，但一定要在資料前面。 */
export const reelJs = (a: Pick<ShellAssets, "js">): string => `<script type="module">${a.js}</script>`;
/** 查好才有的兩段：第一支、資料。boot 是 null＝資料查不到：舞台和 App 會自己再問。 */
export function reelRest(o: Omit<ReelPage, "boot"> & { boot: BootData | null }): [first: string, data: string] {
  const { assets: a, boot } = o;
  const given = o.feed && o.lost ? { ...o.feed, lost: o.lost } : o.feed;
  const feed: ReelFeed = given ?? { items: [], cursor: null, tab: "for" };
  const me = boot?.viewer ? { id: boot.viewer.id, name: boot.viewer.name, avatar: boot.viewer.avatar } : null;
  const hg: StageBoot = { v: a.v, feed: given, who: o.who, me, hls: a.hls, app: { js: a.app.js, css: a.app.css, page: pageFiles(a, "/") }, ...(o.unread ? { unread: o.unread } : {}) };
  const origin = /^https?:\/\/[^/]+/.exec(o.meta.url)?.[0] ?? "";
  return [`${hints(feed)}${stageHtml({ feed, origin, ios: isApple(o.ua), unread: o.unread, guest: o.who === "guest" })}<script>${ROW_BOOT}</script>`, `<div id="root"></div>${bootBlock(boot, hg)}</body></html>`];
}
export function reelPage(o: ReelPage): string {
  const [first, data] = reelRest(o);
  return reelTop(o) + first + reelJs(o.assets) + data;
}
