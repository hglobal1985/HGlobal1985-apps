/**
 * Line儲存櫃單一檔案頁的留言板（杜杜龍 2026-12-12，選款式一）：
 * - 誰可以看、可以留言：看得到這個檔案的人（itemViewAccess，和檔案頁同一套）；完全公開的檔案訪客也能留言（訪客編號＋稱呼，同課程留言板）。
 * - 每一則留言（含回覆）都通知上傳者：儲存櫃主人＋實際傳檔的人（created_by，協作者代傳時），自己留言不通知自己。
 * - 回覆一層、@ 標記分享者、編輯、刪除、按讚，做法與課程留言板相同（core/comments.ts 共用）；按讚共用 comment_likes。
 * - 刪除：本人，或可以編輯這個儲存櫃的人（主人、共同協作者、超級管理員）。沒有檢舉／封鎖（主人自己就能刪）。
 */
import type { CourseComment } from "../contract.ts";
import type { Handler } from "../api-core.ts";
import { audit, fail, iso, notify, readJson, type Ctx } from "../core/base.ts";
import { text } from "../api-core.ts";
import { authorInfo, commentNotices, commenter, findMentions, isGuestSub, parseMentions, sharerLinksOf, viewerSub } from "../core/comments.ts";
import { toComment, type CommentRow } from "../core/comment-list.ts";
import { FM_OWNER } from "../contract/files.ts";
import { ITEM_COLS, itemViewAccess, lockerRowOf, type ItemRow } from "../core/locker.ts";
import { netHash } from "../usage.ts";
import type { D1PreparedStatement } from "../d1.ts";

type Row = CommentRow & { item_id: string };

/** 讀檔案並確認看得到（看不到就 403／404）。edit＝可以管理這個儲存櫃（刪任何留言）。 */
async function viewItem(ctx: Ctx, id: string): Promise<{ it: ItemRow; edit: boolean }> {
  const it = (await ctx.db.prepare(`SELECT ${ITEM_COLS} FROM locker_items WHERE id = ?`).bind(id).first<ItemRow>()) ?? fail(404, "not_found", "找不到這個檔案，可能已經被刪除");
  const row = (await lockerRowOf(ctx.db, it.owner_sub)) ?? fail(404, "not_found", "找不到這個檔案");
  const { access } = await itemViewAccess(ctx, row, it);
  return { it, edit: access.edit };
}

/** 列出這個檔案的留言（新的在上，最多 300 則）；頭像、獎銜、中心、分享者名字和課程留言板同一套。 */
async function listLockerComments(ctx: Ctx, itemId: string, edit?: boolean): Promise<CourseComment[]> {
  const canMod = edit ?? (await viewItem(ctx, itemId)).edit;
  const s = ctx.session;
  const me = viewerSub(ctx);
  const { results } = await ctx.db
    .prepare(
      `SELECT c.id, c.item_id, c.item_id AS course_id, c.member_sub, c.member_name, c.body, 'visible' AS status, c.created_at, c.parent_id, c.edited_at, c.mentions, p.avatar AS avatar,
       (SELECT COUNT(*) FROM comment_likes k WHERE k.comment_id = c.id) AS likes, EXISTS (SELECT 1 FROM comment_likes k WHERE k.comment_id = c.id AND k.liker_sub = ?2) AS liked
       FROM locker_comments c LEFT JOIN member_profiles p ON p.sub = c.member_sub WHERE c.item_id = ?1 ORDER BY c.created_at DESC LIMIT 300`,
    )
    .bind(itemId, me)
    .all<Row>();
  const subs = results.map((r) => r.member_sub);
  const [info, sharers] = await Promise.all([authorInfo(ctx, s, subs), sharerLinksOf(ctx.db, subs)]);
  const myAvatar = s?.kind === "central" ? s.avatarUrl : null;
  return results.map((r) => toComment(r.member_sub === me && myAvatar ? { ...r, avatar: myAvatar } : r, { sub: me }, { info: info.get(r.member_sub), moderator: canMod, sharer: sharers.get(r.member_sub)?.name }));
}

/** 留言通知上傳者（杜杜龍 2026-12-12「所有的留言都會主動通知上傳者」）：主人＋實際傳檔的人；不通知留言者自己、不通知已經因為回覆／標記收到通知的人。 */
function uploaderNotices(ctx: Ctx, it: ItemRow, who: { sub: string; name: string; guest: boolean }, o: { commentId: string; body: string; skip: Set<string> }): D1PreparedStatement[] {
  const name = who.guest ? `${who.name}（訪客）` : who.name;
  const link = `/f/${it.id}?focus=${o.commentId}`;
  const snippet = `${it.name}：${o.body.replace(/\s+/g, " ").slice(0, 80)}`;
  const targets = [...new Set([it.owner_sub, it.created_by ?? ""])].filter((x) => x && x !== FM_OWNER && x !== who.sub && !isGuestSub(x) && !o.skip.has(x));
  return targets.map((sub) => notify(ctx.db, { sub }, "locker_comment", `${name} 在你的檔案留言`, snippet, link));
}

