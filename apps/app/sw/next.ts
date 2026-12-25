/**
 * 下一次打開短影音：先把整頁準備好，下次一打開直接給，不等網路。
 * 每次用掉一頁，就在畫面閒下來時換一頁新的，所以每次打開看到的都不一樣。
 */
import type { Reel, ReelFeed } from "../../../packages/shared/src/stage.ts";
import { APPLE, clean, FILES, forget, H, isDirty, isPage, net, NEXT, now, PAGE_KEY, settled, tell } from "./store.ts";

/** 影片網址沒有說期限的，最多放七天。 */
const WEEK = 7 * 86400_000;
/** 前三支短片各先存多少：第一支約五秒，後面兩支夠它馬上開始。 */
const HEADS = [1_000_000, 400_000, 400_000];

/** 存好的那一頁；沒有、過期、換人了都回 null。anyway＝沒有網路，過期的也比沒有好。 */
export async function take(anyway = false): Promise<Response | null> {
  if (isDirty()) return null;
  const c = await caches.open(NEXT);
  const r = await c.match(PAGE_KEY);
  if (!r || (!anyway && Number(r.headers.get(H.until)) < Date.now())) return null;
  if (!(await swapped(r))) return r;
  await forget();
  return null;
}
/** 瀏覽器有給看的話，再核對一次登入的小記號：存的是會員的頁，現在卻沒有登入（或反過來）就不可以用。 */
async function swapped(r: Response): Promise<boolean> {
  const jar = (self as unknown as { cookieStore?: { get(name: string): Promise<{ value: string } | null> } }).cookieStore;
  if (!jar) return false;
  const inside = await jar.get("hg_in").then((x) => x?.value === "1", () => null);
  return inside !== null && inside !== (r.headers.get(H.who) !== "-");
}
/** 用過了：記下來，閒下來時換一頁新的。 */
export async function used(r: Response): Promise<void> {
  if (r.headers.get(H.used)) return;
  const h = new Headers(r.headers);
  h.set(H.used, "1");
  await (await caches.open(NEXT)).put(PAGE_KEY, new Response(r.body, { headers: h }));
}

const DATA = '<script type="application/json" id="hg-data">';
type Page = { feed: ReelFeed | null; me?: { id: string } | null; app: { js: string[]; css: string[]; page?: string[] }; hls: string };
let going: Promise<void> | null = null;
/** 準備下一頁。已經有一頁沒用過、又還很新，就不用；force＝這次看了很多支，重新挑一批。 */
export const refill = (force = false): Promise<void> => (going ??= fill(force).catch(() => undefined).finally(() => (going = null)));
async function fill(force: boolean): Promise<void> {
  if (net() === "none") return;
  const c = await caches.open(NEXT);
  const had = await c.match(PAGE_KEY);
  if (had && !force && !isDirty() && !had.headers.get(H.used) && Number(had.headers.get(H.until)) - Date.now() > 3600_000) return;
  const mine = now();
  const r = await fetch("/", { headers: { "x-hg-next": "1" }, cache: "no-store" });
  if (!isPage(r)) return;
  // 網頁分兩段：畫面（第一支）和資料（後面幾支）。
  let [html = "", data = ""] = (await r.text()).split(DATA);
  const { hg } = JSON.parse(data.slice(0, data.indexOf("</script>")) || "{}") as { hg?: Page | null };
  if (!hg?.feed) return;
  const reels = hg.feed.items.filter((e): e is Reel => !("insert" in e)).slice(0, 3);
  // 封面直接寫進網頁：打開時一張圖都不用再要。
  html = html.replace(/<link rel="preload" as="image"[^>]*>/, "");
  for (const [i, one] of reels.entries()) {
    const pic = one.poster && (await inline(one.poster));
    if (!pic) continue;
    if (i) data = data.replaceAll(one.poster!, pic);
    else html = html.replaceAll(one.poster!.replace(/&/g, "&amp;"), pic);
  }
  if (mine !== now()) return; // 抓的時候有人登入或登出：這一頁是上一個人的
  await c.put(PAGE_KEY, new Response(html + DATA + data, { headers: clean(r, { [H.who]: hg.me?.id ?? "-", [H.until]: String(hg.feed.until ?? Date.now() + WEEK) }) }));
  settled();
  await tell(true);
  // 頁面好了，再慢慢存程式檔和影片的開頭。
  await files([...hg.app.js, ...hg.app.css, ...(hg.app.page ?? []), hg.hls]);
  const keep = new Set([PAGE_KEY]);
  if (!APPLE)
    for (const [i, one] of reels.entries()) {
      if (one.source.type !== "mp4" || !one.source.url.startsWith("/")) continue;
      if (net() === "small" && i) break;
      keep.add(one.source.url);
      if (!(await c.match(one.source.url))) await head(c, one.source.url, HEADS[i]!);
    }
  for (const k of await c.keys()) if (!keep.has(new URL(k.url).pathname + new URL(k.url).search)) await c.delete(k);
}
/** 小圖變成可以寫在網頁裡的字；太大或抓不到就照原本的網址。 */
async function inline(src: string): Promise<string | null> {
  const r = await fetch(src).catch(() => null);
  const type = r?.ok ? (r.headers.get("content-type") ?? "") : "";
  if (!r || !/^image\/(webp|jpeg|png|avif)$/.test(type)) return null;
  const b = new Uint8Array(await r.arrayBuffer());
  if (b.length > 90_000) return null;
  let s = "";
  for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode(...b.subarray(i, i + 8192));
  return `data:${type};base64,${btoa(s)}`;
}

