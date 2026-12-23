/**
 * 課程留言板：列出留言（2026-12-23 從 keywords.ts 搬出來；規則見 docs/rules/comments.md）。
 *
 * 留言以「每一筆教材」為單位（杜杜龍 2026-12-23）：
 * - 短影音的留言面板只看那一筆教材的留言（lessonId）；同一支影片、同一段起訖秒數放在別門課的那一筆也算同一筆（material-share.ts）。
 * - 課程頁最下面的留言板＝這門課所有教材的留言（含連結區塊帶進來的教材）＋「整門課程」的留言，每一則標出是哪一筆教材的。
 * - 教材已經刪掉的留言留在課程頁；教材搬到別門課，留言跟著教材走。
 */
import type { CourseComment } from "../contract.ts";
import { type AuthorInfo, authorInfo, canModerateCourse, isGuestSub, parseMentions, sharerKeys, sharerLinksOf, viewerSub } from "./comments.ts";
import { type Ctx, fail } from "./base.ts";
import { COURSE_MATERIALS } from "./material-share.ts";

export type CommentRow = { id: string; course_id: string; member_sub: string; member_name: string; body: string; status: "visible" | "hidden"; created_at: string; reports?: number; course_title?: string; parent_id?: string | null; edited_at?: string | null; mentions?: string | null; avatar?: string | null; likes?: number; liked?: number; pinned_at?: string | null };
/** 這則留言屬於哪一筆教材：id 沒有＝看的這門課裡已經沒有那一筆，不能跳過去。 */
type Source = { id?: string; title?: string; at?: number; whole?: boolean };
type Extra = { info?: AuthorInfo; moderator?: boolean; sharer?: string; source?: Source; canPin?: boolean; bySharer?: boolean };

export const toComment = (r: CommentRow, s: { sub: string }, extra?: Extra): CourseComment => ({
  id: r.id,
  courseId: r.course_id,
  authorName: r.member_name,
  mine: !!s.sub && r.member_sub === s.sub,
  ...(isGuestSub(r.member_sub) ? { guest: true } : {}),
  body: r.body,
  hidden: r.status === "hidden",
  createdAt: r.created_at,
  ...(r.parent_id ? { parentId: r.parent_id } : {}),
  ...(r.edited_at ? { editedAt: r.edited_at } : {}),
  ...(r.mentions && r.mentions !== "[]" ? { mentions: parseMentions(r.mentions) } : {}),
  ...(r.avatar ? { authorAvatar: r.avatar } : {}),
  ...(r.member_sub && !isGuestSub(r.member_sub) ? { authorSub: r.member_sub } : {}),
  ...(extra?.source?.id ? { lessonId: extra.source.id } : {}),
  ...(extra?.source?.title ? { lessonTitle: extra.source.title } : {}),
  ...(extra?.source?.at ? { atSec: extra.source.at } : {}),
  ...(extra?.source?.whole ? { whole: true } : {}),
  ...(r.pinned_at ? { pinned: true } : {}),
  ...(extra?.canPin ? { canPin: true } : {}),
  ...(extra?.bySharer ? { bySharer: true } : {}),
  ...(extra?.info?.rank ? { authorRank: extra.info.rank } : {}),
  ...(extra?.info?.center ? { authorCenter: extra.info.center } : {}),
  ...(extra?.info?.badge ? { authorBadge: extra.info.badge, authorBadgeArt: extra.info.badgeArt ?? null } : {}),
  ...(extra?.sharer ? { authorSharer: extra.sharer } : {}),
  ...(extra ? { canEdit: !!s.sub && r.member_sub === s.sub, canDelete: (!!s.sub && r.member_sub === s.sub) || !!extra.moderator } : {}),
  ...(r.reports !== undefined ? { reports: r.reports, courseTitle: r.course_title } : {}),
  ...(r.likes !== undefined ? { likes: r.likes, liked: !!r.liked } : {}), // 按讚數、我按過讚沒（杜杜龍 2026-12-10）
});

/** 留言板全面開放（杜杜龍 2026-12-10）：會員、訪客都可以看與留言；只檢查課程存在而且不是草稿（草稿只有超級管理員）。 */
export async function requireCourseForComments(ctx: Ctx, courseId: string): Promise<void> {
  const c = await ctx.db.prepare("SELECT status FROM courses WHERE id = ?").bind(courseId).first<{ status: string }>();
  // 未上架的課程不開放留言；下架封存的課程照常可以看與留言。
  if (!c || (c.status === "draft" && ctx.session?.role !== "admin")) fail(404, "not_found", "找不到這門課程");
}

type ListRow = CommentRow & {
  lesson_id: string | null;
  at_sec: number | null;
  /** 看的這門課裡的那一筆教材（同一筆的別的地方留的言，也對到這門課的這一筆）。 */
  k_id: string | null;
  k_title: string | null;
  k_start: number | null;
  k_end: number | null;
  k_sharer: string | null;
  k_extra: string | null;
  k_own: number | null;
};

