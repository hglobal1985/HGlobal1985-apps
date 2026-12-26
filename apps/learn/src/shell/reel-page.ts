/**
 * 短影音頁（打開網站看到的第一頁）：伺服器直接把第一支畫好送出去。
 *
 * 為什麼快：網頁本身就有樣式、第一支的畫面、播放器和舞台程式，不等任何檔案；封面和影片在網頁還沒收完時就開始下載；
 * App 的大檔案等第一支真的播了才在背後載入（舞台的 run/boot.ts）。目標與成績見 docs/new/09-速度.md。
 *
 * 分兩半送：前半（樣式、程式，大約 33 KB）每個人都一樣，一收到請求就送；後半（第一支和資料）查好再送。
 * 手機下載前半的時候，伺服器正好在查資料，兩件事疊在一起。
 */
import type { ReelFeed } from "../../../../packages/shared/src/stage.ts";
import type { StageBoot } from "../../../app/stage/run/boot.ts";
import { isReel } from "../../../app/stage/view/insert.ts";
import { stageHtml } from "../../../app/stage/view/stage.ts";
import { esc, url } from "../../../app/stage/view/text.ts";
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
};
export const isApple = (ua: string): boolean => /iPhone|iPad|iPod/.test(ua);

/** 第一支要最先抓的：封面最優先；影片那一頭先連線。 */
function hints(feed: ReelFeed | null): string {
  const r = feed?.items[0];
  if (feed?.lost || !isReel(r)) return "";
  const poster = url(r.poster);
  const img = poster ? `<link rel="preload" as="image" fetchpriority="high" href="${esc(poster)}">` : "";
  if (r.source.type === "yt") return `${img}<link rel="preconnect" href="https://www.youtube-nocookie.com"><link rel="preconnect" href="https://www.google.com" crossorigin>`;
  const host = /^https?:\/\/[^/]+/.exec(r.source.url)?.[0];
  return host ? `${img}<link rel="preconnect" href="${esc(host)}" crossorigin>` : img;
}

/** 前半。程式寫成 module：瀏覽器等整頁都到了才執行，所以可以放在資料前面。 */
export const reelTop = ({ meta, assets: a }: Pick<ReelPage, "meta" | "assets">): string =>
  `<!DOCTYPE html><html lang="zh-Hant">${headHtml({ meta, assets: a, css: a.css, dark: true, end: `<link rel="preconnect" href="https://i.ytimg.com"><script type="module">${a.js}</script>` })}<body>`;
/** 後半。boot 是 null＝資料查不到：舞台和 App 會自己再問。 */
export function reelRest(o: Omit<ReelPage, "boot"> & { boot: BootData | null }): string {
  const { assets: a, boot } = o;
  const given = o.feed && o.lost ? { ...o.feed, lost: o.lost } : o.feed;
  const feed: ReelFeed = given ?? { items: [], cursor: null, tab: "for" };
  const me = boot?.viewer ? { id: boot.viewer.id, name: boot.viewer.name, avatar: boot.viewer.avatar } : null;
  const hg: StageBoot = { v: a.v, feed: given, who: o.who, me, hls: a.hls, app: { js: a.app.js, css: a.app.css, page: pageFiles(a, "/") }, ...(o.unread ? { unread: o.unread } : {}) };
  const origin = /^https?:\/\/[^/]+/.exec(o.meta.url)?.[0] ?? "";
  return `${hints(feed)}${stageHtml({ feed, origin, ios: isApple(o.ua), unread: o.unread })}<div id="root"></div>${bootBlock(boot, hg)}</body></html>`;
}
export const reelPage = (o: ReelPage): string => reelTop(o) + reelRest(o);