/** 影片的開頭一小段。 */
async function head(c: Cache, src: string, bytes: number): Promise<void> {
  const r = await fetch(src, { headers: { range: `bytes=0-${bytes - 1}` } }).catch(() => null);
  const total = /\/(\d+)$/.exec(r?.headers.get("content-range") ?? "")?.[1];
  if (r?.status !== 206 || !total) return;
  await c.put(src, new Response(await r.arrayBuffer(), { headers: { "content-type": r.headers.get("content-type") ?? "video/mp4", [H.total]: total } }));
}
/**
 * 影片要資料：開頭有存的馬上給，其餘照常走網路。
 * 走網路的也要重新包一次：瀏覽器規定同一支影片的每一段都要來自同一個地方，一段是我們給的、一段是伺服器給的，影片會直接壞掉。
 */
export async function video(req: Request): Promise<Response> {
  const live = async () => {
    const r = await fetch(req);
    return new Response(r.body, { status: r.status, headers: r.headers });
  };
  const m = /^bytes=(\d+)-(\d*)$/.exec(req.headers.get("range") ?? "bytes=0-");
  const u = new URL(req.url);
  const had = m && (await caches.match(u.pathname + u.search, { cacheName: NEXT }));
  if (!had) return live();
  const all = await had.blob();
  const from = Number(m[1]);
  if (from >= all.size) return live();
  const to = Math.min(m[2] ? Number(m[2]) : all.size - 1, all.size - 1);
  return new Response(all.slice(from, to + 1), { status: 206, headers: { "content-type": had.headers.get("content-type")!, "content-length": String(to - from + 1), "content-range": `bytes ${from}-${to}/${had.headers.get(H.total)}`, "accept-ranges": "bytes" } });
}

/** App 的程式檔：檔名帶內容編號，存了就不用再問。太多就從最舊的開始丟。 */
const MOST = 400;
export async function files(list: string[]): Promise<void> {
  const c = await caches.open(FILES);
  for (const f of list) if (!(await c.match(f))) await c.add(f).catch(() => undefined);
  const all = await c.keys();
  for (const k of all.slice(0, Math.max(0, all.length - MOST))) await c.delete(k);
}
export async function file(req: Request): Promise<Response> {
  const c = await caches.open(FILES);
  const had = await c.match(req);
  if (had) return had;
  const r = await fetch(req);
  if (r.status === 200) await c.put(req, r.clone()).catch(() => undefined);
  return r;
}