/** 留言清單：lessonId 有給＝只看那一筆教材（短影音）；沒給＝整門課（課程頁最下面）。置頂的在最前面，其餘新的在前。 */
export async function listComments(ctx: Ctx, courseId: string, lessonId?: string | null): Promise<CourseComment[]> {
  // 課程檢查與留言查詢同時送出（2026-12-14 健康檢查：少一趟資料庫）；課程不能看時照樣丟錯，查到的留言不會回傳。
  const gate = requireCourseForComments(ctx, courseId);
  const s = ctx.session;
  const me = viewerSub(ctx); // 會員或訪客編號（判斷「我的留言」）
  // scope＝要看哪些教材；同一門課放了兩筆一樣的教材時，留言本來就在這門課的那一筆優先（own），否則取自己課的、再來是連結區塊的。
  const scope = lessonId ? "SELECT share_key, id, title, start_seconds, end_seconds, sharer, extra_sharers, 1 AS own FROM lessons WHERE id = ?4 AND course_id = ?1 AND kind <> 'section'" : COURSE_MATERIALS;
  // 一般會員看不到被隱藏的留言與自己封鎖的人；管理員看得到全部。
  // 頭像＝本站記的最新頭像（member_profiles）；獎銜、中心向中央讀（只放記憶體）；刪除權限＝本人、這門課主辦中心的中心卡管理員、超級管理員（杜杜龍 2026-12-10）。
  const [, { results }, moderator, myLinks] = await Promise.all([
    gate,
    ctx.db
      .prepare(
        `WITH scope AS (${scope}), one AS (SELECT share_key, id, title, start_seconds, end_seconds, sharer, extra_sharers, MAX(own) AS own FROM scope GROUP BY share_key),
         ids AS (SELECT c.id, o.share_key FROM one o JOIN lessons z ON z.share_key = o.share_key JOIN course_comments c ON c.lesson_id = z.id
           ${lessonId ? "" : "UNION ALL SELECT c.id, NULL FROM course_comments c WHERE c.course_id = ?1 AND (c.lesson_id IS NULL OR NOT EXISTS (SELECT 1 FROM lessons z WHERE z.id = c.lesson_id))"})
         SELECT c.id, c.course_id, c.member_sub, c.member_name, c.body, c.status, c.created_at, c.parent_id, c.edited_at, c.mentions, c.lesson_id, c.at_sec, c.pinned_at, p.avatar AS avatar,
           COALESCE(e.id, o.id) AS k_id, COALESCE(e.title, o.title) AS k_title, o.start_seconds AS k_start, o.end_seconds AS k_end, o.sharer AS k_sharer, o.extra_sharers AS k_extra, o.own AS k_own,
           (SELECT COUNT(*) FROM comment_likes k WHERE k.comment_id = c.id) AS likes, EXISTS (SELECT 1 FROM comment_likes k WHERE k.comment_id = c.id AND k.liker_sub = ?3) AS liked
         FROM ids JOIN course_comments c ON c.id = ids.id LEFT JOIN one o ON o.share_key = ids.share_key LEFT JOIN lessons e ON e.id = c.lesson_id AND e.course_id = ?1
           LEFT JOIN member_profiles p ON p.sub = c.member_sub
         WHERE ?2 = 'admin' OR (c.status = 'visible' AND NOT EXISTS (SELECT 1 FROM comment_blocks b WHERE b.member_sub = ?3 AND b.blocked_sub = c.member_sub))
         ORDER BY c.pinned_at IS NULL, c.pinned_at DESC, c.created_at DESC LIMIT 300`,
      )
      .bind(courseId, s?.role ?? "guest", me, ...(lessonId ? [lessonId] : []))
      .all<ListRow>(),
    canModerateCourse(ctx, courseId),
    sharerLinksOf(ctx.db, s ? [s.sub] : []),
  ]);
  const subs = results.map((r) => r.member_sub);
  const [info, links] = await Promise.all([authorInfo(ctx, s, subs), sharerLinksOf(ctx.db, subs)]);
  const mineKeys = s ? myLinks.get(s.sub)?.keys : undefined;
  // 自己的頭像用登入資料（剛換的頭像馬上看得到）。
  const myAvatar = s?.kind === "central" ? s.avatarUrl : null;
  return results.map((r) => {
    const keys = r.k_id ? sharerKeys(r.k_sharer, r.k_extra) : [];
    const has = (set: Set<string> | undefined) => !!set && keys.some((k) => set.has(k));
    const mod = moderator && (s?.role === "admin" || r.course_id === courseId || r.k_own === 1); // 連結區塊帶進來的別門課教材：由那門課的管理員管
    // 教材後來改了起訖秒數、時間點落在外面：不顯示時間（按下去也播不到）。
    const at = r.at_sec != null && r.at_sec >= (r.k_start ?? 0) && (r.k_end == null || r.at_sec <= r.k_end) ? r.at_sec - (r.k_start ?? 0) : undefined;
    const source: Source = r.k_id ? { id: r.k_id, title: r.k_title ?? "", ...(at !== undefined ? { at } : {}) } : r.lesson_id ? {} : { whole: true };
    return toComment(r.member_sub === me && myAvatar ? { ...r, avatar: myAvatar } : r, { sub: me }, { info: info.get(r.member_sub), moderator: mod, sharer: links.get(r.member_sub)?.name, source, bySharer: has(links.get(r.member_sub)?.keys), canPin: !r.parent_id && (mod || has(mineKeys)) });
  });
}

/** 寫入（留言、編輯、置頂）之後要回傳哪一份清單：網址帶 course、lesson＝照畫面正在看的那一份；沒帶＝留言所屬的課程。 */
export const listAgain = (ctx: Ctx, courseId: string): Promise<CourseComment[]> => {
  const q = ctx.url.searchParams;
  return listComments(ctx, q.get("course") || courseId, q.get("lesson"));
};
