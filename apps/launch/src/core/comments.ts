/**
 * 課程留言板升級（杜杜龍 2026-12-10）：回覆、編輯、刪除權限、@ 標記分享者與通知、留言者頭像＋獎銜＋中心。
 * 新增、編輯、刪除、置頂的路由在 routes/comments.ts；列出留言在 core/comment-list.ts；這裡放共用的判斷與通知。
 */
import { lookupCenterLabels, lookupSharerRank, prefetchMemberFields, restyleRank, viewerBadgeLookup } from "../central.ts";
import type { D1Database, D1PreparedStatement } from "../d1.ts";
import { type Ctx, type Session, fail, notify, notifyMerged } from "./base.ts";
import type { RankBadgeArt } from "../contract.ts";
import { rightsOf } from "./course-admin.ts";
import { parseExtraSharers } from "./course-fields.ts";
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

/** 留言通知要用到的「這筆教材是誰分享的」（杜杜龍 2026-12-23）：names＝分享者名字的比對鍵；key＝同一筆教材的代號（通知合併用）。 */
export type CommentedMaterial = { key: string; title: string; names: string[] };
/**
 * 留言通知：被 @ 標記、已綁定會員的分享者，被回覆的那則留言的作者，以及這筆教材的分享者（同一個人只通知一次，不通知自己）。
 * 只通知「新增」的標記（編輯時舊的已通知過）。連結＝完整留言板並強調這一則。
 * 分享者的通知盡量不打擾：同一筆教材 24 小時內併成同一則、只推播一次；只有主留言才通知（回覆由被回覆的人收）。
 */
export async function commentNotices(db: D1Database, s: { sub: string; name: string; guest?: boolean }, o: { courseId: string; commentId: string; body: string; mentions: string[]; before?: string[]; replyTo?: string | null; /** 別的留言板（Line儲存櫃檔案頁）：通知連結與標題。 */ link?: string; title?: string; /** 已通知的人（呼叫端拿來避免重複通知）。 */ done?: Set<string>; material?: CommentedMaterial | null }): Promise<D1PreparedStatement[]> {
  const fresh = o.mentions.filter((n) => !(o.before ?? []).includes(n));
  const at = new Set(fresh.map(nameKey));
  const shared = new Set(o.replyTo ? [] : (o.material?.names ?? []));
  const [course, links] = await Promise.all([
    o.title === undefined ? db.prepare("SELECT title FROM courses WHERE id = ?").bind(o.courseId).first<{ title: string }>() : { title: o.title },
    at.size || shared.size
      ? db.prepare("SELECT name_key, member_sub FROM sharer_links WHERE name_key IN (SELECT value FROM json_each(?))").bind(JSON.stringify([...at, ...shared])).all<{ name_key: string; member_sub: string }>().then((r) => r.results)
      : [],
  ]);
  const link = o.link ?? `/comments/${o.courseId}?focus=${o.commentId}`;
  const text = o.body.replace(/\s+/g, " ").slice(0, 80);
  const snippet = `${course?.title ?? "課程"}：${text}`;
  const who = s.guest ? `${s.name}（訪客）` : s.name;
  const done = o.done ?? new Set<string>();
  done.add(s.sub);
  const out: D1PreparedStatement[] = [];
  const once = (sub: string, send: () => D1PreparedStatement[]) => {
    if (done.has(sub)) return;
    done.add(sub);
    out.push(...send());
  };
  for (const r of links) if (at.has(r.name_key)) once(r.member_sub, () => [notify(db, { sub: r.member_sub }, "comment", `${who} 在留言中提到你`, snippet, link)]);
  // 被回覆的是訪客：訪客沒有通知頁，不通知。
  if (o.replyTo && !isGuestSub(o.replyTo)) once(o.replyTo, () => [notify(db, { sub: o.replyTo! }, "comment", `${who} 回覆了你的留言`, snippet, link)]);
  for (const r of links) if (shared.has(r.name_key)) once(r.member_sub, () => notifyMerged(db, r.member_sub, "comment", `cmt:${o.material!.key}`, 24 * 60, `${who} 在你分享的教材留言`, `「${o.material!.title}」：${text}`, link));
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
 * 可不可以管理某一則留言（刪除、置頂）：留言所屬的課程，或這筆教材（含同一支影片放在別處的那一筆）所在的任何一門課，主辦中心的管理員都可以；超級管理員全部可以。
 */
export async function canModerateComment(ctx: Ctx, c: { course_id: string; lesson_id: string | null }): Promise<boolean> {
  const r = await rightsOf(ctx);
  if (r.admin) return true;
  if (!(r.staff || r.editor?.editOthers) || !r.centerKeys.size) return false;
  return !!(await ctx.db
    .prepare(
      `SELECT 1 AS ok FROM courses WHERE host_center_key IN (SELECT value FROM json_each(?1))
       AND (id = ?2 OR id IN (SELECT z.course_id FROM lessons a JOIN lessons z ON z.share_key = a.share_key WHERE a.id = ?3)) LIMIT 1`,
    )
    .bind(JSON.stringify([...r.centerKeys]), c.course_id, c.lesson_id)
    .first());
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

/**
 * 會員綁定的分享者名字（sharer_links；會員編號 → 名字＋所有綁定名字的比對鍵）。
 * 名字給「認識他」用（杜杜龍 2026-12-10）；比對鍵用來判斷「這位是不是這筆教材的分享者」（分享者標籤、置頂權限，杜杜龍 2026-12-23）。
 */
export async function sharerLinksOf(db: D1Database, subs: string[]): Promise<Map<string, { name: string; keys: Set<string> }>> {
  const list = [...new Set(subs)].filter((x) => x && !isGuestSub(x));
  if (!list.length) return new Map();
  const { results } = await db.prepare("SELECT member_sub, sharer_name, name_key FROM sharer_links WHERE member_sub IN (SELECT value FROM json_each(?)) ORDER BY created_at").bind(JSON.stringify(list)).all<{ member_sub: string; sharer_name: string; name_key: string }>();
  const out = new Map<string, { name: string; keys: Set<string> }>();
  for (const r of results) {
    if (!r.sharer_name.trim()) continue;
    const one = out.get(r.member_sub);
    if (one) one.keys.add(r.name_key);
    else out.set(r.member_sub, { name: r.sharer_name.trim(), keys: new Set([r.name_key]) });
  }
  return out;
}

/** 一筆教材的分享者名字（第一位＋其他分享者）的比對鍵。 */
export const sharerKeys = (sharer: string | null | undefined, extra: string | null | undefined): string[] => [sharer ?? "", ...parseExtraSharers(extra ?? "[]").map((x) => x.name)].map((n) => nameKey(n)).filter(Boolean);

/** 這位會員是不是這筆教材的分享者（同一支影片放在好幾個地方，任何一處寫他是分享者都算）。 */
export async function isMaterialSharer(db: D1Database, sub: string, lessonId: string): Promise<boolean> {
  const [links, { results }] = await Promise.all([
    sharerLinksOf(db, [sub]),
    db.prepare("SELECT z.sharer, z.extra_sharers FROM lessons a JOIN lessons z ON z.share_key = a.share_key WHERE a.id = ?").bind(lessonId).all<{ sharer: string | null; extra_sharers: string | null }>(),
  ]);
  const keys = links.get(sub)?.keys;
  return !!keys && results.some((r) => sharerKeys(r.sharer, r.extra_sharers).some((k) => keys.has(k)));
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
