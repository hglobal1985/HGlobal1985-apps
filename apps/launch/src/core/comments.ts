/**
 * 課程留言板升級（杜杜龍 2026-12-10）：回覆、編輯、刪除權限、@ 標記分享者與通知、留言者頭像＋獎銜＋中心。
 * 列出留言、新增留言的路由在 routes/courses.ts；這裡放共用的判斷，keywords.ts 的 listComments 也用這裡的補資料。
 */
import { lookupCenterLabels, lookupSharerRank, prefetchMemberFields, restyleRank, viewerBadgeLookup } from "../central.ts";
import type { D1Database, D1PreparedStatement } from "../d1.ts";
import { type Ctx, type Session, fail, notify } from "./base.ts";
import type { RankBadgeArt } from "../contract.ts";
import { rightsOf } from "./course-admin.ts";
import { nameKey, sharerIndex } from "./sharers.ts";

/**
 * 留言的人（杜杜龍 2026-12-10「全站頁面的留言板全開放，訪客也可以留言，不需審查」）：
 * 登入會員＝會員本人；訪客＝瀏覽器記住的訪客編號（請求標頭 x-guest-id，存成「guest:編號」，可以編輯、刪除自己的留言）＋自己填的稱呼（沒填＝「訪客」）。
 */
export const GUEST_PREFIX = "guest:";
export const isGuestSub = (sub: string | null | undefined) => !!sub?.startsWith(GUEST_PREFIX);
export function guestSub(ctx: Ctx): string | null {
  const id = ctx.req.headers.get("x-guest-id") ?? "";
  return /^[A-Za-z0-9-]{16,64}$/.test(id) ? GUEST_PREFIX + id : null;
}
/** 看留言的人是誰（判斷「我的留言」用）：會員編號，或訪客編號；都沒有＝空字串。 */
export const viewerSub = (ctx: Ctx): string => ctx.session?.sub ?? guestSub(ctx) ?? "";
/** 寫留言（新增、編輯、刪除）的人；訪客沒有訪客編號就請他重新整理。 */
export function commenter(ctx: Ctx, guestName?: unknown): { sub: string; name: string; guest: boolean } {
  if (ctx.session) return { sub: ctx.session.sub, name: ctx.session.name, guest: false };
  const sub = guestSub(ctx) ?? fail(401, "unauthenticated", "請重新整理頁面後再留言");
  const name = typeof guestName === "string" ? guestName.replace(/[\u0000-\u001f]/g, "").trim().slice(0, 20) : "";
  return { sub, name: name || "訪客", guest: true };
}

/** 留言的 @ 符號（半形、全形都算）。 */
const AT = /[@＠]/g;

/**
 * 從留言內容找出標記到的分享者：每個「@」後面接的、資料庫裡最長的分享者名字（課程裡的分享者＋已綁定會員的分享者）。
 * 回傳顯示名（去重、依出現順序）。內容沒有 @ 就不查資料庫。
 */
export async function findMentions(db: D1Database, body: string): Promise<string[]> {
  if (!AT.test(body)) return [];
  AT.lastIndex = 0;
  const idx = await sharerIndex(db);
  const linked = (await db.prepare("SELECT sharer_name FROM sharer_links").all<{ sharer_name: string }>()).results;
  const names = [...new Set([...[...idx.values()].map((v) => v.name), ...linked.map((r) => r.sharer_name.trim())].filter(Boolean))].sort((a, b) => b.length - a.length);
  const out: string[] = [];
  for (const m of body.matchAll(AT)) {
    const rest = body.slice((m.index ?? 0) + 1);
    const hit = names.find((n) => rest.startsWith(n));
    if (hit && !out.includes(hit)) out.push(hit);
  }
  return out;
}

/**
 * 留言通知：被 @ 標記、已綁定會員的分享者，以及被回覆的那則留言的作者（同一個人只通知一次，不通知自己）。
 * 只通知「新增」的標記（編輯時舊的已通知過）。連結＝完整留言板並強調這一則。
 */
export async function commentNotices(db: D1Database, s: { sub: string; name: string; guest?: boolean }, o: { courseId: string; commentId: string; body: string; mentions: string[]; before?: string[]; replyTo?: string | null; /** 別的留言板（Line儲存櫃檔案頁）：通知連結與標題。 */ link?: string; title?: string; /** 已通知的人（呼叫端拿來避免重複通知）。 */ done?: Set<string> }): Promise<D1PreparedStatement[]> {
  const fresh = o.mentions.filter((n) => !(o.before ?? []).includes(n));
  const course = o.title === undefined ? await db.prepare("SELECT title FROM courses WHERE id = ?").bind(o.courseId).first<{ title: string }>() : { title: o.title };
  const link = o.link ?? `/comments/${o.courseId}?focus=${o.commentId}`;
  const snippet = `${course?.title ?? "課程"}：${o.body.replace(/\s+/g, " ").slice(0, 80)}`;
  const who = s.guest ? `${s.name}（訪客）` : s.name;
  const done = o.done ?? new Set<string>();
  done.add(s.sub);
  const out: D1PreparedStatement[] = [];
  if (fresh.length) {
    const want = new Set(fresh.map(nameKey));
    const links = (await db.prepare("SELECT name_key, member_sub FROM sharer_links").all<{ name_key: string; member_sub: string }>()).results.filter((r) => want.has(r.name_key));
    for (const r of links) {
      if (done.has(r.member_sub)) continue;
      done.add(r.member_sub);
      out.push(notify(db, { sub: r.member_sub }, "comment", `${who} 在留言中提到你`, snippet, link));
    }
  }
  // 被回覆的是訪客：訪客沒有通知頁，不通知。
  if (o.replyTo && !done.has(o.replyTo) && !isGuestSub(o.replyTo)) {
    done.add(o.replyTo);
    out.push(notify(db, { sub: o.replyTo }, "comment", `${who} 回覆了你的留言`, snippet, link));
  }
  return out;
}

