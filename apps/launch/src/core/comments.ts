/**
 * 課程留言板升級（杜杜龍 2026-12-10）：回覆、編輯、刪除權限、@ 標記分享者與通知、留言者頭像＋獎銜＋中心。
 * 列出留言、新增留言的路由在 routes/courses.ts；這裡放共用的判斷，keywords.ts 的 listComments 也用這裡的補資料。
 */
import { lookupCenterLabels, lookupSharerRank, prefetchMemberFields } from "../central.ts";
import type { D1Database, D1PreparedStatement } from "../d1.ts";
import { type Ctx, type Session, notify } from "./base.ts";
import { rightsOf } from "./course-admin.ts";
import { nameKey, sharerIndex } from "./sharers.ts";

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
export async function commentNotices(db: D1Database, s: Session, o: { courseId: string; commentId: string; body: string; mentions: string[]; before?: string[]; replyTo?: string | null }): Promise<D1PreparedStatement[]> {
  const fresh = o.mentions.filter((n) => !(o.before ?? []).includes(n));
  const course = await db.prepare("SELECT title FROM courses WHERE id = ?").bind(o.courseId).first<{ title: string }>();
  const link = `/comments/${o.courseId}?focus=${o.commentId}`;
  const snippet = `${course?.title ?? "課程"}：${o.body.replace(/\s+/g, " ").slice(0, 80)}`;
  const done = new Set<string>([s.sub]);
  const out: D1PreparedStatement[] = [];
  if (fresh.length) {
    const want = new Set(fresh.map(nameKey));
    const links = (await db.prepare("SELECT name_key, member_sub FROM sharer_links").all<{ name_key: string; member_sub: string }>()).results.filter((r) => want.has(r.name_key));
    for (const r of links) {
      if (done.has(r.member_sub)) continue;
      done.add(r.member_sub);
      out.push(notify(db, { sub: r.member_sub }, "comment", `${s.name} 在留言中提到你`, snippet, link));
    }
  }
  if (o.replyTo && !done.has(o.replyTo)) out.push(notify(db, { sub: o.replyTo }, "comment", `${s.name} 回覆了你的留言`, snippet, link));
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
export async function authorInfo(ctx: Ctx, s: Session, subs: string[]): Promise<Map<string, { rank: string; center: string }>> {
  const secret = ctx.env.CENTRAL_SERVICE_SECRET;
  const others = [...new Set(subs)].filter((x) => x !== s.sub);
  const out = new Map<string, { rank: string; center: string }>();
  out.set(s.sub, { rank: s.kind === "central" ? (s.rankLabel ?? "") : "", center: s.center?.label ?? "" });
  if (!others.length || !secret) return out;
  const [centers] = await Promise.all([lookupCenterLabels(secret, others).catch(() => new Map<string, string>()), prefetchMemberFields(secret, others, ["rank"]).catch(() => undefined)]);
  const ranks = await Promise.all(others.map(async (sub) => [sub, (await lookupSharerRank(secret, sub).catch(() => null))?.rankLabel ?? ""] as const));
  for (const [sub, rank] of ranks) out.set(sub, { rank, center: centers.get(sub) ?? "" });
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