export const lockerCommentRoutes: [string, RegExp, Handler][] = [
  ["GET", /^\/locker\/items\/([\w-]+)\/comments$/, async (ctx, [id]) => listLockerComments(ctx, id!)],
  [
    "POST",
    /^\/locker\/items\/([\w-]+)\/comments$/,
    async (ctx, [itemId]) => {
      const { it, edit } = await viewItem(ctx, itemId!);
      const input = await readJson<{ body?: unknown; parentId?: unknown; guestName?: unknown }>(ctx.req);
      const s = commenter(ctx, input.guestName);
      const body = text(input.body, 500) || fail(400, "empty", "請輸入留言內容");
      // 防洗版：同一個人 10 分鐘最多 10 則；訪客另外以網路計算（同課程留言板）。
      const since = iso(new Date(Date.now() - 600_000));
      const net = s.guest ? await netHash(ctx.req.headers.get("cf-connecting-ip") ?? "") : null;
      const recent = await ctx.db.prepare("SELECT COUNT(*) AS n FROM locker_comments WHERE (member_sub = ? OR (? IS NOT NULL AND net_hash = ?)) AND created_at > ?").bind(s.sub, net, net, since).first<{ n: number }>();
      if ((recent?.n ?? 0) >= 10) fail(429, "too_many", "留言太頻繁了，請稍後再試");
      let parentId: string | null = null;
      let replyTo: string | null = null;
      if (typeof input.parentId === "string" && input.parentId) {
        const p = await ctx.db.prepare("SELECT id, parent_id, member_sub FROM locker_comments WHERE id = ? AND item_id = ?").bind(input.parentId, it.id).first<{ id: string; parent_id: string | null; member_sub: string }>();
        if (!p) fail(404, "not_found", "要回覆的留言已經不存在");
        parentId = p!.parent_id ?? p!.id;
        replyTo = p!.member_sub;
      }
      const mentions = await findMentions(ctx.db, body);
      const id = crypto.randomUUID();
      // 回覆、@標記的通知借用課程留言板的寫法，連結改成這個檔案頁。
      const skip = new Set<string>();
      const others = await commentNotices(ctx.db, s, { courseId: "", commentId: id, body, mentions, replyTo, link: `/f/${it.id}?focus=${id}`, title: it.name, done: skip });
      await ctx.db.batch([
        ctx.db.prepare("INSERT INTO locker_comments (id, item_id, owner_sub, member_sub, member_name, body, created_at, parent_id, mentions, net_hash) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)").bind(id, it.id, it.owner_sub, s.sub, s.name, body, iso(), parentId, JSON.stringify(mentions), net),
        ...others,
        ...uploaderNotices(ctx, it, s, { commentId: id, body, skip }),
      ]);
      return listLockerComments(ctx, it.id, edit);
    },
  ],
  [
    "PATCH",
    /^\/locker\/comments\/([\w-]+)$/,
    async (ctx, [id]) => {
      const s = commenter(ctx);
      const c = await ctx.db.prepare("SELECT item_id, member_sub, member_name, mentions FROM locker_comments WHERE id = ?").bind(id).first<{ item_id: string; member_sub: string; member_name: string; mentions: string }>();
      if (!c) return fail(404, "not_found", "找不到這則留言");
      if (c.member_sub !== s.sub) fail(403, "forbidden", "只能編輯自己的留言");
      const { it, edit } = await viewItem(ctx, c.item_id);
      const body = text((await readJson<{ body?: unknown }>(ctx.req)).body, 500) || fail(400, "empty", "請輸入留言內容");
      const mentions = await findMentions(ctx.db, body);
      await ctx.db.batch([
        ctx.db.prepare("UPDATE locker_comments SET body = ?, mentions = ?, edited_at = ? WHERE id = ?").bind(body, JSON.stringify(mentions), iso(), id),
        ...(await commentNotices(ctx.db, { ...s, name: s.guest ? c.member_name : s.name }, { courseId: "", commentId: id!, body, mentions, before: parseMentions(c.mentions), link: `/f/${it.id}?focus=${id}`, title: it.name })),
      ]);
      return listLockerComments(ctx, it.id, edit);
    },
  ],
  [
    "DELETE",
    /^\/locker\/comments\/([\w-]+)$/,
    async (ctx, [id]) => {
      const s = commenter(ctx);
      const c = await ctx.db.prepare("SELECT item_id, member_sub FROM locker_comments WHERE id = ?").bind(id).first<{ item_id: string; member_sub: string }>();
      if (!c) return fail(404, "not_found", "找不到這則留言");
      const own = c.member_sub === s.sub;
      if (!own && !(await viewItem(ctx, c.item_id)).edit) fail(403, "forbidden", "只能刪除自己的留言");
      await ctx.db.batch([
        ctx.db.prepare("DELETE FROM comment_likes WHERE comment_id IN (SELECT id FROM locker_comments WHERE id = ? OR parent_id = ?)").bind(id, id),
        ctx.db.prepare("DELETE FROM locker_comments WHERE id = ? OR parent_id = ?").bind(id, id),
        ...(own ? [] : [audit(ctx.db, s.sub, "locker_comment.delete", "locker_comment", id!)]),
      ]);
      return { ok: true };
    },
  ],
  [
    "POST",
    /^\/locker\/comments\/([\w-]+)\/like$/,
    async (ctx, [id]) => {
      const s = commenter(ctx);
      const c = await ctx.db.prepare("SELECT item_id FROM locker_comments WHERE id = ?").bind(id).first<{ item_id: string }>();
      if (!c) return fail(404, "not_found", "找不到這則留言");
      await viewItem(ctx, c.item_id);
      const like = (await readJson<{ like?: unknown }>(ctx.req)).like !== false;
      await (like
        ? ctx.db.prepare("INSERT OR IGNORE INTO comment_likes (comment_id, liker_sub) VALUES (?, ?)").bind(id, s.sub)
        : ctx.db.prepare("DELETE FROM comment_likes WHERE comment_id = ? AND liker_sub = ?").bind(id, s.sub)
      ).run();
      const n = await ctx.db.prepare("SELECT COUNT(*) AS n FROM comment_likes WHERE comment_id = ?").bind(id).first<{ n: number }>();
      return { liked: like, likes: n?.n ?? 0 };
    },
  ],
];
