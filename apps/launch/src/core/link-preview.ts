import type { Env } from "../d1.ts";
import { canvaInfo, isPublicHost } from "../link-title.ts";
import { parseHttpsUrl } from "../links.ts";

/**
 * 儲存櫃連結的預覽圖與 Facebook／Instagram 影片站內播放（杜杜龍 2026-12-18）。
 * - 只讀「不用登入就看得到」的公開網頁：網頁自己公開提供的預覽圖（og:image）、正式網址、影片長度。不登入、不繞過任何驗證、不下載影片本身。
 * - 播放用 Facebook／Instagram 官方的嵌入播放器（免費、不需要金鑰、不經過第三方服務）；對方設成不公開或不允許嵌入的影片就播不了，照舊用「打開連結」。
 * - 安全：只連 https 公開網域、最多跟隨 4 次轉址（每次重新檢查）、8 秒逾時、網頁最多讀 1.5MB、圖片最多 8MB。
 */
const PAGE_MAX = 1.5 * 1024 * 1024;
const IMG_MAX = 8 * 1024 * 1024;
const UA = "Mozilla/5.0 (compatible; HglobalLearnBot/1.0)";
const decode = (s: string) => s.replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16))).replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)));
const meta = (html: string, prop: string): string | null => {
  const p = prop.replace(/[.:]/g, "\\$&");
  const m = new RegExp(`<meta[^>]+(?:property|name)=["']${p}["'][^>]*content=["']([^"']*)["']`, "i").exec(html) ?? new RegExp(`<meta[^>]+content=["']([^"']*)["'][^>]*(?:property|name)=["']${p}["']`, "i").exec(html);
  return m?.[1] ? decode(m[1]).trim() : null;
};

/** ok＝真的讀到網頁；video＝網頁標明是影片（og:type video、og:video）。 */
export type LinkPreview = { image: string | null; embedUrl: string | null; seconds: number; ok?: boolean; video?: boolean };

/** Facebook／Instagram 影片網址 → 官方嵌入播放器網址；不是影片回 null。urls＝轉址後的網址、網頁宣告的正式網址（依序試）。 */
export function socialEmbedUrl(urls: (string | null | undefined)[], isVideo: boolean): string | null {
  for (const raw of urls) {
    let u: URL;
    try {
      u = new URL(raw ?? "");
    } catch {
      continue;
    }
    const host = u.hostname.replace(/^(www|m|web|mbasic)\./, "");
    if (host === "facebook.com" || host === "fb.watch") {
      const id = /\/(?:reel|videos?)\/(?:[^/]+\/)?(\d{6,})/.exec(u.pathname)?.[1] ?? (u.pathname.startsWith("/watch") ? u.searchParams.get("v") : null);
      if (id && /^\d{6,}$/.test(id)) return `https://www.facebook.com/plugins/video.php?href=${encodeURIComponent(`https://www.facebook.com/watch/?v=${id}`)}&show_text=false`;
    }
    if (host === "instagram.com") {
      const m = /\/(reels?|tv|p)\/([\w-]{5,})/.exec(u.pathname);
      if (m && (m[1] !== "p" || isVideo)) return `https://www.instagram.com/${m[1] === "tv" ? "tv" : m[1] === "p" ? "p" : "reel"}/${m[2]}/embed/`;
    }
  }
  return null;
}

/** 讀公開網頁，取預覽圖網址、嵌入播放器網址、影片長度（秒）；讀不到的欄位是 null／0。 */
export async function readLinkPreview(input: string, fetcher: typeof fetch = fetch): Promise<LinkPreview> {
  const none: LinkPreview = { image: null, embedUrl: null, seconds: 0 };
  let u = parseHttpsUrl(input);
  if (!u || !isPublicHost(u)) return none;
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 8000);
  try {
    // Canva：一般讀網頁只會拿到 Canva 的宣傳圖，改用官方 oEmbed 拿設計本身的縮圖（杜杜龍 2026-12-20）
    if (/(^|\.)canva\.(com|link)$/.test(u.hostname)) {
      const cv = await canvaInfo(u, fetcher, ctl.signal);
      if (cv?.image) return { ok: true, video: false, image: cv.image, embedUrl: null, seconds: 0 };
    }
    for (let hop = 0; hop <= 4; hop++) {
      const res: Response = await fetcher(u.toString(), { redirect: "manual", signal: ctl.signal, headers: { accept: "text/html,application/xhtml+xml", "user-agent": UA, "accept-language": "zh-TW,zh;q=0.9,en;q=0.8" } });
      if (res.status >= 300 && res.status < 400) {
        const loc: string | null = res.headers.get("location");
        const next: URL | null = loc ? parseHttpsUrl(new URL(loc, u).toString()) : null;
        if (!next || !isPublicHost(next)) return none;
        u = next;
        continue;
      }
      if (!res.ok || !/text\/html|application\/xhtml/i.test(res.headers.get("content-type") ?? "")) return none;
      const reader = res.body?.getReader();
      const dec = new TextDecoder("utf-8", { fatal: false });
      let html = "";
      let n = 0;
      const social = /(^|\.)(facebook\.com|instagram\.com)$/.test(u.hostname);
      while (reader && n < PAGE_MAX) {
        const { done, value } = await reader.read();
        if (done) break;
        n += value.length;
        html += dec.decode(value, { stream: true });
        // 一般網頁讀到 </head> 就夠；Facebook／Instagram 的影片長度寫在後面，讀到為止。
        if (social ? /"playable_duration_in_ms":\d+|"video_duration":[\d.]+/.test(html) : /<\/head>/i.test(html)) break;
      }
      await reader?.cancel().catch(() => undefined);
      const type = meta(html, "og:type") ?? "";
      const isVideo = /^video/i.test(type) || !!meta(html, "og:video") || !!meta(html, "og:video:url");
      const img = meta(html, "og:image") ?? meta(html, "og:image:url") ?? meta(html, "twitter:image");
      const image = img ? parseHttpsUrl(new URL(img, u).toString()) : null;
      const ms = Number(/"playable_duration_in_ms":(\d+)/.exec(html)?.[1] ?? 0);
      const sec = ms ? ms / 1000 : Number(/"video_duration":([\d.]+)/.exec(html)?.[1] ?? meta(html, "video:duration") ?? meta(html, "og:video:duration") ?? 0);
      return { ok: true, video: isVideo || ms > 0, image: image && isPublicHost(image) ? image.toString() : null, embedUrl: socialEmbedUrl([u.toString(), meta(html, "og:url")], isVideo), seconds: Number.isFinite(sec) && sec > 0 && sec < 86400 ? Math.round(sec) : 0 };
    }
    return none;
  } catch {
    return none;
  } finally {
    clearTimeout(timer);
  }
}

