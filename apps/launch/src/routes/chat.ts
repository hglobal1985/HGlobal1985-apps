/** 行動大學 API 路由：聊天（杜杜龍 2026-12-18；規則見 docs/rules/chat.md）。 */
import type { Handler } from "../api-core.ts";
import { assistCall, toAssistMember } from "../central-assist.ts";
import { CHAT_TABS, chatCodeOf, type ChatFilter, type ChatTab } from "../contract/chat.ts";
import { fail, readJson, requireMember, type Ctx } from "../core/base.ts";
import { addFriendByCode, chatDb, chatFriends, chatHome, chatRoom, chatUnreadTotal, openConv, pinConv, saveDownline, sendMsg, teamAge, touchChatPerson, type ChatMe } from "../core/chat.ts";
import { sendPush } from "../push.ts";

/** 登入的人＋聊天資料庫；順便把自己登記進名錄。 */
async function chatCtx(ctx: Ctx) {
  const s = requireMember(ctx);
  const db = chatDb(ctx.env);
  const me: ChatMe = { sub: s.sub, name: s.name, avatar: s.kind === "central" ? (s.avatarUrl ?? "") : "", centerKey: s.center?.key ?? "", centerLabel: s.center?.label ?? "", rankLabel: s.kind === "central" ? (s.rankLabel ?? "") : "" };
  const code = await touchChatPerson(db, me);
  return { s, db, me, code };
}
const convId = (v: string | undefined) => {
  const n = Number(v);
  return Number.isSafeInteger(n) && n > 0 ? n : fail(404, "not_found", "找不到這個聊天室");
};

/** 白金以上：向中央讀自己的團隊（下線）名單記下來，每 6 小時最多一次；讀不到（不是白金、中央忙）就算了，不影響聊天。 */
async function syncTeam(ctx: Ctx, db: ReturnType<typeof chatDb>, me: ChatMe): Promise<void> {
  const s = ctx.session;
  if (!s || s.kind !== "central" || s.viewAs || (await teamAge(db, me.sub)) < 6 * 3600_000) return;
  const out: Parameters<typeof saveDownline>[2] = [];
  let cursor = "";
  for (let page = 0; page < 20; page++) {
    const qs = new URLSearchParams({ limit: "50", order: "newest" });
    if (cursor) qs.set("cursor", cursor);
    const r = await assistCall(s.token, `team/members?${qs}`);
    if (r.status !== 200 || !r.body) break;
    const rows = Array.isArray(r.body.members) ? (r.body.members as Record<string, unknown>[]) : [];
    for (const m of rows.map(toAssistMember)) if (m) out.push({ sub: m.memberId, name: m.name, avatar: m.avatarUrl ?? "", centerLabel: m.center ?? "", rankLabel: m.rankLabel ?? "" });
    const next = typeof r.body.next_cursor === "string" ? r.body.next_cursor : "";
    if (!next || next === cursor) break;
    cursor = next;
  }
  await saveDownline(db, me, out);
}

export const chatRoutes: [string, RegExp, Handler][] = [
  // 底部選單的未讀數（很輕：只加有未讀的那幾列）。
  ["GET", /^\/chat\/unread$/, async (ctx) => (ctx.session && ctx.env.CHAT ? { n: await chatUnreadTotal(ctx.env.CHAT, ctx.session.sub) } : { n: 0 })],
  [
    "GET",
    /^\/chat\/home$/,
    async (ctx) => {
      const { db, me } = await chatCtx(ctx);
      const sp = ctx.url.searchParams;
      const tab = (CHAT_TABS as readonly string[]).includes(sp.get("tab") ?? "") ? (sp.get("tab") as ChatTab) : "all";
      const f = sp.get("filter");
      const filter: ChatFilter = f === "unread" || f === "read" ? f : "time";
      return chatHome(db, me, tab === "system" || tab === "line" ? "all" : tab, filter, (sp.get("cursor") ?? "").slice(0, 40));
    },
  ],
  [
    "GET",
    /^\/chat\/friends$/,
    async (ctx) => {
      const { db, me, code } = await chatCtx(ctx);
      const sync = syncTeam(ctx, db, me).catch(() => undefined);
      // 第一次（還沒同步過）等它做完，名單才完整；之後在背景更新。
      if ((await teamAge(db, me.sub)) === Infinity) await sync;
      else if (ctx.defer) ctx.defer(sync);
      return chatFriends(db, me, code);
    },
  ],
  [
    "POST",
    /^\/chat\/friends$/,
    // 加好友：掃對方的行動條碼（內容是網址或短碼）。
    async (ctx) => {
      const { db, me } = await chatCtx(ctx);
      const b = await readJson<{ code?: unknown }>(ctx.req);
      const code = chatCodeOf(typeof b.code === "string" ? b.code : "") || fail(400, "bad_code", "這不是行動大學的加好友行動條碼");
      const person = await addFriendByCode(db, me, code);
      return { person, convId: await openConv(db, me, person.sub) };
    },
  ],
  [
    "POST",
    /^\/chat\/open$/,
    async (ctx) => {
      const { db, me } = await chatCtx(ctx);
      const b = await readJson<{ sub?: unknown }>(ctx.req);
      return { convId: await openConv(db, me, typeof b.sub === "string" ? b.sub : "") };
    },
  ],
  [
    "GET",
    /^\/chat\/convs\/(\d+)$/,
    async (ctx, [id]) => {
      const { db, me } = await chatCtx(ctx);
      const sp = ctx.url.searchParams;
      const num = (k: string) => (sp.has(k) && Number.isSafeInteger(Number(sp.get(k))) ? Number(sp.get(k)) : undefined);
      return chatRoom(db, me, convId(id), { before: num("before"), after: num("after") });
    },
  ],
  [
    "POST",
    /^\/chat\/convs\/(\d+)\/send$/,
    async (ctx, [id]) => {
      const { db, me } = await chatCtx(ctx);
      const b = await readJson<{ text?: unknown }>(ctx.req);
      const { msg, to } = await sendMsg(db, me, convId(id), { body: typeof b.text === "string" ? b.text : "" });
      // 推播給對方（背景做；沒有開通知的裝置就沒有）。聊天訊息不進「系統」通知清單。
      const push = (async () => {
        const { results } = await ctx.db.prepare("SELECT endpoint, p256dh, auth FROM push_subscriptions WHERE member_sub = ?").bind(to).all<{ endpoint: string; p256dh: string; auth: string }>();
        for (const d of results) if ((await sendPush(ctx.env, d, { title: me.name, body: msg.body.slice(0, 120), link: `/chat/${id}` })) === "gone") await ctx.db.prepare("DELETE FROM push_subscriptions WHERE endpoint = ?").bind(d.endpoint).run();
      })().catch(() => undefined);
      if (ctx.defer) ctx.defer(push);
      return { msg };
    },
  ],
  [
    "POST",
    /^\/chat\/convs\/(\d+)\/pin$/,
    async (ctx, [id]) => {
      const { db, me } = await chatCtx(ctx);
      const b = await readJson<{ on?: unknown }>(ctx.req);
      await pinConv(db, me.sub, convId(id), b.on === true);
      return { ok: true };
    },
  ],
];
