/** 行動大學 API 路由：聊天（杜杜龍 2026-12-18；規則見 docs/rules/chat.md）。 */
import type { Handler } from "../api-core.ts";
import type { D1Database } from "../d1.ts";
import { assistCall, toAssistMember } from "../central-assist.ts";
import { CHAT_MEMBER_CODE_RE, CHAT_SECRETARY, CHAT_SECRETARY_BOX_NAME, CHAT_SECRETARY_NAME, CHAT_TABS, chatCodeOf, chatPreview, type ChatBroadcastPart, CHAT_BC_PARTS_MAX, type ChatFile, type ChatFilter, type ChatMsg, type ChatMsgKind, type ChatPerson, type ChatSearch, type ChatSecretaryInfo, type ChatSecretaries, type ChatTab } from "../contract/chat.ts";
import { NO_LEGAL_NAME } from "../contract/members-courses.ts";
import { eligibilityFor, fail, ranks, readJson, requireMember, requireSuperAdmin, type Ctx } from "../core/base.ts";
import { FOUNDER_ROLE, isFounder } from "../core/founder.ts";
import { newCode, addFriendByCode, addFriendBySub, chatTexts, chatVer, isFriend, personFor, chatDb, chatFriends, chatHome, chatRoom, chatUnreadTotal, findInConv, forwardMsgs, forwardTexts, CHAT_FWD_MAX, searchMyMsgs, searchPeople, seqOnDate, openConv, pinConv, setChatTag, saveDownline, secretaryMe, secretariesOf, isSecretary, sendMsg, setSecretaries, teamAge, touchChatPerson, type ChatMe, type ChatMsgRef, recallMsg, eraseMsgs } from "../core/chat.ts";
import { chatLinkOg } from "../core/chat-link.ts";
import { chatDirectory, clearChatDirectory, ensurePeople, liveFor } from "../core/chat-directory.ts";
import { badgeArtOf, centerList, lookupAfterMeeting, lookupRankCenter, lookupUplines, viewerBadgeLookup } from "../central.ts";
import { assertCentralCenters } from "../core/course-fields.ts";
import { knownMember } from "../core/sharers.ts";
import { defaultShareMeta, resolveShareMeta } from "../og.ts";
import { lockerCodeOf, lockerShareCard, ownersByCode } from "../core/locker-code.ts";
import { ITEM_COLS, addLockerLink, ensureChatFolder, lockerRow, toItem, type ItemRow } from "../core/locker.ts";
import { sendPush } from "../push.ts";

/** 登入的人＋聊天資料庫；順便把自己登記進名錄。 */
const meOf = (s: NonNullable<Ctx["session"]>): ChatMe => ({ sub: s.sub, name: s.name, avatar: s.kind === "central" ? (s.avatarUrl ?? "") : "", centerKey: s.center?.key ?? "", centerLabel: s.center?.label ?? "", rankLabel: s.kind === "central" ? (s.rankLabel ?? "") : "" });
async function chatCtx(ctx: Ctx) {
  const s = requireMember(ctx);
  const db = chatDb(ctx.env);
  const me = meOf(s);
  const code = await touchChatPerson(db, me, s.kind === "central" && s.blank);
  return { s, db, me, code };
}
/**
 * 同上，但網址帶 as=sec 時改用「寰宇總部祕書」這個角色的身分（秘書信箱）：只有目前擔任秘書的會員可以，其他人一律擋下。
 * act＝實際要用的身分（一般＝自己）；sec＝是不是用秘書身分。
 */
/**
 * 寫給這個對象的推播要送給誰（寫給秘書的＝每一位擔任秘書的會員，除了傳的人自己）。
 * 寫給一般會員的一律要推，就算收件人和按發送的是同一個真人（用寰宇總部身分傳給自己的帳號；杜杜龍 2026-12-22 回報手機沒響）。
 */
async function pushTargets(db: ReturnType<typeof chatDb>, to: string, self = ""): Promise<string[]> {
  return to === CHAT_SECRETARY ? (await secretariesOf(db)).map((x) => x.sub).filter((x) => x && x !== self) : [to].filter(Boolean);
}
/** 推播給一位會員（寫給秘書的＝推給所有擔任秘書的會員）；沒有開通知的裝置就沒有。 */
async function pushTo(ctx: Ctx, db: ReturnType<typeof chatDb>, to: string, title: string, body: string, link = "/notices"): Promise<void> {
  for (const target of await pushTargets(db, to)) {
    const { results } = await ctx.db.prepare("SELECT endpoint, p256dh, auth FROM push_subscriptions WHERE member_sub = ?").bind(target).all<{ endpoint: string; p256dh: string; auth: string }>();
    for (const d of results) if ((await sendPush(ctx.env, d, { title, body, link, now: true })) === "gone") await ctx.db.prepare("DELETE FROM push_subscriptions WHERE endpoint = ?").bind(d.endpoint).run();
  }
}
/** 對方的獎銜徽章圖（角色、訪客、查不到就沒有）。 */
async function peerBadge(ctx: Ctx, sub: string, fallback: string): Promise<{ url: string; art: ReturnType<typeof badgeArtOf>; label: string } | null> {
  const s = ctx.session;
  if (!s || s.kind !== "central" || sub.startsWith("@")) return null;
  const attrs = await lookupRankCenter(ctx.env.CENTRAL_SERVICE_SECRET, [sub]).catch(() => undefined);
  const label = attrs?.get(sub)?.rank || fallback;
  if (!label) return null;
  const f = await viewerBadgeLookup(s.token, s.sub).catch(() => null);
  const b = f?.(null, label);
  return b?.url ? { url: b.url, art: badgeArtOf(b), label } : null;
}
/** 聊天裡每個頭像右上角的獎銜獎章圖（杜杜龍 2026-12-18：比照留言板）：用看的人自己選的獎章樣式，一次查好整批。 */
/** 一批人的獎銜（每 100 位問一次會員中心，同時問）。 */
async function rankOfMany(ctx: Ctx, subs: string[]): Promise<Map<string, { rank?: string; center?: string }>> {
  const out = new Map<string, { rank?: string; center?: string }>();
  const parts: string[][] = [];
  for (let i = 0; i < subs.length && i < 1000; i += 100) parts.push(subs.slice(i, i + 100));
  const got = await Promise.all(parts.map((p) => lookupRankCenter(ctx.env.CENTRAL_SERVICE_SECRET, p).catch(() => undefined)));
  for (const m of got) m?.forEach((v, k) => out.set(k, v));
  return out;
}
/**
 * 哪些會員至少有一台裝置開著推播（杜杜龍 2026-12-18：名字右邊的推播圓圈）。
 * 推播失敗 3 次以上的裝置（多半已關掉通知或刪掉 App）不算。只讀本站的推播訂閱表，不碰中央。
 */