let previewFetch: typeof fetch = (...a) => fetch(...a);
export const setPreviewFetch = (f: typeof fetch | null) => void (previewFetch = f ?? ((...a) => fetch(...a)));

/** 幫一個連結抓預覽圖（存成小縮圖放 R2）、嵌入播放器網址、影片長度；不論成功失敗都記下「抓過了」。YouTube 不用（有自己的封面）。 */
export async function fillLinkPreview(env: Env, id: string): Promise<void> {
  const db = env.DB;
  const it = await db.prepare("SELECT id, owner_sub, url, thumb_key, duration_sec FROM locker_items WHERE id = ? AND kind = 'link'").bind(id).first<{ id: string; owner_sub: string; url: string | null; thumb_key: string | null; duration_sec: number }>();
  if (!it?.url) return;
  await db.prepare("UPDATE locker_items SET preview_at = datetime('now') WHERE id = ?").bind(id).run();
  const { lockerYoutubeId } = await import("../contract/locker.ts");
  if (lockerYoutubeId({ kind: "link", url: it.url })) return;
  const p = await readLinkPreview(it.url, previewFetch);
  let thumbKey: string | null = null;
  if (p.image && env.MEDIA) {
    const res = await previewFetch(p.image, { headers: { "user-agent": UA, accept: "image/*" } }).catch(() => null);
    const len = Number(res?.headers.get("content-length") ?? 0);
    if (res?.ok && /^image\//i.test(res.headers.get("content-type") ?? "") && len <= IMG_MAX) {
      const data = await res.arrayBuffer();
      if (data.byteLength && data.byteLength <= IMG_MAX) {
        const { lockerThumbOf } = await import("./locker.ts");
        const thumb = await lockerThumbOf(env, data).catch(() => null);
        if (thumb) {
          thumbKey = `locker/${it.owner_sub.replace(/[^\w-]/g, "_")}/${it.id}.t.jpg`;
          await env.MEDIA.put(thumbKey, thumb, { httpMetadata: { contentType: "image/jpeg" } }).catch(() => (thumbKey = null));
        }
      }
    }
  }
  // 圖抓不回來（對方擋伺服器下載，例如 Canva）：記下公開的縮圖網址，由會員的手機直接顯示；抓得回來就不用（清掉）
  const ext = !thumbKey && p.image && /(^|\.)canva\.com$/.test(new URL(p.image).hostname) ? p.image : null;
  await db.prepare("UPDATE locker_items SET ext_thumb = ? WHERE id = ?").bind(thumbKey ? null : ext, id).run();
  await db
    .prepare("UPDATE locker_items SET embed_url = ?, thumb_key = COALESCE(?, thumb_key), duration_sec = CASE WHEN ? > 0 THEN ? ELSE duration_sec END WHERE id = ?")
    .bind(p.embedUrl, thumbKey, p.seconds, p.seconds, id)
    .run();
}

/** 排程補抓：還沒抓過預覽的連結（LINE 傳來的新連結、功能上線前的舊連結），一輪最多 8 個。 */
export async function backfillLinkPreviews(env: Env, limit = 8): Promise<number> {
  const { results } = await env.DB.prepare("SELECT id FROM locker_items WHERE kind = 'link' AND preview_at IS NULL ORDER BY created_at DESC LIMIT ?").bind(limit).all<{ id: string }>();
  for (const r of results) await fillLinkPreview(env, r.id).catch((e) => console.log("link_preview_failed", r.id, e instanceof Error ? e.message : String(e)));
  return results.length;
}