/** 這門課主辦中心的中心卡管理員（同中心的會長、音控，或可修改別人課程的小編）與超級管理員：可以刪除這門課的任何留言。 */
export async function canModerateCourse(ctx: Ctx, courseId: string): Promise<boolean> {
  const r = await rightsOf(ctx);
  if (r.admin) return true;
  if (!(r.staff || r.editor?.editOthers)) return false;
  const c = await ctx.db.prepare("SELECT host_center_key FROM courses WHERE id = ?").bind(courseId).first<{ host_center_key: string | null }>();
  return !!c?.host_center_key && r.centerKeys.has(c.host_center_key);
}

/**
 * 留言者的獎銜與中心（向中央會員系統整批讀，只放記憶體快取 10 分鐘、不存資料庫；登入者本人直接用登入資料）。
 * 中央沒開放、讀不到或太慢就是空的，留言照樣顯示。
 */
export type AuthorInfo = { rank: string; center: string; badge?: string | null; badgeArt?: RankBadgeArt | null };
export async function authorInfo(ctx: Ctx, s: Session | null, subs: string[]): Promise<Map<string, AuthorInfo>> {
  const secret = ctx.env.CENTRAL_SERVICE_SECRET;
  // 訪客的留言沒有獎銜、中心，不向中央查。
  const members = [...new Set(subs)].filter((x) => !isGuestSub(x));
  const others = members.filter((x) => x !== s?.sub);
  const out = new Map<string, AuthorInfo>();
  if (s) out.set(s.sub, { rank: s.kind === "central" ? (s.rankLabel ?? "") : "", center: s.center?.label ?? "" });
  // 自己的獎銜：登入資料裡常常沒帶獎銜名稱（杜杜龍 2026-12-10 回報自己的留言少了獎銜），和別人一樣向中央查；
  // 獎章圖（頭像正下方，杜杜龍 2026-12-10）登入資料沒有，所以每個會員都查。
  const needRank = members;
  if (!needRank.length || !secret) return out;
  const [centers] = await Promise.all([others.length ? lookupCenterLabels(secret, others).catch(() => new Map<string, string>()) : new Map<string, string>(), prefetchMemberFields(secret, needRank, ["rank"]).catch(() => undefined)]);
  // 獎章樣式只有自己看得到（串接指令 2026-12-09.13；杜杜龍 2026-12-10 回報留言板沒跟著設定頁換款式）：別人的獎章換成「看的人」自己選的那一套。
  const viewer = s?.kind === "central" ? await viewerBadgeLookup(s.token, s.sub).catch(() => null) : null;
  const ranks = await Promise.all(needRank.map(async (sub) => [sub, restyleRank(await lookupSharerRank(secret, sub).catch(() => null), viewer)] as const));
  for (const [sub, r] of ranks) out.set(sub, { rank: r?.rankLabel || out.get(sub)?.rank || "", center: sub === s?.sub ? (out.get(sub)?.center ?? "") : (centers.get(sub) ?? ""), badge: r?.rankBadge ?? null, badgeArt: r?.rankBadgeArt ?? null });
  return out;
}

/** 留言者是不是分享者（杜杜龍 2026-12-10：分享者的名字點了冒出「認識他」）：sharer_links 綁定的分享者名字（會員編號 → 分享者名字）。 */
export async function sharerNamesOf(db: D1Database, subs: string[]): Promise<Map<string, string>> {
  const list = [...new Set(subs)].filter((x) => x && !isGuestSub(x));
  if (!list.length) return new Map();
  const { results } = await db.prepare(`SELECT member_sub, sharer_name FROM sharer_links WHERE member_sub IN (${list.map(() => "?").join(",")}) ORDER BY created_at`).bind(...list).all<{ member_sub: string; sharer_name: string }>();
  const out = new Map<string, string>();
  for (const r of results) if (!out.has(r.member_sub) && r.sharer_name.trim()) out.set(r.member_sub, r.sharer_name.trim());
  return out;
}

/** 解析存在資料庫的 mentions 欄位。 */
export function parseMentions(raw: string | null | undefined): string[] {
  try {
    const v = JSON.parse(raw || "[]");
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
}
