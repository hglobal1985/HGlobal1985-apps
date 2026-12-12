/**
 * 個人名片（杜杜龍 2026-12-12，規則見 docs/rules/me-page.md「個人名片」）：會員自己編排的自我介紹、聯絡連結、主推清單、主推課程，
 * 顯示在個人頁（/TW9475831，訪客也看得到）。只存會員自己寫的內容；電話、信箱等會員中心資料不存在這裡。
 */
import { CARD_INTRO_MAX, CARD_LINK_LABEL_MAX, CARD_LINKS_MAX, CARD_PICK_MAX, type MemberCard, type MemberCardLink, type MemberCardMine, type MemberCardView } from "../contract.ts";
import type { D1Database } from "../d1.ts";
import { ownLists, type OwnList } from "../my-lists.ts";
import { fail } from "./base.ts";

const EMPTY: MemberCard = { intro: "", links: [], lists: [], courses: [] };
const arr = (s: string): unknown[] => {
  try {
    const v = JSON.parse(s) as unknown;
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
};
const ids = (v: unknown[]): string[] => [...new Set(v.filter((x): x is string => typeof x === "string" && /^[\w-]{1,60}$/.test(x)))].slice(0, CARD_PICK_MAX);
const okUrl = (u: string) => /^https?:\/\/[^\s<>"']{3,300}$/i.test(u);
const links = (v: unknown[]): MemberCardLink[] =>
  v
    .map((x) => (x && typeof x === "object" ? (x as { label?: unknown; url?: unknown }) : {}))
    .map((x) => ({ label: typeof x.label === "string" ? x.label.replace(/\s+/g, " ").trim().slice(0, CARD_LINK_LABEL_MAX) : "", url: typeof x.url === "string" ? x.url.trim() : "" }))
    .filter((x) => x.label && okUrl(x.url))
    .slice(0, CARD_LINKS_MAX);

export async function loadCard(db: D1Database, sub: string): Promise<MemberCard> {
  const r = await db.prepare("SELECT intro, links, lists, courses FROM member_cards WHERE member_sub = ?").bind(sub).first<{ intro: string; links: string; lists: string; courses: string }>().catch(() => null);
  return r ? { intro: r.intro, links: links(arr(r.links)), lists: ids(arr(r.lists)), courses: ids(arr(r.courses)) } : EMPTY;
}

/** 會員可以選來主推的課程：自己學過或報名過、已上架、不是「有連結才能看」的課程。 */
async function courseOptions(db: D1Database, sub: string, keep: string[]): Promise<{ id: string; title: string }[]> {
  const ph = keep.map(() => "?").join(",");
  const { results } = await db
    .prepare(`SELECT c.id, c.title FROM courses c WHERE c.status = 'published' AND c.is_list = 0 AND c.view_scope NOT IN ('link_login', 'link_guest') AND (c.id IN (SELECT course_id FROM lesson_progress WHERE member_sub = ?) OR c.id IN (SELECT course_id FROM enrollments WHERE member_sub = ?)${keep.length ? ` OR c.id IN (${ph})` : ""}) ORDER BY c.title LIMIT 300`)
    .bind(sub, sub, ...keep)
    .all<{ id: string; title: string }>();
  return results;
}

export async function cardMine(db: D1Database, sub: string, path: string | null): Promise<MemberCardMine> {
  const [card, lists] = await Promise.all([loadCard(db, sub), ownLists(db, sub)]);
  return { card: { ...card, lists: card.lists.filter((id) => lists.some((l) => l.id === id)) }, options: { lists: lists.map((l) => ({ id: l.id, title: l.title })), courses: await courseOptions(db, sub, card.courses) }, path };
}

/** 存名片：內容一律由伺服器整理與檢查（字數、連結格式、清單要是自己的、課程要在可選範圍內）。 */
export async function saveCard(db: D1Database, sub: string, body: unknown): Promise<MemberCard> {
  const b = (body && typeof body === "object" ? body : {}) as { intro?: unknown; links?: unknown; lists?: unknown; courses?: unknown };
  const intro = (typeof b.intro === "string" ? b.intro : "").replace(/[\u0000-\u0008\u000b-\u001f]/g, "").replace(/\n{3,}/g, "\n\n").trim();
  if (intro.length > CARD_INTRO_MAX) fail(400, "intro_too_long", `自我介紹最多 ${CARD_INTRO_MAX} 個字`);
  const rawLinks = Array.isArray(b.links) ? b.links : [];
  const ln = links(rawLinks);
  if (rawLinks.length > CARD_LINKS_MAX) fail(400, "too_many_links", `聯絡連結最多 ${CARD_LINKS_MAX} 個`);
  if (ln.length !== rawLinks.length) fail(400, "bad_link", "聯絡連結要有名稱，網址要是 http 或 https 開頭");
  const mine = await ownLists(db, sub);
  const lists = ids(Array.isArray(b.lists) ? b.lists : []).filter((id) => mine.some((l) => l.id === id));
  const want = ids(Array.isArray(b.courses) ? b.courses : []);
  const old = await loadCard(db, sub);
  const allowed = new Set((await courseOptions(db, sub, old.courses)).map((c) => c.id));
  const courses = want.filter((id) => allowed.has(id));
  await db
    .prepare("INSERT INTO member_cards (member_sub, intro, links, lists, courses, updated_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6) ON CONFLICT(member_sub) DO UPDATE SET intro = ?2, links = ?3, lists = ?4, courses = ?5, updated_at = ?6")
    .bind(sub, intro, JSON.stringify(ln), JSON.stringify(lists), JSON.stringify(courses), new Date().toISOString())
    .run();
  return { intro, links: ln, lists, courses };
}

/** 個人頁用：這位會員的名片（看的人看得到的部分）。scopeSql／scopeArgs＝看的人的課程瀏覽範圍（和個人頁其他內容同一份）。 */
export async function cardView(db: D1Database, sub: string, lists: OwnList[], scopeSql: string, scopeArgs: string[]): Promise<MemberCardView | null> {
  const card = await loadCard(db, sub);
  const listUrls = card.lists.map((id) => lists.find((l) => l.id === id)?.url).filter((u): u is string => !!u);
  let courses: MemberCardView["courses"] = [];
  if (card.courses.length) {
    const { results } = await db
      .prepare(`SELECT c.id, c.title, COALESCE(c.cover_key, c.edm_key) AS coverKey, c.art_version AS coverVer FROM courses c WHERE c.id IN (${card.courses.map(() => "?").join(",")}) AND c.status = 'published' AND ${scopeSql}`)
      .bind(...card.courses, ...scopeArgs)
      .all<{ id: string; title: string; coverKey: string | null; coverVer: number | null }>();
    courses = card.courses.map((id) => results.find((r) => r.id === id)).filter((r): r is NonNullable<typeof r> => !!r).map((r) => ({ id: r.id, title: r.title, coverUrl: r.coverKey ? `/api/v2/media/pub?k=${encodeURIComponent(r.coverKey)}&v=${r.coverVer ?? 0}` : null }));
  }
  if (!card.intro && !card.links.length && !listUrls.length && !courses.length) return null;
  return { intro: card.intro, links: card.links, listUrls, courses };
}
