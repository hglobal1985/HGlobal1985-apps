/**
 * 訊息裡網址的預覽小卡：標題、預覽圖、網站名。同一個網址全站只抓一次（有內容的留 30 天、沒內容的隔天再試）。
 * 不存圖片本身，只記它的網址。本站的網址由伺服器直接算分享卡（自己連不到自己），每次都是最新的。
 */
import type { Ctx } from "../../kernel/ctx.ts";
import { row, run } from "../../kernel/db.ts";
import { pageInfo, publicUrl } from "../../kernel/webpage.ts";
import type { ChatLink } from "../../shared.ts";
import { metaOf, resolveAt } from "../share/index.ts";

const DAY = 86_400_000;
const site = (u: URL): string => u.hostname.replace(/^www\./, "");
const card = (u: URL, title: string, image: string | null): ChatLink | null => (title || image ? { url: u.toString(), title, site: site(u), image } : null);

export async function linkCard(c: Ctx): Promise<{ card: ChatLink | null }> {
  const u = publicUrl(c.q("u"));
  if (!u || u.toString().length > 600) return { card: null };
  if (u.hostname === c.url.hostname || u.hostname === "learn.hglobal1985.com") {
    const m = await metaOf(c, u.pathname, u.search, await resolveAt(c, u.pathname, u.search)).catch(() => null);
    return { card: m && card(u, m.title, m.image ? new URL(m.image, c.url.origin).toString() : null) };
  }
  const key = u.toString();
  const had = await row<{ title: string; image: string; at: string }>(c.chat, "SELECT title, image, at FROM chat_link_og WHERE url = ?", key);
  if (had && c.ms - Date.parse(had.at) < (had.title || had.image ? 30 : 1) * DAY) return { card: card(u, had.title, had.image || null) };
  const p = await pageInfo(u);
  const title = (p.title ?? "").slice(0, 200);
  const image = (p.image ?? "").slice(0, 1000);
  await run(c.chat, "INSERT INTO chat_link_og (url, title, image, at) VALUES (?1, ?2, ?3, ?4) ON CONFLICT(url) DO UPDATE SET title = ?2, image = ?3, at = ?4", key, title, image, c.now);
  return { card: card(u, title, image || null) };
}
