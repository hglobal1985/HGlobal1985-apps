/**
 * 頻道訂閱與檔案按讚（杜杜龍 2026-12-17）：「頻道」＝會員的 Line儲存櫃／個人資訊頁，兩個是同一個意思。
 * - GET  /channel/:sub?item=檔案編號：訂閱人數、我有沒有訂閱；帶 item 時一起回這個檔案的讚數、我有沒有按讚。訪客也看得到人數。
 * - POST /channel/:sub/subscribe：訂閱／取消訂閱（按了就生效，不再確認）；要登入；自己可以訂閱自己（杜杜龍 2026-12-17）。訂閱時通知雙方（core/sub-notice.ts，杜杜龍 2026-12-23）。
 * - GET  /channel/:sub/subscribers：訂閱者名單（最新的在前，最多 100 位）：頭像、本名、獎銜、中心、我有沒有訂閱他。訪客也看得到（和公開資訊頁一樣）。
 * - POST /locker/items/:id/like：按讚／收回；會員每人每個檔案一次；私密檔案只有主人自己能按。
 *   訪客也可以按（杜杜龍 2026-12-17）：只限「公開」與「有連結的人」的檔案；訪客沒有帳號，伺服器只累計人數（locker_items.guest_likes），
 *   不記是誰、不記裝置；「我按過了」只記在訪客自己的瀏覽器，由畫面帶 { on: true／false } 告訴伺服器是按讚還是收回。
 * - notifyChannels（每 10 分鐘排程）：作者有新內容時，站內通知訂閱者（通知種類 channel_new，不寄 Email）。
 *   公開的檔案通知裡寫檔名；「團隊」「寰宇白金以上」的只說「有新內容」、不寫檔名（不洩漏看不到的人不該知道的名稱）；
 *   「私密」「有連結的人」不通知。同一位作者 12 小時內的新內容併成一則。
 */
import { FM_OWNER } from "../contract/files.ts";
import { isFileManager } from "../core/files-access.ts";
import type { Handler } from "../api-core.ts";
import { fail, notifyMerged, readJson, requireMember, type Ctx } from "../core/base.ts";
import type { D1Database } from "../d1.ts";
import { lookupCenterLabels, lookupLegalNames, lookupSharerRank } from "../central.ts";
import { knownMember } from "../core/sharers.ts";
import { announceSubscribed } from "../core/sub-notice.ts";

/** 個人頻道訂閱人數的起始值：杜杜龍 2026-12-18 撤銷原本「從 688 起算」，改成顯示真正的訂閱人數（2026-12-22 起中心、系列、課程也一律真實人數）。 */
export const CHANNEL_SUBS_BASE = 0;
export type ChannelState = { subs: number; subscribed: boolean; self: boolean; /** 最新幾位訂閱者的頭像（最多 5 個，訂閱人數那一行下面的小頭像；沒有頭像的給空字串，畫面用名字第一個字）。 */ faces: { avatar: string; name: string }[]; likes?: number; liked?: boolean };
export type ChannelSubscriber = { sub: string; name: string; avatar: string | null; rankLabel: string | null; center: string | null; subscribed: boolean; self: boolean };

async function channelState(ctx: Ctx, owner: string, itemId = ""): Promise<ChannelState> {
  const me = ctx.session?.sub ?? "";
  const [n, mine, likes, liked, faces] = await Promise.all([
    ctx.db.prepare("SELECT COUNT(*) AS n FROM channel_subs WHERE owner_sub = ?").bind(owner).first<{ n: number }>(),
    me ? ctx.db.prepare("SELECT 1 AS ok FROM channel_subs WHERE owner_sub = ? AND member_sub = ?").bind(owner, me).first() : null,
    itemId ? ctx.db.prepare("SELECT (SELECT COUNT(*) FROM locker_item_likes WHERE item_id = ?1) + COALESCE((SELECT guest_likes FROM locker_items WHERE id = ?1), 0) AS n").bind(itemId).first<{ n: number }>() : null,
    itemId && me ? ctx.db.prepare("SELECT 1 AS ok FROM locker_item_likes WHERE item_id = ? AND member_sub = ?").bind(itemId, me).first() : null,
    ctx.db.prepare("SELECT COALESCE(p.avatar, '') AS avatar, COALESCE(p.name, '') AS name FROM channel_subs s LEFT JOIN member_profiles p ON p.sub = s.member_sub WHERE s.owner_sub = ? ORDER BY s.created_at DESC LIMIT 5").bind(owner).all<{ avatar: string; name: string }>(),
  ]);
  return { subs: CHANNEL_SUBS_BASE + (n?.n ?? 0), subscribed: !!mine, self: !!me && me === owner, faces: faces.results, ...(itemId ? { likes: likes?.n ?? 0, liked: !!liked } : {}) };
}

