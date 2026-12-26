/**
 * 伺服器代為讀一個公開的網頁：標題、預覽圖、日期、影片長度（貼連結自動抓名稱、聊天的預覽小卡、雲端檔案的連結共用這一支）。
 * 只連 https 的公開網站、不登入；轉址最多跟四次，每一次都重新檢查；8 秒就放棄、最多讀 1.5 MB。
 */
import { net } from "./net.ts";

export type PageInfo = {
  /** 真的讀到網頁了。 */
  ok: boolean;
  title: string | null;
  image: string | null;
  /** 發布日期 YYYY-MM-DD。 */
  on: string | null;
  video: boolean;
  seconds: number;
  /** Facebook、Instagram 官方的嵌入播放器。 */
  embed: string | null;
};
const NONE: PageInfo = { ok: false, title: null, image: null, on: null, video: false, seconds: 0, embed: null };
const MAX = 1.5 * 1024 * 1024;

/** 只收 https 的公開網址：有網域、不是 IP、不是本機或內部網域、沒有帳號密碼。沒寫 https:// 的補上。 */
export function publicUrl(input: unknown): URL | null {
  const s = typeof input === "string" ? input.trim() : "";
  if (!s || s.length > 2000) return null;
  try {
    const u = new URL(/^[a-z][a-z0-9+.-]*:/i.test(s) ? s : `https://${s}`);
    const h = u.hostname.toLowerCase();
    const ok = u.protocol === "https:" && !u.username && !u.password && h.includes(".") && !/\.(local|localhost|internal|lan|home|corp)$/.test(h) && !/^\d{1,3}(\.\d{1,3}){3}$/.test(h) && !h.includes(":") && !h.startsWith("[");
    return ok ? u : null;
  } catch {
    return null;
  }
}
const bare = (u: URL): string => u.hostname.toLowerCase().replace(/^(www|m|web|mbasic)\./, "");

/** YouTube 影片編號；不是影片回 null。 */
export function youtubeId(input: string | URL): string | null {
  const u = typeof input === "string" ? publicUrl(input) : input;
  if (!u) return null;
  const host = bare(u).replace(/^music\./, "");
  const id = host === "youtu.be" ? u.pathname.split("/")[1] : host === "youtube.com" || host === "youtube-nocookie.com" ? (u.pathname === "/watch" ? u.searchParams.get("v") : /^\/(?:shorts|embed|live|v)\/([\w-]+)/.exec(u.pathname)?.[1]) : null;
  return id && /^[\w-]{11}$/.test(id) ? id : null;
}
export const youtubeThumb = (id: string): string => `https://i.ytimg.com/vi/${id}/hqdefault.jpg`;

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };
const char = (n: number): string => (n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : "");
const decode = (s: string): string => s.replace(/&#(\d+);/g, (_, n) => char(Number(n))).replace(/&#x([0-9a-f]+);/gi, (_, n) => char(parseInt(n, 16))).replace(/&([a-z]+);/gi, (m, n) => ENTITIES[n.toLowerCase()] ?? m);
/** <meta property="…" content="…">，兩種先後順序都認。 */
function metaIn(html: string, ...names: string[]): string | null {
  for (const name of names) {
    const p = name.replace(/[.:]/g, "\\$&");
    const m = new RegExp(`<meta[^>]+(?:property|name|itemprop)=["']${p}["'][^>]*content=["']([^"']*)["']`, "i").exec(html) ?? new RegExp(`<meta[^>]+content=["']([^"']*)["'][^>]*(?:property|name|itemprop)=["']${p}["']`, "i").exec(html);
    if (m?.[1]?.trim()) return decode(m[1]).trim();
  }
  return null;
}
/** 標題只是「請登入」之類（要登入才看得到內容的網頁）：當成抓不到。 */
const LOGIN = /^(sign in|log in|login|登入|登錄|google (docs|drive|sheets|slides|forms|maps)|google 地圖|notion|canva)(\s*[-–|:：].*)?$/i;
const clean = (t: string | null): string | null => {
  const s = (t ?? "").replace(/\s+/g, " ").trim().slice(0, 120);
  return !s || LOGIN.test(s) ? null : s;
};
/** 發布日期：網頁常常寫好幾個，格式不對、不合理（太舊或未來）的跳過看下一個；都不行回 null。 */
export function dateIn(html: string, now = Date.now()): string | null {
  const found = [...["datePublished", "uploadDate", "article:published_time", "og:pubdate", "pubdate", "publish_date", "date"].map((x) => metaIn(html, x)), /"(?:datePublished|uploadDate|publishDate)"\s*:\s*"([^"]+)"/.exec(html)?.[1]];
  for (const x of found) {
    const day = (x ?? "").trim().slice(0, 10);
    const t = /^\d{4}-\d{2}-\d{2}$/.test(day) ? Date.parse(`${day}T00:00:00Z`) : NaN;
    if (t <= now + 86_400_000 && t >= Date.parse("2000-01-01T00:00:00Z")) return day;
  }
  return null;
}
/** Google 地圖網址裡就有地點名稱（網頁標題只是「Google 地圖」）。 */
export function placeName(u: URL): string | null {
  if (!/(^|\.)google\.[a-z.]+$/i.test(u.hostname) || !u.pathname.startsWith("/maps")) return null;
  const raw = /\/maps\/place\/([^/]+)/.exec(u.pathname)?.[1] ?? u.searchParams.get("q") ?? u.searchParams.get("query") ?? "";
  try {
    const name = decodeURIComponent(raw.replace(/\+/g, " ")).trim();
    return name && !/^-?\d+(\.\d+)?,\s*-?\d+(\.\d+)?$/.test(name) ? name.slice(0, 60) : null;
  } catch {
    return null;
  }
}
/** Facebook、Instagram 的影片 → 官方嵌入播放器；不是影片回 null。urls＝轉址後的網址、網頁宣告的正式網址，依序試。 */
export function socialEmbed(urls: (string | null)[], isVideo: boolean): string | null {
  for (const raw of urls) {
    const u = publicUrl(raw);
    if (!u) continue;
    if (bare(u) === "facebook.com") {
      const id = /\/(?:reel|videos?)\/(?:[^/]+\/)?(\d{6,})/.exec(u.pathname)?.[1] ?? (u.pathname.startsWith("/watch") ? u.searchParams.get("v") : null);
      if (id && /^\d{6,}$/.test(id)) return `https://www.facebook.com/plugins/video.php?href=${encodeURIComponent(`https://www.facebook.com/watch/?v=${id}`)}&show_text=false`;
    }
    const m = bare(u) === "instagram.com" ? /\/(reels?|tv|p)\/([\w-]{5,})/.exec(u.pathname) : null;
    if (m && (m[1] !== "p" || isVideo)) return `https://www.instagram.com/${m[1] === "tv" || m[1] === "p" ? m[1] : "reel"}/${m[2]}/embed/`;
  }
  return null;
}

