/**
 * 聊天訊息裡網址的預覽（杜杜龍 2026-12-18，聊天第二階段）：標題＋預覽圖網址＋網域。
 * - 只讀「不用登入就看得到」的公開網頁（和儲存櫃連結預覽同一套安全規則，見 core/link-preview.ts）；不存圖片本身，只記圖片網址。
 * - 同一個網址全站只抓一次（快取在聊天資料庫 chat_link_og）：抓到的留 30 天、沒抓到的 1 天後再試。
 */
import type { ChatLinkOg } from "../contract/chat.ts";
import { lockerYoutubeId, youtubeThumbUrl } from "../contract/locker.ts";
import type { D1Database } from "../d1.ts";
import { fetchLinkTitle, isPublicHost } from "../link-title.ts";
import { parseHttpsUrl } from "../links.ts";
import { readLinkPreview } from "./link-preview.ts";

const DAY = 86_400_000;
let ogFetch: typeof fetch = (...a) => fetch(...a);
/** 測試時換掉對外連線。 */
export const setChatLinkFetch = (f: typeof fetch | null) => void (ogFetch = f ?? ((...a) => fetch(...a)));

export async function chatLinkOg(db: D1Database, input: string): Promise<ChatLinkOg | null> {
  const u = parseHttpsUrl(input.trim().slice(0, 2000));
  if (!u || !isPublicHost(u)) return null;
  const url = u.toString();
  if (url.length > 600) return null;
  const host = u.hostname.replace(/^www\./, "");
  const old = await db.prepare("SELECT title, image, at FROM chat_link_og WHERE url = ?").bind(url).first<{ title: string; image: string; at: string }>();
  if (old && Date.now() - Date.parse(old.at) < (old.title || old.image ? 30 : 1) * DAY) return old.title || old.image ? { url, title: old.title, image: old.image || null, host } : null;
  const yt = lockerYoutubeId({ kind: "link", url });
  const [title, p] = await Promise.all([fetchLinkTitle(u, ogFetch).catch(() => null), yt ? Promise.resolve({ image: youtubeThumbUrl(yt) }) : readLinkPreview(url, ogFetch).catch(() => ({ image: null }))]);
  const t = (title ?? "").replace(/\s+/g, " ").trim().slice(0, 200);
  const image = (p.image ?? "").slice(0, 1000);
  await db.prepare("INSERT INTO chat_link_og (url, title, image, at) VALUES (?, ?, ?, ?) ON CONFLICT(url) DO UPDATE SET title = excluded.title, image = excluded.image, at = excluded.at").bind(url, t, image, new Date().toISOString()).run();
  return t || image ? { url, title: t, image: image || null, host } : null;
}
