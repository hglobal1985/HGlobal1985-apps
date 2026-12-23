/** 行動大學 API 路由：課程留言板（2026-12-23 從 courses.ts 拆出；規則見 docs/rules/comments.md）。 */
import { COURSE_MATERIALS, adminSubs, fail, iso, listAgain, listComments, notifyEach, readJson, requireCourseForComments, requireMember, text } from "../api-core.ts";
import type { Handler } from "../api-core.ts";
import { audit } from "../core/base.ts";
import { canModerateComment, commentNotices, commenter, findMentions, isMaterialSharer, parseMentions, sharerKeys } from "../core/comments.ts";
import { sharerNameHints } from "../core/sharers.ts";
import { netHash } from "../usage.ts";

/** 留言當下播到第幾秒：不到 3 秒（等於還沒開始看）、已經看到結尾就不記，免得點了跳到沒有意義的地方。 */
function commentSecond(at: unknown, l: { start_seconds: number | null; end_seconds: number | null }): number | null {
  if (typeof at !== "number" || !Number.isFinite(at)) return null;
  const sec = Math.floor(at);
  if (sec - (l.start_seconds ?? 0) < 3 || sec > 86_400) return null;
  return l.end_seconds && sec >= l.end_seconds - 1 ? null : sec;
}

export const commentRoutes: [string, RegExp, Handler][] = [
  // ?lesson=教材編號＝只看那一筆教材的留言（短影音）；不帶＝整門課所有教材的留言（課程頁）。
  ["GET", /^\/courses\/([\w-]+)\/comments$/, async (ctx, [id]) => listComments(ctx, id!, ctx.url.searchParams.get("lesson"))],
  [
    "POST",
    /^\/courses\/([\w-]+)\/comments$/,
    async (ctx, [courseId]) => {
      // 會員、訪客都可以留言，不需審查（杜杜龍 2026-12-10）；訪客用瀏覽器記住的訪客編號＋自己填的稱呼。
      await requireCourseForComments(ctx, courseId!);
      const input = await readJson<{ body?: unknown; parentId?: unknown; lessonId?: unknown; /** 播到影片的第幾秒（影片原始秒數）。 */ at?: unknown; guestName?: unknown }>(ctx.req);
      const s = commenter(ctx, input.guestName);
      const body = text(input.body, 500) || fail(400, "empty", "請輸入留言內容");
      const since = iso(new Date(Date.now() - 600_000));
      // 頻率限制：同一個人 10 分鐘最多 10 則；訪客另外限制同一個網路 10 分鐘最多 10 則（換訪客編號也算同一個網路，防洗版）。
      const net = s.guest ? await netHash(ctx.req.headers.get("cf-connecting-ip") ?? "") : null;
      const recent = await ctx.db.prepare("SELECT COUNT(*) AS n FROM course_comments WHERE (member_sub = ? OR (? IS NOT NULL AND net_hash = ?)) AND created_at > ?").bind(s.sub, net, net, since).first<{ n: number }>();
      if ((recent?.n ?? 0) >= 10) fail(429, "too_many", "留言太頻繁了，請稍後再試");
      // 回覆（杜杜龍 2026-12-10）：只有一層，回覆「回覆」時掛在同一則主留言底下；通知被回覆的那個人。
      // 回覆一律跟著主留言的教材（杜杜龍 2026-12-23）；主留言可以是同一支影片在別門課留的（這門課看得到的都能回覆）。
      type Parent = { id: string; parent_id: string | null; member_sub: string; course_id: string; lesson_id: string | null };
      const wanted = typeof input.parentId === "string" && input.parentId ? input.parentId : null;
      // 附上的教材（杜杜龍 2026-12-10）：留言當下正在播放或暫停的那一筆；不是這門課看得到的（或是區塊）就不存，留言照常送出。
      const [parent, lesson, mentions] = await Promise.all([
        wanted
          ? ctx.db
              .prepare(`SELECT p.id, p.parent_id, p.member_sub, p.course_id, p.lesson_id FROM course_comments p WHERE p.id = ?2 AND (p.course_id = ?1 OR EXISTS (SELECT 1 FROM lessons a JOIN (${COURSE_MATERIALS}) m ON m.share_key = a.share_key WHERE a.id = p.lesson_id))`)
              .bind(courseId, wanted)
              .first<Parent>()
          : null,
        // 清單卡「連結進來的區塊」裡的教材屬於別門課（杜杜龍 2026-12-10）：那門課有上架就可以附上。
        !wanted && typeof input.lessonId === "string" && input.lessonId
          ? ctx.db
              .prepare("SELECT l.id, l.course_id, l.title, l.share_key, l.start_seconds, l.end_seconds, l.sharer, l.extra_sharers FROM lessons l JOIN courses k ON k.id = l.course_id WHERE l.id = ? AND l.kind != 'section' AND (l.course_id = ? OR k.status <> 'draft')")
              .bind(input.lessonId, courseId)
              .first<{ id: string; course_id: string; title: string; share_key: string; start_seconds: number | null; end_seconds: number | null; sharer: string | null; extra_sharers: string | null }>()
          : null,
        findMentions(ctx.db, body),
      ]);
      if (wanted && !parent) return fail(404, "not_found", "要回覆的留言已經不存在");
      // 留言存在教材自己所屬的課程底下（連結區塊帶進來的教材＝它原本那門課），那筆教材在哪裡都看得到同一批留言。
      const home = parent ? { course: parent.course_id, lesson: parent.lesson_id } : { course: lesson?.course_id ?? courseId!, lesson: lesson?.id ?? null };
      const id = crypto.randomUUID();
      await ctx.db.batch([
        ctx.db
          .prepare("INSERT INTO course_comments (id, course_id, member_sub, member_name, body, created_at, parent_id, mentions, lesson_id, net_hash, at_sec) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)")
          .bind(id, home.course, s.sub, s.name, body, iso(), parent ? (parent.parent_id ?? parent.id) : null, JSON.stringify(mentions), home.lesson, net, lesson ? commentSecond(input.at, lesson) : null),
        ...(await commentNotices(ctx.db, s, { courseId: courseId!, commentId: id, body, mentions, replyTo: parent?.member_sub ?? null, material: lesson ? { key: lesson.share_key, title: lesson.title, names: sharerKeys(lesson.sharer, lesson.extra_sharers) } : null })),
      ]);
      return listAgain(ctx, courseId!);
    },
  ],
  [
    "DELETE",
    /^\/comments\/([\w-]+)$/,
    async (ctx, [id]) => {
      // 刪除：本人（訪客＝同一個瀏覽器），或這門課主辦中心的中心卡管理員、超級管理員（杜杜龍 2026-12-10）；主留言刪除時底下的回覆一起刪。
      const s = commenter(ctx);
      const c = await ctx.db.prepare("SELECT course_id, lesson_id, member_sub FROM course_comments WHERE id = ?").bind(id).first<{ course_id: string; lesson_id: string | null; member_sub: string }>();
      if (!c) return fail(404, "not_found", "找不到這則留言");
      const own = c.member_sub === s.sub;
      if (!own && !(await canModerateComment(ctx, c))) fail(403, "forbidden", "只能刪除自己的留言");
      await ctx.db.batch([
        ctx.db.prepare("DELETE FROM comment_likes WHERE comment_id IN (SELECT id FROM course_comments WHERE id = ? OR parent_id = ?)").bind(id, id),
        ctx.db.prepare("DELETE FROM course_comments WHERE id = ? OR parent_id = ?").bind(id, id),
        ...(own ? [] : [audit(ctx.db, s.sub, "comment.delete", "comment", id)]),
      ]);
      return { ok: true };
    },
  ],
  [
    "PATCH",
    /^\/comments\/([\w-]+)$/,
    async (ctx, [id]) => {
      // 編輯自己的留言（杜杜龍 2026-12-10）：只有本人（訪客＝同一個瀏覽器）；新加的 @ 標記才通知。
      const s = commenter(ctx);
      const c = await ctx.db.prepare("SELECT course_id, member_sub, member_name, mentions FROM course_comments WHERE id = ?").bind(id).first<{ course_id: string; member_sub: string; member_name: string; mentions: string }>();
      if (!c) return fail(404, "not_found", "找不到這則留言");
      if (c.member_sub !== s.sub) fail(403, "forbidden", "只能編輯自己的留言");
      const body = text((await readJson<{ body?: unknown }>(ctx.req)).body, 500) || fail(400, "empty", "請輸入留言內容");
      const mentions = await findMentions(ctx.db, body);
      await ctx.db.batch([
        ctx.db.prepare("UPDATE course_comments SET body = ?, mentions = ?, edited_at = ? WHERE id = ?").bind(body, JSON.stringify(mentions), iso(), id),
        ...(await commentNotices(ctx.db, { ...s, name: s.guest ? c!.member_name : s.name }, { courseId: c!.course_id, commentId: id, body, mentions, before: parseMentions(c!.mentions) })),
      ]);
      return listAgain(ctx, c.course_id);
    },
  ],
  [
    "POST",
    /^\/comments\/([\w-]+)\/pin$/,
    async (ctx, [id]) => {
      // 置頂（杜杜龍 2026-12-23）：這筆教材的分享者、主辦中心的管理員、超級管理員；只有主留言，同一筆教材最多一則（置頂新的，舊的自動取消）。
      const s = requireMember(ctx);
      const c = await ctx.db.prepare("SELECT course_id, lesson_id, parent_id FROM course_comments WHERE id = ? AND status = 'visible'").bind(id).first<{ course_id: string; lesson_id: string | null; parent_id: string | null }>();
      if (!c) return fail(404, "not_found", "找不到這則留言");
      if (c.parent_id) fail(400, "reply", "回覆不能置頂");
      if (!(await canModerateComment(ctx, c)) && !(c.lesson_id && (await isMaterialSharer(ctx.db, s.sub, c.lesson_id)))) fail(403, "forbidden", "只有這筆教材的分享者或管理員可以置頂");
      const on = (await readJson<{ on?: unknown }>(ctx.req)).on !== false;
      await ctx.db.batch([
        ...(on
          ? [
              ctx.db
                .prepare(
                  `UPDATE course_comments SET pinned_at = NULL, pinned_by = NULL WHERE pinned_at IS NOT NULL AND ${c.lesson_id ? "lesson_id IN (SELECT z.id FROM lessons a JOIN lessons z ON z.share_key = a.share_key WHERE a.id = ?1)" : "course_id = ?1 AND lesson_id IS NULL"}`,
                )
                .bind(c.lesson_id ?? c.course_id),
            ]
          : []),
        ctx.db.prepare("UPDATE course_comments SET pinned_at = ?, pinned_by = ? WHERE id = ?").bind(on ? iso() : null, on ? s.sub : null, id),
      ]);
      return listAgain(ctx, c.course_id);
    },
  ],
  [
    "GET",
    /^\/comments\/mention-hints$/,
    async (ctx) => {
      // 留言的 @ 標記選單（杜杜龍 2026-12-10）：資料庫裡的分享者名字（已綁定會員的排前面，被標記的人會收到通知）；訪客也可以用（留言板全面開放）。
      const q = (ctx.url.searchParams.get("q") ?? "").trim().slice(0, 20);
      return sharerNameHints(ctx.db, ctx.env, q);
    },
  ],
  [
    "POST",
    /^\/comments\/([\w-]+)\/like$/,
    async (ctx, [id]) => {
      // 留言按讚（杜杜龍 2026-12-10）：會員、訪客都可以；body.like＝true 按讚、false 收回（重複按不會重複算）。回傳最新的讚數。
      const s = commenter(ctx);
      const c = await ctx.db.prepare("SELECT course_id FROM course_comments WHERE id = ? AND status = 'visible'").bind(id).first<{ course_id: string }>();
      if (!c) return fail(404, "not_found", "找不到這則留言");
      await requireCourseForComments(ctx, c.course_id);
      const like = (await readJson<{ like?: unknown }>(ctx.req)).like !== false;
      await (like
        ? ctx.db.prepare("INSERT OR IGNORE INTO comment_likes (comment_id, liker_sub) VALUES (?, ?)").bind(id, s.sub)
        : ctx.db.prepare("DELETE FROM comment_likes WHERE comment_id = ? AND liker_sub = ?").bind(id, s.sub)
      ).run();
      const n = await ctx.db.prepare("SELECT COUNT(*) AS n FROM comment_likes WHERE comment_id = ?").bind(id).first<{ n: number }>();
      return { liked: like, likes: n?.n ?? 0 };
    },
  ],
  [
    "POST",
    /^\/comments\/([\w-]+)\/report$/,
    async (ctx, [id]) => {
      const s = requireMember(ctx);
      const c = await ctx.db.prepare("SELECT c.member_sub, c.body, k.title FROM course_comments c JOIN courses k ON k.id = c.course_id WHERE c.id = ? AND c.status = 'visible'").bind(id).first<{ member_sub: string; body: string; title: string }>();
      if (!c) return fail(404, "not_found", "找不到這則留言");
      if (c.member_sub === s.sub) fail(400, "own_comment", "不能檢舉自己的留言");
      const reason = text((await readJson<{ reason?: unknown }>(ctx.req)).reason, 200) ?? "";
      const first = !(await ctx.db.prepare("SELECT 1 AS ok FROM comment_reports WHERE comment_id = ? LIMIT 1").bind(id).first());
      await ctx.db.batch([
        ctx.db.prepare("INSERT OR IGNORE INTO comment_reports (comment_id, reporter_sub, reason) VALUES (?, ?, ?)").bind(id, s.sub, reason),
        // 同一則留言只在第一次被檢舉時通知總部，避免洗版。
        ...(first ? notifyEach(ctx.db, await adminSubs(ctx.db), "task", "有留言被檢舉", `${c.title}：${c.body.slice(0, 60)}`, "/admin/comments") : []),
      ]);
      return { ok: true };
    },
  ],
  [
    "POST",
    /^\/comments\/([\w-]+)\/block$/,
    async (ctx, [id]) => {
      const s = requireMember(ctx);
      const c = await ctx.db.prepare("SELECT member_sub FROM course_comments WHERE id = ?").bind(id).first<{ member_sub: string }>();
      if (!c) return fail(404, "not_found", "找不到這則留言");
      if (c.member_sub === s.sub) fail(400, "own_comment", "不能封鎖自己");
      await ctx.db.prepare("INSERT OR IGNORE INTO comment_blocks (member_sub, blocked_sub) VALUES (?, ?)").bind(s.sub, c.member_sub).run();
      return { ok: true };
    },
  ],
];