const HEADERS = { accept: "text/html,application/xhtml+xml", "user-agent": "Mozilla/5.0 (compatible; HglobalLearnBot/1.0)", "accept-language": "zh-TW,zh;q=0.9,en;q=0.8" };
const PHONE = { ...HEADERS, "user-agent": "Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36" };
/** 伺服器可以去連的網址；http＝沒有加密的舊網站也可以，其他的檢查一樣。 */
const reach = (x: string, http: boolean): URL | null => (http && /^http:/i.test(x) ? publicUrl(x.replace(/^http:/i, "https:")) && new URL(x) : publicUrl(x));
/** 轉址到哪裡；不是公開網站就不跟。 */
const nextOf = (res: Response, from: URL, http = false): URL | null => {
  const to = res.status >= 300 && res.status < 400 ? res.headers.get("location") : null;
  return to && URL.canParse(to, from) ? reach(new URL(to, from).toString(), http) : null;
};

/** 抓公開網站上的一個檔案（預覽圖）、一個網頁：轉址最多跟四次，每一次都重新檢查；轉到不是公開的網站就不抓，回 null。 */
export async function openPublic(input: string | null | undefined, init: RequestInit = {}, http = false): Promise<Response | null> {
  let u = reach(String(input ?? ""), http);
  for (let hop = 0; u && hop <= 4; hop++) {
    const res = await net.fetch(u.toString(), { ...init, redirect: "manual" });
    if (res.status < 300 || res.status >= 400) return res;
    await res.body?.cancel().catch(() => undefined);
    u = nextOf(res, u, http);
  }
  return null;
}