async function pushOnMany(ctx: Ctx, subs: string[]): Promise<Set<string>> {
  const out = new Set<string>();
  const list = [...new Set(subs.filter((s) => s && !s.startsWith("@")))];
  for (let i = 0; i < list.length; i += 90) {
    const part = list.slice(i, i + 90);
    const r = await ctx.db
      .prepare(`SELECT DISTINCT member_sub AS s FROM push_subscriptions WHERE failures < 3 AND member_sub IN (${part.map(() => "?").join(",")})`)
      .bind(...part)
      .all<{ s: string }>();
    for (const x of r.results ?? []) out.add(x.s);
  }
  return out;
}
async function withBadges(ctx: Ctx, people: (ChatPerson | undefined | null)[]): Promise<void> {
  const list = people.filter((p): p is ChatPerson => !!p && !p.sub.startsWith("@"));
  if (!list.length) return;
  const on = await pushOnMany(ctx, list.map((p) => p.sub)).catch(() => null);
  if (on) for (const p of list) p.push = on.has(p.sub);
  const s = ctx.session;
  if (!s || s.kind !== "central") return;
  // 聊天名錄多半沒有存獎銜、中心（只有本人登入時才記），所以一律向會員中心即時查（一次最多 100 位，有短暫快取；不存進資料庫）。
  // 2026-12-18 杜杜龍回報名單頭像都沒有獎章：原本只看名錄裡的獎銜，幾乎都是空的。
  // 2026-12-22：名字後面要接中心簡稱（畫面上去掉「中心」二個字），中心也用這裡查到的；沒填本名但綁定過上台者的，用上台者名字。
  const noName = [...new Set(list.filter((p) => !p.name || p.name === NO_LEGAL_NAME).map((p) => p.sub))];
  const [f, attrs, linked] = await Promise.all([
    viewerBadgeLookup(s.token, s.sub).catch(() => null),
    rankOfMany(ctx, [...new Set(list.map((p) => p.sub))]),
    noName.length ? ctx.db.prepare("SELECT member_sub AS s, sharer_name AS n FROM sharer_links WHERE member_sub IN (SELECT value FROM json_each(?))").bind(JSON.stringify(noName)).all<{ s: string; n: string }>().then((r) => new Map(r.results.map((x) => [x.s, x.n])), () => new Map<string, string>()) : new Map<string, string>(),
  ]);
  for (const p of list) {
    const a = attrs.get(p.sub);
    const center = a?.center || p.center;
    p.center = center === "無" ? "" : center;
    if (!p.name || p.name === NO_LEGAL_NAME) p.name = linked.get(p.sub) || NO_LEGAL_NAME;
    const label = a?.rank || p.rankLabel;
    const b = label && f ? f(null, label) : null;
    if (b?.url) p.badge = { url: b.url, art: badgeArtOf(b) };
  }
}
/**
 * 聊天傳的東西一律自動存進自己 Line雲端頻道的「聊天檔案」資料夾（杜杜龍 2026-12-18：照片、影片、音檔、檔案、網址連結全部；
 * 只有純文字不用存，但文字裡的網址要挑出來存成連結）。沒有 Line雲端頻道的人不存。不另存檔案副本：
 * 檔案本來就在自己的雲頻道，只是放錯地方（例如同一個檔案以前存過、放在最外層）就搬進「聊天檔案」；已經被主人放進別的資料夾的不動。
 */
const CHAT_URL_RE = /https?:\/\/[^\s<>"'）】」』，。！？]+/g;
async function archiveToChatFolder(ctx: Ctx, owner: { sub: string; name: string }, o: { itemId?: string; texts?: string[] }): Promise<void> {
  if (!(await lockerRow(ctx.db, owner.sub))) return;
  const folder = await ensureChatFolder(ctx.db, owner.sub);
  if (o.itemId) await ctx.db.prepare("UPDATE locker_items SET folder_id = ? WHERE id = ? AND owner_sub = ? AND folder_id = ''").bind(folder, o.itemId, owner.sub).run();
  const urls = [...new Set((o.texts ?? []).flatMap((t) => t.match(CHAT_URL_RE) ?? []).map((u) => u.replace(/[.,;:!?)\]]+$/, "")))].slice(0, 10);
  for (const url of urls) {
    try {
      await addLockerLink(ctx.db, { owner: owner.sub, folderId: folder, by: owner, source: "upload", url, level: "private" });
    } catch {
      // 已經存過同一個連結：放在最外層的就搬進「聊天檔案」，其他不動。
      await ctx.db.prepare("UPDATE locker_items SET folder_id = ? WHERE owner_sub = ? AND kind = 'link' AND url = ? AND folder_id = ''").bind(folder, owner.sub, url.slice(0, 2000)).run().catch(() => undefined);
    }
  }
}
/**
 * 群發新架構（杜杜龍 2026-12-22）：這位會員還沒拿到的群發（含修改、收回）現在放進他的對話。算未讀數、列清單、打開對話之前都要先呼叫；
 * 沒有新的群發時只讀記憶體。預覽版不做（聊天室的小房間跑的是正式版程式，新舊混在一起會出錯）。失敗不影響原本的功能。
 */
const isPreview = (ctx: Ctx) => ctx.env.PREVIEW === "1";
const BC_PREVIEW_OFF = "預覽版不能群發（群發的背景工作只有正式版才有），正式上線後才能用";
async function bcSync(ctx: Ctx, sub: string): Promise<void> {
  if (isPreview(ctx) || !ctx.env.CHAT) return;
  try {
    const [m, e] = await Promise.all([import("../core/chat-broadcast.ts"), import("../core/chat-broadcast-env.ts")]);
    await m.bcCatchUp(e.bcDeps(ctx.env), sub);
  } catch (e) {
    console.error("chat bc sync", e instanceof Error ? e.message : "error");
  }
}
/** 群發的附件：照片／影片／檔案（自己 Line雲端頻道裡的）、文字（課程教材、我的上台＝名稱＋網址）、好友名片。規則和聊天室傳訊息一樣。 */
async function bcParts(ctx: Ctx, db: ReturnType<typeof chatDb>, s: NonNullable<Ctx["session"]>, me: ChatMe, raw: unknown): Promise<ChatBroadcastPart[]> {
  const out: ChatBroadcastPart[] = [];
  for (const x of (Array.isArray(raw) ? raw : []).slice(0, CHAT_BC_PARTS_MAX) as { itemId?: unknown; text?: unknown; contact?: unknown }[]) {
    if (typeof x?.itemId === "string" && x.itemId) {
      const it = await ctx.db.prepare("SELECT id, owner_sub, kind, name FROM locker_items WHERE id = ?").bind(x.itemId.slice(0, 40)).first<{ id: string; owner_sub: string; kind: string; name: string }>();
      if (!it || it.owner_sub !== s.sub) fail(404, "not_found", "找不到這個檔案（只能傳自己 Line雲端頻道裡的檔案）");
      if (it!.kind === "link") fail(400, "bad_request", "連結請直接貼在訊息裡傳送");
      out.push({ kind: it!.kind === "image" || it!.kind === "video" ? it!.kind : "file", body: it!.name, ref: it!.id });
    } else if (typeof x?.contact === "string" && x.contact) {
      const p = x.contact.startsWith("@") ? null : await personFor(db, me, x.contact.slice(0, 80));
      if (!p) fail(404, "not_found", "找不到這位會員");
      out.push({ kind: "contact", body: p!.name || "會員", ref: p!.sub });
    } else if (typeof x?.text === "string" && x.text.trim()) out.push({ kind: "text", body: x.text.trim() });
  }
  return out;
}
async function chatAs(ctx: Ctx) {
  const c = await chatCtx(ctx);
  const sec = ctx.url.searchParams.get("as") === "sec";
  if (sec && (c.s.viewAs || !(await isSecretary(c.db, c.s.sub)))) fail(403, "forbidden", `只有目前擔任「${CHAT_SECRETARY_NAME}」的會員可以看「${CHAT_SECRETARY_BOX_NAME}」`);
  return { ...c, sec, act: sec ? secretaryMe() : c.me };
}
/** 目前擔任秘書的會員本人（群發用）；其他人一律擋下。 */
/**
 * 誰能群發（杜杜龍 2026-12-18）：目前擔任「寰宇總部祕書」的會員（用秘書身分發），以及**已經設定中心職務的所有夥伴**
 * （會員中心指派的職務，例如超級管理員、秘書、審核員、會長；或行動大學審核人員裡的會長、音控、小編），用自己的身分發。
 * 聊天首頁右上角的群發圖示任何人都看得到，不能用的人是灰色，按了顯示 why。
 */