export const channelRoutes: [string, RegExp, Handler][] = [
  ["GET", /^\/channel\/([\w.:-]{1,80})$/, async (ctx, [sub]) => channelState(ctx, sub!, (ctx.url.searchParams.get("item") ?? "").slice(0, 60))],
  [
    "GET",
    /^\/channel\/([\w.:-]{1,80})\/subscribers$/,
    async (ctx, [sub]) => {
      const me = ctx.session?.sub ?? "";
      const rows = (await ctx.db.prepare("SELECT s.member_sub AS sub, COALESCE(p.name, '') AS name, COALESCE(p.avatar, '') AS avatar FROM channel_subs s LEFT JOIN member_profiles p ON p.sub = s.member_sub WHERE s.owner_sub = ? ORDER BY s.created_at DESC LIMIT 100").bind(sub!).all<{ sub: string; name: string; avatar: string }>()).results;
      const ids = rows.map((r) => r.sub);
      const secret = ctx.env.CENTRAL_SERVICE_SECRET;
      // 互不相依的查詢一起跑：本名、中心、獎銜（都有記憶體快取，查不到就留空）、我訂閱了其中哪幾位。
      const [legal, centers, ranks, mine] = await Promise.all([
        lookupLegalNames(secret, ids).catch(() => new Map<string, string>()),
        lookupCenterLabels(secret, ids).catch(() => new Map<string, string>()),
        Promise.all(ids.map((id) => lookupSharerRank(secret, id).catch(() => null))),
        me && ids.length ? ctx.db.prepare(`SELECT owner_sub FROM channel_subs WHERE member_sub = ? AND owner_sub IN (${ids.map(() => "?").join(",")})`).bind(me, ...ids).all<{ owner_sub: string }>() : null,
      ]);
      const on = new Set((mine?.results ?? []).map((r) => r.owner_sub));
      const list: ChannelSubscriber[] = rows.map((r, i) => ({ sub: r.sub, name: legal.get(r.sub) || r.name || "會員", avatar: r.avatar || null, rankLabel: ranks[i]?.rankLabel ?? null, center: centers.get(r.sub) ?? null, subscribed: on.has(r.sub), self: r.sub === me }));
      return { list };
    },
  ],
  [
    "POST",
    /^\/channel\/([\w.:-]{1,80})\/subscribe$/,
    async (ctx, [sub]) => {
      const s = requireMember(ctx);
      const owner = sub!;
      // 還沒登入過行動大學的會員也可以訂閱（杜杜龍 2026-12-18）：共用 knownMember，再加上有儲存櫃的人。
      if (!(await ctx.db.prepare("SELECT 1 AS ok FROM lockers WHERE owner_sub = ? LIMIT 1").bind(owner).first()) && !(await knownMember(ctx.db, ctx.env.CENTRAL_SERVICE_SECRET, owner, ctx.env.CHAT))) fail(404, "not_found", "找不到這位會員");
      const had = await ctx.db.prepare("DELETE FROM channel_subs WHERE owner_sub = ? AND member_sub = ?").bind(owner, s.sub).run();
      if (!had.meta?.changes) {
        await ctx.db.prepare("INSERT OR IGNORE INTO channel_subs (owner_sub, member_sub) VALUES (?, ?)").bind(owner, s.sub).run();
        await announceSubscribed(ctx, s, { kind: "channel", owner });
      }
      return channelState(ctx, owner);
    },
  ],
  [
    "POST",
    /^\/locker\/items\/([\w-]+)\/like$/,
    async (ctx, [id]) => {
      const it = (await ctx.db.prepare("SELECT id, owner_sub, level FROM locker_items WHERE id = ?").bind(id).first<{ id: string; owner_sub: string; level: string }>()) ?? fail(404, "not_found", "找不到這個檔案，可能已經被刪除");
      if (!ctx.session) {
        // 訪客：只累計人數，不記是誰。
        if (it.level !== "public" && it.level !== "link") fail(401, "login_required", "登入後才能對這個檔案按讚");
        const on = (await readJson<{ on?: unknown }>(ctx.req).catch(() => ({ on: true }))).on !== false;
        await ctx.db.prepare("UPDATE locker_items SET guest_likes = MAX(0, guest_likes + ?) WHERE id = ?").bind(on ? 1 : -1, it.id).run();
        return { ...(await channelState(ctx, it.owner_sub, it.id)), liked: on };
      }
      const s = requireMember(ctx);
      if (it.level === "private" && it.owner_sub !== s.sub && !(it.owner_sub === FM_OWNER && (await isFileManager(ctx)))) fail(403, "forbidden", "這是主人的私密檔案");
      const had = await ctx.db.prepare("DELETE FROM locker_item_likes WHERE item_id = ? AND member_sub = ?").bind(it.id, s.sub).run();
      if (!had.meta?.changes) await ctx.db.prepare("INSERT OR IGNORE INTO locker_item_likes (item_id, member_sub) VALUES (?, ?)").bind(it.id, s.sub).run();
      return channelState(ctx, it.owner_sub, it.id);
    },
  ],
];