/** Canva 對機器人只給宣傳頁；改用它官方公開的 oEmbed 讀設計的名稱和縮圖（短網址先問它轉到哪一個設計）。 */
async function canva(input: URL, signal: AbortSignal): Promise<PageInfo> {
  const u = bare(input) === "canva.link" ? nextOf(await net.fetch(input.toString(), { redirect: "manual", signal, headers: PHONE }), input) : input;
  const m = u && bare(u) === "canva.com" ? /^\/design\/([\w-]{6,})\/([\w-]{6,})/.exec(u.pathname) : null;
  if (!m) return NONE;
  const o = await net.fetch(`https://www.canva.com/_oembed?url=${encodeURIComponent(`https://www.canva.com/design/${m[1]}/${m[2]}/view`)}`, { signal, headers: { accept: "application/json" } });
  const j = o.ok ? ((await o.json().catch(() => null)) as { title?: unknown; thumbnail_url?: unknown } | null) : null;
  const image = publicUrl(j?.thumbnail_url);
  return j ? { ...NONE, ok: true, title: typeof j.title === "string" ? clean(j.title) : null, image: image && /(^|\.)canva\.com$/.test(image.hostname) ? image.toString() : null } : NONE;
}
async function youtube(id: string, signal: AbortSignal): Promise<PageInfo> {
  const o = await net.fetch(`https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(`https://www.youtube.com/watch?v=${id}`)}`, { signal, headers: { accept: "application/json" } });
  const j = o.ok ? ((await o.json().catch(() => null)) as { title?: string } | null) : null;
  return { ...NONE, ok: !!j, title: clean(j?.title ?? null), image: youtubeThumb(id), video: true };
}
/** 網頁的內容，最多讀 max 個位元組就停；enough＝讀到這個就夠了。 */
export async function readSome(res: Response, max: number, enough?: RegExp): Promise<string> {
  const reader = res.body?.getReader();
  if (!reader) return "";
  const dec = new TextDecoder("utf-8", { fatal: false });
  let out = "";
  for (let n = 0; n < max; ) {
    const { done, value } = await reader.read();
    if (done) break;
    n += value.length;
    out += dec.decode(value, { stream: true });
    if (enough?.test(out)) break;
  }
  await reader.cancel().catch(() => undefined);
  return out;
}
/** 一般網頁讀到 </head> 就夠；Facebook、Instagram 的影片長度寫在後面，讀到為止。 */
const readPage = (res: Response, social: boolean): Promise<string> => readSome(res, MAX, social ? /"playable_duration_in_ms":\d+|"video_duration":[\d.]+/ : /<\/head>/i);

/** 讀一個網址；連不上、太慢、不是網頁都回「沒讀到」，不丟錯誤。 */
export async function pageInfo(input: string | URL): Promise<PageInfo> {
  let u = publicUrl(String(input));
  if (!u) return NONE;
  const signal = AbortSignal.timeout(8000);
  try {
    const yt = youtubeId(u);
    if (yt) return await youtube(yt, signal);
    if (/^canva\.(com|link)$/.test(bare(u))) return await canva(u, signal);
    for (let hop = 0; hop <= 4; hop++) {
      const place = placeName(u);
      if (place) return { ...NONE, ok: true, title: place };
      const res: Response = await net.fetch(u.toString(), { redirect: "manual", signal, headers: HEADERS });
      if (res.status >= 300 && res.status < 400) {
        u = nextOf(res, u);
        if (!u) return NONE;
        continue;
      }
      if (!res.ok || !/text\/html|application\/xhtml/i.test(res.headers.get("content-type") ?? "")) return NONE;
      const html = await readPage(res, /^(facebook|instagram)\.com$/.test(bare(u)));
      const video = /^video/i.test(metaIn(html, "og:type") ?? "") || !!metaIn(html, "og:video", "og:video:url");
      const pic = metaIn(html, "og:image", "og:image:url", "twitter:image");
      const ms = Number(/"playable_duration_in_ms":(\d+)/.exec(html)?.[1] ?? 0);
      const seconds = ms ? ms / 1000 : Number(/"video_duration":([\d.]+)/.exec(html)?.[1] ?? metaIn(html, "video:duration", "og:video:duration") ?? 0);
      return {
        ok: true, title: clean(metaIn(html, "og:title") ?? decode(/<title[^>]*>([\s\S]*?)<\/title>/i.exec(html)?.[1] ?? "")), on: dateIn(html), video: video || ms > 0,
        image: pic && URL.canParse(pic, u) ? (publicUrl(new URL(pic, u).toString())?.toString() ?? null) : null,
        seconds: seconds > 0 && seconds < 86_400 ? Math.round(seconds) : 0, embed: socialEmbed([u.toString(), metaIn(html, "og:url")], video),
      };
    }
  } catch {
    /* 連不上、太慢：當成沒讀到 */
  }
  return NONE;
}