const BC_NO_ROLE = "群發只開放給已經設定「中心職務」的夥伴（例如會長、秘書、審核員、音控、小編）。你目前還沒有被設定中心職務，所以不能使用；需要的話請洽你的中心會長或總部秘書幫你設定。";
async function bcAccess(ctx: Ctx): Promise<{ ok: boolean; asSec: boolean; why: string }> {
  const s = requireMember(ctx);
  if (s.viewAs) return { ok: false, asSec: false, why: "「檢視身份」模式只能看，不能群發" };
  if (ctx.env.CHAT && (await isSecretary(chatDb(ctx.env), s.sub))) return { ok: true, asSec: true, why: "" };
  if (s.roles.some((r) => r !== FOUNDER_ROLE)) return { ok: true, asSec: false, why: "" };
  const duty = await ctx.db.prepare("SELECT 1 AS x FROM review_group_members WHERE member_sub = ? LIMIT 1").bind(s.sub).first<{ x: number }>().catch(() => null);
  return duty ? { ok: true, asSec: false, why: "" } : { ok: false, asSec: false, why: BC_NO_ROLE };
}
async function secHolder(ctx: Ctx) {
  const c = await chatCtx(ctx);
  const a = await bcAccess(ctx);
  if (!a.ok) fail(403, "forbidden", a.why);
  return { ...c, sender: a.asSec ? "" : c.s.sub };
}
/**
 * 把訊息裡的檔案編號換成可以看的檔案資料（簽過名的短期網址）。檔案只存在傳送者的 Line雲端頻道，這裡用「他是這個聊天室的成員」放行，
 * 不看雲頻道的「誰看得到」。一頁訊息最多查一次主資料庫（用編號直接取，不掃表）。傳送者已經刪掉的檔案標成 gone。
 */
async function withFiles(ctx: Ctx, msgs: ChatMsgRef[], who?: { db: D1Database; me: ChatMe }): Promise<ChatMsg[]> {
  // 聯絡人名片：ref 是那位會員的編號，換成他目前的資料（頭像、名字、中心、獎銜），不是檔案。
  const people = new Map<string, ChatPerson>();
  if (who) for (const sub of new Set(msgs.filter((m) => m.kind === "contact" && m.ref).map((m) => m.ref!))) {
    const p = await personFor(who.db, who.me, sub).catch(() => null);
    if (p) people.set(sub, p);
  }
  msgs = msgs.map((m) => (m.kind === "contact" ? (({ ref, ...x }) => (ref && people.has(ref) ? { ...x, contact: people.get(ref)! } : x))(m) : m));
  const ids = [...new Set(msgs.map((m) => m.ref).filter((x): x is string => !!x))];
  const files = new Map<string, ChatFile>();
  if (ids.length) {
    const { results } = await ctx.db.prepare(`SELECT ${ITEM_COLS} FROM locker_items WHERE id IN (${ids.map(() => "?").join(", ")})`).bind(...ids).all<ItemRow>();
    for (const r of results) {
      const it = await toItem(ctx.env, r);
      files.set(r.id, { kind: it.kind === "image" || it.kind === "video" ? it.kind : "file", name: it.name, mime: it.mime, bytes: it.bytes, width: it.width, height: it.height, durationSec: it.durationSec, url: it.url, thumbUrl: it.thumbUrl, downloadUrl: it.downloadUrl });
    }
  }
  return msgs.map(({ ref, ...m }) => (ref ? { ...m, file: files.get(ref) ?? { kind: m.kind === "image" || m.kind === "video" ? m.kind : "file", name: m.body, mime: "", bytes: 0, width: 0, height: 0, durationSec: 0, url: "", thumbUrl: null, downloadUrl: null, gone: true } } : m));
}
/**
 * 全體已註冊會員裡，誰是我的同中心、上線、下線（對方沒用過聊天也算；杜杜龍 2026-12-18）。順便把他們放進聊天名錄（只放名字、頭像）。
 * 網址帶 fresh=1（右上角重新整理）且名冊超過 30 秒：重新向中央讀一次。讀不到中央就回空的，不影響聊天。
 */
let lastFresh = 0;
async function liveOf(ctx: Ctx, db: ReturnType<typeof chatDb>, me: ChatMe) {
  if (me.sub === CHAT_SECRETARY) return { center: [], up: [], down: [] };
  if (ctx.url.searchParams.get("fresh") === "1" && Date.now() - lastFresh > 30_000) (lastFresh = Date.now()), clearChatDirectory();
  const secret = ctx.env.CENTRAL_SERVICE_SECRET;
  const dir = await chatDirectory({
    main: ctx.db,
    members: async () => (await ctx.db.prepare("SELECT sub, name, avatar FROM member_profiles WHERE sub NOT LIKE '@%' AND sub NOT LIKE 'demo-%' ORDER BY sub LIMIT 20000").all<{ sub: string; name: string; avatar: string }>()).results,
    centers: async (subs) => {
      const r = await lookupRankCenter(secret, subs);
      return r && new Map([...r].map(([k, v]) => [k, v.center]));
    },
    uplines: (subs) => lookupUplines(secret, subs),
    afterMeeting: (subs) => lookupAfterMeeting(secret, subs),
  }).catch(() => null);
  const live = liveFor(dir, me);
  await ensurePeople(db, dir, [...live.center, ...live.up, ...live.down, ...(live.amg ?? [])]).catch(() => undefined);
  return live;
}
/**
 * 寰宇創辦人（王儷凱）帳號特別設定（杜杜龍 2026-12-18）：只有鑽石以上獎銜的會員可以主動加他好友；不夠的人按加好友會看到原因。
 * 超級管理員、創辦人本人不受限。獎銜由中央判斷（eligibilityFor，和課程瀏覽權限同一套）。
 */
/** AI助理(LINE) 的未讀數（杜杜龍 2026-12-20）；讀不到就當 0，不影響其他數字。 */
async function lineUnreadOf(ctx: Ctx, sub: string): Promise<number> {
  if (!ctx.env.CHAT) return 0;
  try {
    const m = await import("../core/chat-line.ts");
    return await m.lineUnread(ctx.env.CHAT, await m.lineIdsOf(ctx.db, sub), sub);
  } catch {
    return 0;
  }
}

