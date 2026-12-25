/**
 * 貼上網址時自動抓名稱和日期：伺服器代為讀網頁標題。只連 https 的公開網站、最多跟著轉三次（每一次都重新檢查）、
 * 讀到標題就停。要登入才看得到的頁面（標題只是「登入」）當成抓不到，名稱改用這一種連結的預設名稱。
 */
import { httpsUrl } from "../../shared.ts";
import { net } from "../../kernel/net.ts";

export type PageInfo = { title: string | null; on: string | null };
const MAX = 256 * 1024;
const NONE: PageInfo = { title: null, on: null };

/** 公開網站才連：有網域、不是 IP、不是本機或內部網域。 */
export function isPublicHost(u: URL): boolean {
  const h = u.hostname.toLowerCase();
  return u.protocol === "https:" && h.includes(".") && !/\.(local|localhost|internal|lan|home|corp)$/.test(h) && !/^\d{1,3}(\.\d{1,3}){3}$/.test(h) && !h.includes(":") && !h.startsWith("[");
}
const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };
const decode = (s: string) =>
  s.replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n))).replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16))).replace(/&([a-z]+);/gi, (m, n) => ENTITIES[n.toLowerCase()] ?? m);
export function titleIn(html: string): string | null {
  const og = /<meta[^>]+(?:property|name)=["']og:title["'][^>]*content=["']([^"']*)["']/i.exec(html) ?? /<meta[^>]+content=["']([^"']*)["'][^>]*(?:property|name)=["']og:title["']/i.exec(html);
  return decode((og?.[1] ?? /<title[^>]*>([\s\S]*?)<\/title>/i.exec(html)?.[1] ?? "").replace(/\s+/g, " ")).trim() || null;
}
/** 發布日期；找不到、不合理（太舊或未來）回 null。 */
export function dateIn(html: string, now = Date.now()): string | null {
  for (const re of [
    /itemprop=["'](?:datePublished|uploadDate)["'][^>]*content=["']([^"']+)["']/i,
    /content=["']([^"']+)["'][^>]*itemprop=["']datePublished["']/i,
    /(?:property|name)=["']article:published_time["'][^>]*content=["']([^"']+)["']/i,
    /content=["']([^"']+)["'][^>]*(?:property|name)=["']article:published_time["']/i,
    /(?:property|name)=["'](?:og:)?(?:pubdate|publish_date|date)["'][^>]*content=["']([^"']+)["']/i,
    /"(?:datePublished|uploadDate|publishDate)"\s*:\s*"([^"]+)"/,
  ]) {
    const day = re.exec(html)?.[1]?.trim().slice(0, 10) ?? "";
    const t = /^\d{4}-\d{2}-\d{2}$/.test(day) ? Date.parse(`${day}T00:00:00Z`) : NaN;
    if (t <= now + 86_400_000 && t >= Date.parse("2000-01-01T00:00:00Z")) return day;
  }
  return null;
}
const LOGIN = /^(sign in|log in|login|登入|登錄|google (docs|drive|sheets|slides|forms|maps)|google 地圖|notion|canva)(\s*[-–|:：].*)?$/i;
const clean = (t: string | null): string | null => {
  const s = (t ?? "").slice(0, 120).trim();
  return !s || LOGIN.test(s) ? null : s;
};
async function readHead(res: Response): Promise<string> {
  const reader = res.body?.getReader();
  if (!reader) return "";
  const dec = new TextDecoder("utf-8", { fatal: false });
  let out = "";
  for (let n = 0; n < MAX; ) {
    const { done, value } = await reader.read();
    if (done) break;
    n += value.length;
    out += dec.decode(value, { stream: true });
    if (/<\/head>/i.test(out)) break;
  }
  await reader.cancel().catch(() => undefined);
  return out;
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
/** Canva 對機器人只給宣傳頁；改用它官方公開的 oEmbed 讀設計名稱（短網址先問它轉到哪一個設計）。 */
async function canvaTitle(input: URL, signal: AbortSignal): Promise<string | null> {
  let u: URL | null = input;
  if (u.hostname.replace(/^www\./, "") === "canva.link") {
    const res = await net.fetch(u.toString(), { redirect: "manual", signal, headers: { "user-agent": "Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36", accept: "text/html" } });
    const to = res.headers.get("location");
    u = to ? httpsUrl(new URL(to, u).toString()) : null;
  }
  const m = u && /(^|\.)canva\.com$/.test(u.hostname) && /^\/design\/([\w-]{6,})\/([\w-]{6,})/.exec(u.pathname);
  if (!m) return null;
  const o = await net.fetch(`https://www.canva.com/_oembed?url=${encodeURIComponent(`https://www.canva.com/design/${m[1]}/${m[2]}/view`)}`, { signal, headers: { accept: "application/json" } });
  const j = o.ok ? ((await o.json().catch(() => null)) as { title?: unknown } | null) : null;
  return typeof j?.title === "string" ? clean(j.title) : null;
}

export async function pageInfo(input: URL): Promise<PageInfo> {
  const signal = AbortSignal.timeout(8000);
  let u = input;
  try {
    if (!isPublicHost(u)) return NONE;
    if (/(^|\.)canva\.(com|link)$/.test(u.hostname)) return { title: await canvaTitle(u, signal), on: null };
    for (let hop = 0; hop < 4; hop++) {
      const place = placeName(u);
      if (place) return { title: place, on: null };
      const res = await net.fetch(u.toString(), { redirect: "manual", signal, headers: { accept: "text/html,application/xhtml+xml", "user-agent": "Mozilla/5.0 (compatible; link-title)", "accept-language": "zh-TW,zh;q=0.9,en;q=0.8" } });
      if (res.status >= 300 && res.status < 400) {
        const to = res.headers.get("location");
        const next = to ? httpsUrl(new URL(to, u).toString()) : null;
        if (!next || !isPublicHost(next)) return NONE;
        u = next;
        continue;
      }
      if (!res.ok || !/text\/html|application\/xhtml/i.test(res.headers.get("content-type") ?? "")) return NONE;
      const html = await readHead(res);
      return { title: clean(titleIn(html)), on: dateIn(html) };
    }
  } catch {
    /* 連不上、太慢：當成抓不到 */
  }
  return NONE;
}