/** 排程：把還沒通知過的新內容通知頻道訂閱者。回傳發出（或併入）的通知數。 */
export async function notifyChannels(db: D1Database): Promise<number> {
  // 還在等上傳者選「誰看得到」的（level_pending）先不通知，選好了才算。
  const { results } = await db
    .prepare("SELECT i.id, i.owner_sub, i.name, i.level, i.created_by, COALESCE(p.name, '') AS owner_name FROM locker_items i LEFT JOIN member_profiles p ON p.sub = i.owner_sub WHERE i.channel_told = 0 AND i.level_pending = 0 AND i.level IN ('public', 'team', 'platinum') ORDER BY i.created_at LIMIT 200")
    .all<{ id: string; owner_sub: string; name: string; level: string; created_by: string | null; owner_name: string }>();
  if (!results.length) return 0;
  const subsOf = new Map<string, string[]>();
  let sent = 0;
  for (const it of results) {
    let subs: string[] = subsOf.get(it.owner_sub) ?? [];
    if (!subsOf.has(it.owner_sub)) {
      subs = (await db.prepare("SELECT member_sub FROM channel_subs WHERE owner_sub = ?").bind(it.owner_sub).all<{ member_sub: string }>()).results.map((r) => r.member_sub);
      subsOf.set(it.owner_sub, subs);
    }
    const who = it.owner_name || "你訂閱的頻道";
    const body = it.level === "public" ? `新內容：${it.name}` : "有新內容，點進去看看（依你的權限顯示）";
    const link = it.level === "public" ? `/f/${it.id}` : `/people?sub=${encodeURIComponent(it.owner_sub)}`;
    const stmts = subs.filter((x) => x !== it.owner_sub && x !== it.created_by).flatMap((sub) => notifyMerged(db, sub, "channel_new", `channel:${it.owner_sub}`, 12 * 60, `${who} 的頻道有新內容`, body, link));
    stmts.push(db.prepare("UPDATE locker_items SET channel_told = 1 WHERE id = ?").bind(it.id));
    for (let i = 0; i < stmts.length; i += 50) await db.batch(stmts.slice(i, i + 50));
    sent += (stmts.length - 1) / 2;
  }
  return sent;
}