export const FOUNDER_FRIEND_RANK = "Diamond";
async function founderFriendGate(ctx: Ctx, target: string, name: string): Promise<void> {
  if (!(await isFounder(ctx.db, target))) return;
  const s = ctx.session!;
  if (s.roles.includes("super_admin") || s.roles.includes(FOUNDER_ROLE)) return;
  const ok = (await eligibilityFor(s, await ranks(ctx.db), [FOUNDER_FRIEND_RANK]).catch(() => new Map<string, boolean>())).get(FOUNDER_FRIEND_RANK) === true;
  if (!ok) fail(403, "founder_diamond_only", `${name || "寰宇創辦人"}是寰宇創辦人，只開放「鑽石」以上獎銜的夥伴主動加好友；你目前的獎銜還沒達到鑽石，所以不能加好友。`);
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
  ["GET", /^\/chat\/unread$/, async (ctx) => {
    if (!ctx.session || !ctx.env.CHAT) return { n: 0 };
    const db = chatDb(ctx.env);
    // 每位登入的會員打開 App 都會問未讀數：順便登記進聊天名錄（名字、頭像、中心），同中心的夥伴才會自動出現在彼此的「中心」分類
    // （不用等他點進聊天頁；杜杜龍 2026-12-18）。資料沒變時 10 分鐘內不碰資料庫。
    if (!ctx.session.viewAs) await touchChatPerson(db, meOf(ctx.session), ctx.session.kind === "central" && ctx.session.blank).catch(() => undefined);
    // 目前擔任秘書的會員：秘書信箱的未讀也算進來。
    const isSec = !ctx.session.viewAs && (await isSecretary(db, ctx.session.sub).catch(() => false));
    // 還沒拿到的群發先放進對話（一定要在讀版本之前：放進去會讓版本加 1）。
    if (!ctx.session.viewAs) await bcSync(ctx, ctx.session.sub);
    // 省力詢問（杜杜龍 2026-12-19）：先讀信箱旗子的版本（一定要在算數字之前讀），和畫面帶來的一樣＝沒變，不碰資料庫。
    const v = await chatVer(db, isSec ? [ctx.session.sub, CHAT_SECRETARY] : [ctx.session.sub]);
    if (v && ctx.url.searchParams.get("v") === v) return { same: true, v };
    const n = await chatUnreadTotal(db, ctx.session.sub);
    // AI助理(LINE) 沒看過的網址也算進底部「聊天」的數字（杜杜龍 2026-12-20）。
    const ln = await lineUnreadOf(ctx, ctx.session.sub);
    return { n: n + ln + (isSec ? await chatUnreadTotal(db, CHAT_SECRETARY) : 0), v }; // LINE 的新網址不改版本號：省力詢問照舊，最慢 2 分鐘那次整份詢問會帶到
  }],
  [
    "GET",
    /^\/chat\/home$/,
    async (ctx) => {
      const { db, s, act, sec } = await chatAs(ctx);
      const sp = ctx.url.searchParams;
      const tab = (CHAT_TABS as readonly string[]).includes(sp.get("tab") ?? "") ? (sp.get("tab") as ChatTab) : "all";
      const f = sp.get("filter");
      const filter: ChatFilter = f === "unread" || f === "read" || f === "old" ? f : "time";
      // 省力詢問（杜杜龍 2026-12-19）：定時更新第一頁時帶上次的版本；我的（和秘書信箱的）旗子都沒變＝清單沒變，直接回「沒變」。
      const isSecPerson = !sec && !s.viewAs && (await isSecretary(db, s.sub));
      if (!sec && !s.viewAs && !sp.has("cursor")) await bcSync(ctx, s.sub); // 還沒拿到的群發先放進對話（在讀版本之前）
      const v = sp.has("cursor") ? "" : await chatVer(db, sec ? [CHAT_SECRETARY] : isSecPerson ? [act.sub, CHAT_SECRETARY] : [act.sub]);
      if (v && sp.get("v") === v) return { same: true, v };
      // 上線／下線名單在背景同步（每 6 小時最多一次），不用先進好友頁。
      if (!sec && ctx.defer) ctx.defer(syncTeam(ctx, db, act).catch(() => undefined));
      const realTab = sec || tab === "system" || tab === "line" ? "all" : tab;
      const live = sec ? undefined : await liveOf(ctx, db, act);
      const home = await chatHome(db, act, realTab, filter, (sp.get("cursor") ?? "").slice(0, 40), live);
      if (!sec && (await (await import("../core/chat-amg-centers.ts")).amgFirst(ctx.db, act.centerLabel))) home.amgFirst = true;
      // 我就是秘書：最上面那一列換成「秘書信箱」（所有會員寫給秘書的訊息），不是自己和自己聊。
      if (!sec && home.secretary && isSecPerson) {
        // 自己身為會員收到的寰宇總部訊息：聊過就照常列一列（杜杜龍 2026-12-22：用總部身分傳給自己的帳號，手機上要看得到、點得開；
        // 以前整列藏起來，未讀數卻還在，變成「一直有未讀 3、找不到在哪」）。從來沒聊過才不列。
        if (!home.secretary.lastAt) delete home.secretary;
        home.box = { unread: await chatUnreadTotal(db, CHAT_SECRETARY) };
      }
      await withBadges(ctx, home.convs.map((x) => x.peer));
      if (!sec) home.line = await lineUnreadOf(ctx, act.sub);
      return { ...home, ...(v ? { v } : {}) };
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
      // 我的加好友網址用會員編號代碼（/chat/add?TW9475831，杜杜龍 2026-12-18）；和會員中心查不到就 null（畫面先請他填編號）。
      const [r, publicCode] = await Promise.all([chatFriends(db, me, code, await liveOf(ctx, db, me)), lockerCodeOf(ctx.env, me.sub).catch(() => null)]);
      r.me.publicCode = publicCode;
      await withBadges(ctx, [...r.friends, ...r.center, ...r.amg, ...r.up, ...r.down]);
      return r;
    },
  ],
  [
    "POST",
    /^\/chat\/friends$/,
    // 加好友：掃對方的行動條碼（內容是網址或短碼）。
    async (ctx) => {
      const { db, me } = await chatCtx(ctx);
      const b = await readJson<{ code?: unknown; sub?: unknown }>(ctx.req);
      // 在對方的個人頁按「加好友」：帶會員編號（sub）。名字、頭像用主資料庫的會員資料（用編號直接取一筆）。
      if (typeof b.sub === "string" && b.sub) {
        const sub = b.sub.slice(0, 80);
        // 會員資料表沒有（他還沒登入過新版）就看聊天名錄；兩邊都沒有才算找不到。
        // 還沒登入過行動大學的會員（例如已綁定上台者的馬文修，杜杜龍 2026-12-18）也要找得到：共用 knownMember。
        const p = (await knownMember(ctx.db, ctx.env.CENTRAL_SERVICE_SECRET, sub, db)) ?? fail(404, "not_found", "找不到這位會員");
        await founderFriendGate(ctx, sub, p!.name ?? "");
        await addFriendBySub(db, me, { sub, name: p!.name || "會員", avatar: p!.avatar ?? "" });
        return { friend: true, convId: await openConv(db, me, sub) };
      }
      const code = chatCodeOf(typeof b.code === "string" ? b.code : "") || fail(400, "bad_code", "這不是行動大學的加好友行動條碼");
      // 會員編號代碼（/chat/add?TW9475831）：向會員中心找人；夫妻共用編號沒寫 -1／-2 時請對方用自己的網址。
      if (CHAT_MEMBER_CODE_RE.test(code)) {
        const own = await ownersByCode(ctx.env, code);
        if (own.sub) {
          if (own.sub === me.sub) fail(400, "self", "這是你自己的加好友網址");
          const p = (await knownMember(ctx.db, ctx.env.CENTRAL_SERVICE_SECRET, own.sub, db)) ?? fail(404, "not_found", "找不到這位會員");
          await founderFriendGate(ctx, own.sub, p!.name ?? "");
          await addFriendBySub(db, me, { sub: own.sub, name: p!.name || "會員", avatar: p!.avatar ?? "" });
          return { person: (await personFor(db, me, own.sub))!, convId: await openConv(db, me, own.sub) };
        }
        if (own.subs.length > 1) fail(409, "couple", "這是夫妻共用的會員編號，請對方給你他自己的加好友網址（編號後面有 -1 或 -2）");
        // 查不到就當成舊的短碼再試一次（極少數短碼剛好長得像會員編號）。
      }
      const target = await db.prepare("SELECT sub, name FROM chat_people WHERE code = ?").bind(code.toUpperCase()).first<{ sub: string; name: string }>();
      if (target) await founderFriendGate(ctx, target.sub, target.name);
      const person = await addFriendByCode(db, me, code);
      return { person, convId: await openConv(db, me, person.sub) };
    },
  ],
  // 個人頁的「加好友」鈕要顯示哪一種：他是不是我的好友（沒登入、聊天還沒開通＝不是）。
  ["GET", /^\/chat\/friend\/([^/]+)$/, async (ctx, [sub]) => ({ friend: !!ctx.session && !!ctx.env.CHAT && (await isFriend(chatDb(ctx.env), ctx.session.sub, decodeURIComponent(sub!))) })],
  [
    "POST",
    /^\/chat\/open$/,
    async (ctx) => {
      const { db, s, act, sec } = await chatAs(ctx);
      const b = await readJson<{ sub?: unknown }>(ctx.req);
      const peer = typeof b.sub === "string" ? b.sub : "";
      if (!sec && peer === CHAT_SECRETARY && (await isSecretary(db, s.sub))) fail(400, "self", `你就是目前的「${CHAT_SECRETARY_NAME}」，會員寫給總部的訊息在「${CHAT_SECRETARY_BOX_NAME}」`);
      // 從群發的推播點進來：對話可能還沒建立，先把還沒拿到的群發放進去（夥伴用自己身分發的，不是好友也打得開）。
      if (!sec && !s.viewAs) await bcSync(ctx, s.sub);
      // 用寰宇總部身分找還沒進過聊天的會員（搜尋名字找到的）：先放進聊天名錄才建立得了對話。
      if (sec && peer && !peer.startsWith("@") && !(await personFor(db, act, peer))) {
        const p = await knownMember(ctx.db, ctx.env.CENTRAL_SERVICE_SECRET, peer, db);
        if (p) await db.prepare("INSERT OR IGNORE INTO chat_people (sub, name, avatar, code, seen_at) VALUES (?, ?, ?, ?, '')").bind(peer, p.name, p.avatar, newCode()).run();
      }
      return { convId: await openConv(db, act, peer, sec ? undefined : await liveOf(ctx, db, act)) };
    },
  ],
  [
    "GET",
    /^\/chat\/convs\/(\d+)$/,
    async (ctx, [id]) => {
      const { db, act } = await chatAs(ctx);
      const sp = ctx.url.searchParams;
      const num = (k: string) => (sp.has(k) && Number.isSafeInteger(Number(sp.get(k))) ? Number(sp.get(k)) : undefined);
      // 只有 App 明確說「畫面在前景、真的在看」（seen=1）才算已讀（杜杜龍 2026-12-18：瀏覽器縮到背景也跳已讀）；舊版畫面不帶就一律不算。
      const room = await chatRoom(db, act, convId(id), { before: num("before"), after: num("after"), from: num("from"), seen: ctx.url.searchParams.get("seen") === "1" });
      // 第一次打開：上方工具列「對方名字＋獎銜徽章圖」（杜杜龍 2026-12-18）。獎銜向中央查（記憶體 10 分鐘），徽章用看的人自己選的樣式。
      const first = !sp.has("before") && !sp.has("after") && !sp.has("from");
      const badge = first ? await peerBadge(ctx, room.peer.sub, room.peer.rankLabel).catch(() => null) : null;
      if (first) await withBadges(ctx, [room.peer]);
      return { ...room, msgs: await withFiles(ctx, room.msgs, { db, me: act }), ...(badge ? { peerBadge: badge } : {}) };
    },
  ],
  // ── 搜尋（杜杜龍 2026-12-18：只搜尋目前這一頁；聊天室＝這個對話的紀錄，date＝日曆跳到那一天） ──
  [
    "GET",
    /^\/chat\/convs\/(\d+)\/find$/,
    async (ctx, [id]) => {
      const { db, act } = await chatAs(ctx);
      const sp = ctx.url.searchParams;
      if (sp.has("date")) return { seq: await seqOnDate(db, act, convId(id), sp.get("date") ?? "") };
      return { seqs: await findInConv(db, act, convId(id), sp.get("q") ?? "") };
    },
  ],
  [
    "GET",
    /^\/chat\/search$/,
    async (ctx): Promise<ChatSearch> => {
      const { db, act, sec, s } = await chatAs(ctx);
      const q = (ctx.url.searchParams.get("q") ?? "").replace(/\s+/g, " ").trim().slice(0, 50);
      if (!q) return { hits: [], people: [] };
      // 秘書（寰宇總部）可以找任何會員：聊天名錄＋全部已註冊會員。在自己的聊天首頁搜尋時，秘書也另外列出這一份。
      const secSearch = async () => searchPeople(db, secretaryMe(), q, undefined, (await ctx.db.prepare("SELECT sub, name, avatar FROM member_profiles WHERE sub NOT LIKE '@%' AND sub NOT LIKE 'demo-%' AND instr(lower(name), lower(?)) > 0 LIMIT 200").bind(q).all<{ sub: string; name: string; avatar: string }>()).results);
      const isSec = sec || (!s.viewAs && (await isSecretary(db, s.sub)));
      const [hits, people, secPeople] = await Promise.all([searchMyMsgs(db, act, q), sec ? secSearch() : liveOf(ctx, db, act).then((live) => searchPeople(db, act, q, live)), !sec && isSec ? secSearch() : undefined]);
      await withBadges(ctx, [...hits.map((h) => h.peer), ...people, ...(secPeople ?? [])]);
      return { hits, people, ...(secPeople ? { secPeople } : {}) };
    },
  ],
  [
    "POST",
    /^\/chat\/convs\/(\d+)\/send$/,
    async (ctx, [id]) => {
      const { db, s, me, act, sec } = await chatAs(ctx);
      const b = await readJson<{ text?: unknown; itemId?: unknown; replyTo?: unknown; contact?: unknown }>(ctx.req);
      let o: { kind?: ChatMsgKind; body: string; ref?: string | null } = { body: typeof b.text === "string" ? b.text : "" };
      if (typeof b.contact === "string" && b.contact) {
        // 傳聯絡人名片（杜杜龍 2026-12-19）：只能傳聊天名錄裡有的會員（好友、同中心、上下線、聊過的人），不能傳秘書等特殊帳號。
        const p = b.contact.startsWith("@") ? null : await personFor(db, act, b.contact.slice(0, 80));
        if (!p) fail(404, "not_found", "找不到這位會員");
        o = { kind: "contact", body: p!.name || "會員", ref: p!.sub };
      }
      if (typeof b.itemId === "string" && b.itemId) {
        // 傳檔案：檔案一定是「我自己 Line雲端頻道裡的」（先用儲存櫃的上傳存進去），訊息只記檔案編號，不存第二份。
        const it = await ctx.db.prepare("SELECT id, owner_sub, kind, name FROM locker_items WHERE id = ?").bind(b.itemId.slice(0, 40)).first<{ id: string; owner_sub: string; kind: string; name: string }>();
        if (!it || it.owner_sub !== s.sub) fail(404, "not_found", "找不到這個檔案（只能傳自己 Line雲端頻道裡的檔案）");
        if (it!.kind === "link") fail(400, "bad_request", "連結請直接貼在訊息裡傳送");
        o = { kind: it!.kind === "image" || it!.kind === "video" ? it!.kind : "file", body: it!.name, ref: it!.id };
      }
      // 秘書回覆之前：對方還沒拿到的群發先放進對話（不然之後才補進去，順序會跑到這則回覆的後面）。
      if (sec) {
        const peer = await db.prepare("SELECT peer_sub FROM chat_members WHERE sub = ? AND conv_id = ?").bind(act.sub, convId(id)).first<{ peer_sub: string }>();
        if (peer?.peer_sub) await bcSync(ctx, peer.peer_sub);
      }
      // 用秘書身分回覆時記下實際是誰回的（之後換人擔任也查得到）。
      const sent = await sendMsg(db, act, convId(id), { ...o, meta: sec ? JSON.stringify({ by: me.sub, name: me.name }) : null, replyTo: typeof b.replyTo === "number" && b.replyTo > 0 ? Math.floor(b.replyTo) : undefined });
      const to = sent.to;
      // 自動存進 Line雲端頻道「聊天檔案」：檔案馬上搬（很快）；網址要讀網頁標題，放背景做。
      const owner = { sub: s.sub, name: me.name };
      if (o.ref && o.kind !== "contact") await archiveToChatFolder(ctx, owner, { itemId: o.ref }).catch(() => undefined);
      else if (CHAT_URL_RE.test(o.body)) {
        CHAT_URL_RE.lastIndex = 0;
        const job = archiveToChatFolder(ctx, owner, { texts: [o.body] }).catch(() => undefined);
        if (ctx.defer) ctx.defer(job);
        else await job;
      }
      CHAT_URL_RE.lastIndex = 0;
      const [msg] = await withFiles(ctx, [sent.msg], { db, me: act });
      // 推播給對方（背景做；沒有開通知的裝置就沒有）。聊天訊息不進「系統」通知清單。寫給秘書的＝推給目前擔任秘書的會員。
      const push = (async () => {
        const payload = { title: to === CHAT_SECRETARY ? `${me.name}（寫給${CHAT_SECRETARY_NAME}）` : act.name, body: chatPreview(msg!.kind, msg!.body).slice(0, 120), link: `/chat/${id}${to === CHAT_SECRETARY ? "?as=sec" : ""}`, now: true };
        for (const target of await pushTargets(db, to, s.sub)) {
          const { results } = await ctx.db.prepare("SELECT endpoint, p256dh, auth FROM push_subscriptions WHERE member_sub = ?").bind(target).all<{ endpoint: string; p256dh: string; auth: string }>();
          for (const d of results) if ((await sendPush(ctx.env, d, payload)) === "gone") await ctx.db.prepare("DELETE FROM push_subscriptions WHERE endpoint = ?").bind(d.endpoint).run();
        }
      })().catch(() => undefined);
      if (ctx.defer) ctx.defer(push);
      return { msg };
    },
  ],
  // 選擇訊息 › 分享給聊天好友（杜杜龍 2026-12-18，仿 LINE）：可以複選訊息、複選很多位；人多時在背景慢慢送。
  [
    "POST",
    /^\/chat\/convs\/(\d+)\/forward$/,
    async (ctx, [id]) => {
      const { db, act, sec } = await chatAs(ctx);
      const b = await readJson<{ seqs?: unknown; to?: unknown; note?: unknown }>(ctx.req);
      const note = typeof b.note === "string" ? b.note.slice(0, 2000) : "";
      const seqs = Array.isArray(b.seqs) ? b.seqs.filter((x): x is number => typeof x === "number") : [];
      const to = Array.isArray(b.to) ? b.to.filter((x): x is string => typeof x === "string").slice(0, CHAT_FWD_MAX.people) : [];
      if (!seqs.length) fail(400, "bad_request", "請先選要分享的訊息");
      if (!to.length) fail(400, "bad_request", "請先勾選要分享給誰");
      const live = sec ? undefined : await liveOf(ctx, db, act);
      const s0 = requireMember(ctx);
      const job = (async () => {
        const done = await forwardMsgs(db, act, convId(id), seqs, to, live, note);
        // 分享出去的文字（含那一句話）裡的網址也存進自己的「聊天檔案」；別人的檔案不存（不另存副本）。
        const texts = await chatTexts(db, act, convId(id), seqs);
        await archiveToChatFolder(ctx, { sub: s0.sub, name: s0.name }, { texts: [...texts, note] }).catch(() => undefined);
        for (const sub of done) await pushTo(ctx, db, sub, act.name, `分享了 ${seqs.length} 則訊息給你`).catch(() => undefined);
        return done.length;
      })();
      // 人少就等送完再回（失敗看得到）；人多就背景送。
      if (to.length * seqs.length > 40 && ctx.defer) {
        ctx.defer(job.catch(() => undefined));
        return { sent: to.length, background: true };
      }
      return { sent: await job, background: false };
    },
  ],
  // 只能看的聊天畫面（AI助理(LINE)、系統、留言）分享「站內」：把畫面上的原文當文字訊息送給好友（杜杜龍 2026-12-18）。
  [
    "POST",
    /^\/chat\/forward-text$/,
    async (ctx) => {
      const { db, me } = await chatCtx(ctx);
      const b = await readJson<{ texts?: unknown; to?: unknown; note?: unknown }>(ctx.req);
      const note = typeof b.note === "string" ? b.note.slice(0, 2000) : "";
      const texts = Array.isArray(b.texts) ? b.texts.filter((x): x is string => typeof x === "string") : [];
      const to = Array.isArray(b.to) ? b.to.filter((x): x is string => typeof x === "string").slice(0, CHAT_FWD_MAX.people) : [];
      if (!texts.length) fail(400, "bad_request", "請先選要分享的訊息");
      if (!to.length) fail(400, "bad_request", "請先勾選要分享給誰");
      const live = await liveOf(ctx, db, me);
      const s0 = requireMember(ctx);
      const job = (async () => {
        const done = await forwardTexts(db, me, texts, to, live, note);
        await archiveToChatFolder(ctx, { sub: s0.sub, name: s0.name }, { texts: [...texts, note] }).catch(() => undefined);
        for (const sub of done) await pushTo(ctx, db, sub, me.name, `分享了 ${texts.length} 則訊息給你`).catch(() => undefined);
        return done.length;
      })();
      if (to.length * texts.length > 40 && ctx.defer) {
        ctx.defer(job.catch(() => undefined));
        return { sent: to.length, background: true };
      }
      return { sent: await job, background: false };
    },
  ],
  // 長按訊息 › 收回（只能收回自己的；資料庫原文永久保留，畫面顯示「已收回訊息」）
  [
    "POST",
    /^\/chat\/convs\/(\d+)\/msgs\/(\d+)\/recall$/,
    async (ctx, [id, seq]) => {
      const { db, act } = await chatAs(ctx);
      await recallMsg(db, act, convId(id), Number(seq));
      return { ok: true };
    },
  ],
  // 長按訊息 › 刪除（杜杜龍 2026-12-22：重複送出的訊息要能刪、不留痕跡）：只能刪自己（或秘書角色）傳的。
  // body：seqs＝這個聊天室裡要刪的幾則；all＝true 且這則是群發＝這次群發從所有收到的人那邊一起刪（背景執行）。
  [
    "POST",
    /^\/chat\/convs\/(\d+)\/erase$/,
    async (ctx, [id]) => {
      const { db, act, s, sec } = await chatAs(ctx);
      if (s.viewAs) fail(403, "forbidden", "「檢視身份」模式只能看，不能刪除");
      // 只開放給秘書、只能整批收回廣播（群發）訊息（杜杜龍 2026-12-22）。
      if (!sec) fail(403, "forbidden", `只有「${CHAT_SECRETARY_NAME}」可以收回廣播訊息`);
      const b = await readJson<{ bc?: unknown }>(ctx.req);
      const bc = typeof b.bc === "number" && Number.isSafeInteger(b.bc) ? b.bc : 0;
      if (!bc) fail(400, "bad_request", "只有廣播訊息可以收回");
      if (isPreview(ctx)) fail(400, "preview", BC_PREVIEW_OFF);
      // 新架構：標成已收回（只改一筆），其他收到的人下次打開 App 時就從對話裡刪掉；這個對話現在就刪。
      const [m, e] = await Promise.all([import("../core/chat-broadcast.ts"), import("../core/chat-broadcast-env.ts")]);
      await m.eraseBroadcast(e.bcDeps(ctx.env), bc, "");
      return { erased: await eraseMsgs(db, act, convId(id), { bc }) };
    },
  ],
  [
    "POST",
    /^\/chat\/convs\/(\d+)\/pin$/,
    async (ctx, [id]) => {
      const { db, act } = await chatAs(ctx);
      const b = await readJson<{ on?: unknown }>(ctx.req);
      await pinConv(db, act.sub, convId(id), b.on === true);
      return { ok: true };
    },
  ],
  // 名單長按：自己把某個人加到（或移出）好友／中心／上線／下線分類（杜杜龍 2026-12-22）。
  [
    "POST",
    /^\/chat\/tag$/,
    async (ctx) => {
      const { db, me } = await chatCtx(ctx);
      const b = await readJson<{ sub?: unknown; tab?: unknown; on?: unknown }>(ctx.req);
      await setChatTag(db, me, String(b.sub ?? "").slice(0, 80), b.tab, b.on === true);
      return { ok: true };
    },
  ],
  [
    "GET",
    /^\/chat\/link$/,
    // 訊息裡網址的預覽（標題、預覽圖）：同一個網址全站只抓一次；抓不到回 og: null。
    async (ctx) => {
      requireMember(ctx);
      // 本站網址：直接算和 LINE 一樣的分享卡（標題、預覽圖；儲存櫃檔案＝會員名字＋檔案縮圖），見 worker.ts。
      const self = {
        host: ctx.url.hostname,
        og: async (u: URL) => {
          const base = (await resolveShareMeta(ctx.db, u, ctx.env).catch(() => null)) ?? (await defaultShareMeta(ctx.db, u).catch(() => null));
          const lk = await lockerShareCard(ctx.env, ctx.db, u.pathname, u.origin).catch(() => null);
          const title = lk?.title || base?.title || "";
          const image = lk?.image || base?.image || null;
          return title || image ? { title, image } : null;
        },
      };
      return { og: await chatLinkOg(chatDb(ctx.env), ctx.url.searchParams.get("u") ?? "", self).catch(() => null) };
    },
  ],
  // ---------- 後台：指定哪些會員擔任「寰宇總部祕書」（只有杜杜龍；可以多位，共用同一個秘書信箱，杜杜龍 2026-12-21；對話紀錄跟著角色走） ----------
  [
    "GET",
    /^\/admin\/chat-secretary$/,
    async (ctx): Promise<ChatSecretaries> => {
      requireSuperAdmin(ctx);
      const list = await secretariesOf(chatDb(ctx.env));
      const out: ChatSecretaryInfo[] = [];
      for (const x of list) {
        const p = await ctx.db.prepare("SELECT name, avatar FROM member_profiles WHERE sub = ?").bind(x.sub).first<{ name: string | null; avatar: string | null }>().catch(() => null);
        out.push({ sub: x.sub, name: p?.name || x.name || "會員", avatarUrl: p?.avatar || null });
      }
      return { secretaries: out };
    },
  ],
  [
    "PUT",
    /^\/admin\/chat-secretary$/,
    async (ctx) => {
      requireSuperAdmin(ctx);
      // add＝加一位；remove＝拿掉一位（至少要留一位）。舊的 {sub}＝加一位（相容舊畫面）。
      const b = await readJson<{ sub?: unknown; add?: unknown; remove?: unknown; name?: unknown }>(ctx.req);
      const db = chatDb(ctx.env);
      const list = await secretariesOf(db);
      const rm = typeof b.remove === "string" ? b.remove : "";
      if (rm) {
        if (list.length <= 1) fail(400, "bad_request", "至少要留一位秘書");
        await setSecretaries(db, list.filter((x) => x.sub !== rm));
        return { ok: true };
      }
      const raw = typeof b.add === "string" ? b.add : typeof b.sub === "string" ? b.sub : "";
      const sub = raw.trim().slice(0, 80);
      if (!sub || sub.startsWith("@")) fail(400, "bad_request", "請選一位會員");
      const p = await ctx.db.prepare("SELECT name FROM member_profiles WHERE sub = ?").bind(sub).first<{ name: string | null }>().catch(() => null);
      await setSecretaries(db, [...list, { sub, name: (p?.name || (typeof b.name === "string" ? b.name : "")).slice(0, 50) }]);
      return { ok: true };
    },
  ],
  // ── 後台「聊天：會後會優先的中心」（杜杜龍 2026-12-18）：core/chat-amg-centers.ts ──
  [
    "GET",
    /^\/admin\/chat-amg-centers$/,
    async (ctx) => {
      const s = requireSuperAdmin(ctx);
      const m = await import("../core/chat-amg-centers.ts");
      const all = s.kind === "central" ? await centerList(s.token).catch(() => [] as string[]) : [];
      const stored = await m.storedAmgCenters(ctx.db);
      return { centers: stored ?? m.defaultAmgCenters(all), all, isDefault: !stored };
    },
  ],
  [
    "PUT",
    /^\/admin\/chat-amg-centers$/,
    async (ctx) => {
      requireSuperAdmin(ctx);
      const b = await readJson<{ centers?: unknown }>(ctx.req);
      const list = Array.isArray(b.centers) ? b.centers.filter((x): x is string => typeof x === "string").map((x) => x.trim().slice(0, 60)).filter(Boolean) : [];
      await assertCentralCenters(ctx, list); // 中心只能用會員中心的正式名稱（資料正本規則）
      await (await import("../core/chat-amg-centers.ts")).saveAmgCenters(ctx.db, list);
      return { ok: true };
    },
  ],
  // ── LINE助理（杜杜龍 2026-12-18）：我和 LINE 官方帳號互傳的紀錄。core/chat-line.ts ──
  [
    "GET",
    /^\/chat\/line$/,
    async (ctx) => {
      const s = requireMember(ctx);
      const m = await import("../core/chat-line.ts");
      const ids = await m.lineIdsOf(ctx.db, s.sub);
      if (!ctx.env.CHAT) return { bound: ids.length > 0, msgs: [] };
      const msgs = await m.lineLogOf(ctx.env.CHAT, ids);
      // 打開 LINE助理＝全部已讀（紅色泡泡消失；檢視他人身分時不改對方的已讀）。
      if (!s.viewAs) await m.markLineRead(ctx.env.CHAT, ids, s.sub).catch(() => undefined);
      return { bound: ids.length > 0, msgs };
    },
  ],
  // ── 秘書群發（杜杜龍 2026-12-18）：只有目前擔任秘書的會員。core/chat-broadcast.ts ──
  [
    "GET",
    /^\/chat\/broadcast\/access$/,
    async (ctx) => bcAccess(ctx),
  ],
  [
    "GET",
    /^\/chat\/broadcast$/,
    async (ctx) => {
      const { s, sender } = await secHolder(ctx);
      const [m, e] = await Promise.all([import("../core/chat-broadcast.ts"), import("../core/chat-broadcast-env.ts")]);
      return { ...(await m.broadcastInfo(e.bcDeps(ctx.env, s.kind === "central" ? s.token : ""), sender)), asSec: !sender };
    },
  ],
  [
    "POST",
    /^\/chat\/broadcast\/count$/,
    async (ctx) => {
      const { s } = await secHolder(ctx);
      const [m, e] = await Promise.all([import("../core/chat-broadcast.ts"), import("../core/chat-broadcast-env.ts")]);
      return { n: await m.broadcastCount(e.bcDeps(ctx.env, s.kind === "central" ? s.token : ""), m.broadcastFilter(await readJson<Record<string, unknown>>(ctx.req))) };
    },
  ],
  // 群發頁剛加的附件：檢查能不能傳，並回它的種類與名稱（畫面上列出來用）。
  [
    "POST",
    /^\/chat\/broadcast\/parts$/,
    async (ctx) => {
      const { s, db, me } = await secHolder(ctx);
      const b = await readJson<{ items?: unknown }>(ctx.req);
      return { parts: (await bcParts(ctx, db, s, me, b.items)).map((p) => ({ kind: p.kind, body: p.body })) };
    },
  ],
  // 先傳給自己看（只有用秘書身分發的才有）：同樣的內容用「寰宇總部」的身分傳進自己和總部的對話，回那個對話的編號。
  [
    "POST",
    /^\/chat\/broadcast\/test$/,
    async (ctx) => {
      const { s, db, me, sender } = await secHolder(ctx);
      if (sender) fail(400, "bad_request", "用自己的身分群發時沒有「先傳給自己」（不能和自己聊天）");
      const [m, e] = await Promise.all([import("../core/chat-broadcast.ts"), import("../core/chat-broadcast-env.ts")]);
      const b = await readJson<{ body?: unknown; items?: unknown }>(ctx.req);
      return { convId: await m.testBroadcast(e.bcDeps(ctx.env), { sub: s.sub, name: me.name, avatar: me.avatar }, typeof b.body === "string" ? b.body : "", await bcParts(ctx, db, s, me, b.items)) };
    },
  ],
  [
    "POST",
    /^\/chat\/broadcast$/,
    async (ctx) => {
      const { s, db, me, sender } = await secHolder(ctx);
      if (isPreview(ctx)) fail(400, "preview", BC_PREVIEW_OFF);
      const [m, e] = await Promise.all([import("../core/chat-broadcast.ts"), import("../core/chat-broadcast-env.ts")]);
      const d = e.bcDeps(ctx.env, s.kind === "central" ? s.token : "");
      const b = await readJson<Record<string, unknown>>(ctx.req);
      const parts = await bcParts(ctx, db, s, me, b.items);
      const r = await m.startBroadcast(d, { sub: s.sub, name: s.name }, typeof b.body === "string" ? b.body : "", m.broadcastFilter(b), sender, { parts, sendAt: typeof b.sendAt === "string" ? b.sendAt : "" });
      // 附件、文字裡的網址照聊天室的規則存進自己的「聊天檔案」。
      for (const p of parts) if (p.ref && p.kind !== "contact") await archiveToChatFolder(ctx, { sub: s.sub, name: me.name }, { itemId: p.ref }).catch(() => undefined);
      return r;
    },
  ],
  // 修改已發出（或預約中）的群發文字；收回（預約中的＝取消）。只能動自己這個身分發的（秘書們共用秘書的紀錄）。
  [
    "PUT",
    /^\/chat\/broadcast\/(\d+)$/,
    async (ctx, [id]) => {
      const { sender } = await secHolder(ctx);
      if (isPreview(ctx)) fail(400, "preview", BC_PREVIEW_OFF);
      const [m, e] = await Promise.all([import("../core/chat-broadcast.ts"), import("../core/chat-broadcast-env.ts")]);
      const b = await readJson<{ body?: unknown }>(ctx.req);
      await m.editBroadcast(e.bcDeps(ctx.env), Number(id), sender, typeof b.body === "string" ? b.body : "");
      return { ok: true };
    },
  ],
  [
    "DELETE",
    /^\/chat\/broadcast\/(\d+)$/,
    async (ctx, [id]) => {
      const { sender } = await secHolder(ctx);
      if (isPreview(ctx)) fail(400, "preview", BC_PREVIEW_OFF);
      const [m, e] = await Promise.all([import("../core/chat-broadcast.ts"), import("../core/chat-broadcast-env.ts")]);
      await m.eraseBroadcast(e.bcDeps(ctx.env), Number(id), sender);
      return { ok: true };
    },
  ],
  // 已收回的群發從紀錄刪掉（只是不再列出來）。
  [
    "POST",
    /^\/chat\/broadcast\/(\d+)\/hide$/,
    async (ctx, [id]) => {
      const { sender } = await secHolder(ctx);
      const [m, e] = await Promise.all([import("../core/chat-broadcast.ts"), import("../core/chat-broadcast-env.ts")]);
      await m.hideBroadcast(e.bcDeps(ctx.env), Number(id), sender);
      return { ok: true };
    },
  ],
];
