/**
 * 聊天的資料存取（杜杜龍 2026-12-18）。資料庫是獨立的 learn-chat（env.CHAT），規則見 docs/rules/chat.md。
 * 速度原則：清單讀 chat_members 的一頁（未讀數、最後一則都記在那一列）、聊天室讀 chat_msgs 的一頁；任何查詢都不可以掃整個對話的歷史。
 */
import { CHAT_MSG_PAGE, CHAT_PAGE, CHAT_PIN_MAX, CHAT_REL, CHAT_SECRETARY, CHAT_SECRETARY_NAME, CHAT_TEXT_MAX, chatPreview, type ChatConv, type ChatFilter, type ChatFriends, type ChatHome, type ChatMsg, type ChatMsgKind, type ChatPerson, type ChatReply, type ChatRoom, type ChatSearchHit, type ChatTab, type ChatUnread } from "../contract/chat.ts";
import type { D1Database, Env } from "../d1.ts";
import { fail } from "./base.ts";

const iso = () => new Date().toISOString();
export const chatDb = (env: Env): D1Database => env.CHAT ?? fail(503, "chat_off", "聊天功能還沒有開通");

/** 目前登入的人（從登入資料帶來的名字、頭像、中心）。 */
export type ChatMe = { sub: string; name: string; avatar: string; centerKey: string; centerLabel: string; rankLabel: string };

const CODE_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
export const newCode = () => [...crypto.getRandomValues(new Uint8Array(10))].map((b) => CODE_CHARS[b % CODE_CHARS.length]).join("");
/** 同一台伺服器 10 分鐘內同一個人資料沒變就不重寫名錄。 */
const seen = new Map<string, { sig: string; at: number; code: string }>();
export const clearChatMemo = () => (seen.clear(), (secMemo = null));

// ---------- 寰宇總部祕書（一個角色；由杜杜龍在後台指定哪位會員擔任） ----------
let secMemo: { sub: string; name: string; at: number } | null = null;
/** 目前擔任秘書的會員（沒設定＝空字串）。同一台伺服器 60 秒內不重查。 */
export async function secretaryOf(db: D1Database): Promise<{ sub: string; name: string }> {
  if (secMemo && Date.now() - secMemo.at < 60_000) return secMemo;
  const r = await db.prepare("SELECT value FROM chat_settings WHERE key = 'secretary'").first<{ value: string }>();
  let v: { sub?: unknown; name?: unknown } = {};
  try {
    v = r?.value ? (JSON.parse(r.value) as typeof v) : {};
  } catch {
    v = {};
  }
  secMemo = { sub: typeof v.sub === "string" ? v.sub : "", name: typeof v.name === "string" ? v.name : "", at: Date.now() };
  return secMemo;
}
export async function setSecretary(db: D1Database, sub: string, name: string): Promise<void> {
  await db.prepare("INSERT INTO chat_settings (key, value) VALUES ('secretary', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").bind(JSON.stringify({ sub, name })).run();
  secMemo = null;
}
/** 用「秘書」這個角色的身分看清單、回訊息（只有目前擔任秘書的會員可以）。 */
export const secretaryMe = (): ChatMe => ({ sub: CHAT_SECRETARY, name: CHAT_SECRETARY_NAME, avatar: "", centerKey: "", centerLabel: "", rankLabel: "" });

/** 把自己登記進會員名錄（名字、頭像、中心有變才寫）。回傳自己的加好友短碼。 */
export async function touchChatPerson(db: D1Database, me: ChatMe): Promise<string> {
  const sig = [me.name, me.avatar, me.centerKey, me.centerLabel, me.rankLabel].join("|");
  const memo = seen.get(me.sub);
  // 10 分鐘內資料沒變：完全不碰資料庫（底部選單的未讀數每 30 秒會經過這裡）。
  if (memo && memo.sig === sig && Date.now() - memo.at < 600_000) return memo.code;
  const row = await db.prepare("SELECT code, name, avatar, center_key, center_label, rank_label FROM chat_people WHERE sub = ?").bind(me.sub).first<{ code: string; name: string; avatar: string; center_key: string; center_label: string; rank_label: string }>();
  if (row && [row.name, me.avatar ? row.avatar : me.avatar, row.center_key, row.center_label, row.rank_label].join("|") === sig) {
    seen.set(me.sub, { sig, at: Date.now(), code: row.code });
    return row.code;
  }
  const code = row?.code ?? newCode();
  // 這次登入沒帶到頭像（會員中心偶爾沒給）就保留原本的，不可把頭像洗成空白（杜杜龍 2026-12-19 回報陳泰榮頭像變成「陳」字）。
  await db
    .prepare("INSERT INTO chat_people (sub, name, avatar, center_key, center_label, rank_label, code, seen_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(sub) DO UPDATE SET name = excluded.name, avatar = CASE WHEN excluded.avatar = '' THEN chat_people.avatar ELSE excluded.avatar END, center_key = excluded.center_key, center_label = excluded.center_label, rank_label = excluded.rank_label, seen_at = excluded.seen_at")
    .bind(me.sub, me.name, me.avatar, me.centerKey, me.centerLabel, me.rankLabel, code, iso())
    .run();
  seen.set(me.sub, { sig, at: Date.now(), code });
  return code;
}

type PersonRow = { sub: string; name: string | null; avatar: string | null; center_key: string | null; center_label: string | null; rank_label: string | null; is_friend?: number | null; link_rel?: number | null; friend_at?: string | null };
/**
 * 從全體已註冊會員名冊即時算出來的關係（core/chat-directory.ts；杜杜龍 2026-12-18：對方沒用過聊天也要列出）。
 * 中心、上手名字只在記憶體，不寫進聊天資料庫。
 */
export type ChatLive = { center: string[]; up: string[]; down: string[]; /** 同一個會後會小組（會後會小組白金領導人填同一位，含領導人本人）。 */ amg?: string[] };
export const NO_LIVE: ChatLive = { center: [], up: [], down: [], amg: [] };
type LiveRel = Map<string, number>;
const liveRelOf = (live: ChatLive): LiveRel => {
  const m: LiveRel = new Map();
  const add = (subs: string[], bit: number) => subs.forEach((s) => m.set(s, (m.get(s) ?? 0) | bit));
  add(live.center, CHAT_REL.center), add(live.up, CHAT_REL.up), add(live.down, CHAT_REL.down), add(live.amg ?? [], CHAT_REL.amg);
  return m;
};
const relOf = (r: PersonRow, myCenter: string, lr?: LiveRel) => (r.is_friend ? CHAT_REL.friend : 0) | (myCenter && r.center_key === myCenter ? CHAT_REL.center : 0) | (r.link_rel ?? 0) | (lr?.get(r.sub) ?? 0);
const toPerson = (r: PersonRow, myCenter: string, lr?: LiveRel): ChatPerson => ({ sub: r.sub, name: r.name || "會員", avatarUrl: r.avatar || null, center: r.center_label ?? "", rankLabel: r.rank_label ?? "", rel: relOf(r, myCenter, lr), ...(r.friend_at ? { friendAt: r.friend_at } : {}) });

/** 某個人對我來說是誰（名字、頭像、關係）。名錄裡沒有這個人回 null。 */
export async function personFor(db: D1Database, me: ChatMe, sub: string): Promise<ChatPerson | null> {
  const r = await db
    .prepare("SELECT p.sub, p.name, p.avatar, p.center_key, p.center_label, p.rank_label, (f.friend_sub IS NOT NULL) AS is_friend, l.rel AS link_rel FROM chat_people p LEFT JOIN chat_friends f ON f.sub = ?1 AND f.friend_sub = p.sub LEFT JOIN chat_links l ON l.sub = ?1 AND l.other_sub = p.sub WHERE p.sub = ?2")
    .bind(me.sub, sub)
    .first<PersonRow>();
  return r ? toPerson(r, me.centerKey) : null;
}

/** 好友頁：好友、同中心、上線、下線四份名單（同中心最多列 500 位，依名字排）。 */
export async function chatFriends(db: D1Database, me: ChatMe, code: string, live: ChatLive = NO_LIVE): Promise<ChatFriends> {
  const cols = "p.sub, p.name, p.avatar, p.center_key, p.center_label, p.rank_label";
  const joins = "LEFT JOIN chat_friends f ON f.sub = ?1 AND f.friend_sub = p.sub LEFT JOIN chat_links l ON l.sub = ?1 AND l.other_sub = p.sub";
  const lr = liveRelOf(live);
  const [friends, center, links, extra] = await Promise.all([
    db.prepare(`SELECT ${cols}, 1 AS is_friend, l.rel AS link_rel, f.at AS friend_at FROM chat_friends f JOIN chat_people p ON p.sub = f.friend_sub LEFT JOIN chat_links l ON l.sub = ?1 AND l.other_sub = p.sub WHERE f.sub = ?1 ORDER BY p.name LIMIT 2000`).bind(me.sub).all<PersonRow>(),
    me.centerKey ? db.prepare(`SELECT ${cols}, (f.friend_sub IS NOT NULL) AS is_friend, l.rel AS link_rel FROM chat_people p ${joins} WHERE p.center_key = ?2 AND p.sub <> ?1 ORDER BY p.name LIMIT 500`).bind(me.sub, me.centerKey).all<PersonRow>() : Promise.resolve({ results: [] as PersonRow[] }),
    db.prepare(`SELECT ${cols}, (f.friend_sub IS NOT NULL) AS is_friend, k.rel AS link_rel FROM chat_links k JOIN chat_people p ON p.sub = k.other_sub LEFT JOIN chat_friends f ON f.sub = ?1 AND f.friend_sub = p.sub WHERE k.sub = ?1 ORDER BY p.name LIMIT 2000`).bind(me.sub).all<PersonRow>(),
    lr.size ? db.prepare(`SELECT ${cols}, (f.friend_sub IS NOT NULL) AS is_friend, l.rel AS link_rel FROM chat_people p ${joins} WHERE p.sub IN (SELECT value FROM json_each(?2)) AND p.sub <> ?1 LIMIT 5000`).bind(me.sub, JSON.stringify([...lr.keys()])).all<PersonRow>() : Promise.resolve({ results: [] as PersonRow[] }),
  ]);
  const map = (rows: PersonRow[]) => rows.map((r) => toPerson(r, me.centerKey, lr));
  const byName = (a: ChatPerson, b: ChatPerson) => a.name.localeCompare(b.name, "zh-Hant");
  const uniq = (list: ChatPerson[]) => [...new Map(list.map((p) => [p.sub, p])).values()].sort(byName);
  const extraList = map(extra.results);
  const linked = uniq([...map(links.results), ...extraList]);
  const centerList = uniq([...map(center.results), ...extraList.filter((p) => p.rel & CHAT_REL.center)]);
  // 「好友」＝所有有關係的人（杜杜龍 2026-12-18）：自己加的好友＋同中心＋上線＋下線，同一人只列一次、依名字排。
  const all = new Map<string, ChatPerson>();
  for (const p of [...map(friends.results), ...centerList, ...linked]) all.set(p.sub, all.get(p.sub) ?? p);
  const friendList = [...all.values()].sort(byName);
  return { me: { code, name: me.name, avatarUrl: me.avatar || null }, friends: friendList, center: centerList, amg: extraList.filter((p) => p.rel & CHAT_REL.amg), up: linked.filter((p) => p.rel & CHAT_REL.up), down: linked.filter((p) => p.rel & CHAT_REL.down) };
}

/** 用短碼加好友（互相加）。回傳對方。 */
export async function addFriendByCode(db: D1Database, me: ChatMe, code: string): Promise<ChatPerson> {
  const p = (await db.prepare("SELECT sub FROM chat_people WHERE code = ?").bind(code.toUpperCase()).first<{ sub: string }>()) ?? fail(404, "not_found", "找不到這個行動條碼的會員，請對方重新打開他的行動條碼再試一次");
  if (p.sub === me.sub) fail(400, "self", "這是你自己的行動條碼");
  if (p.sub.startsWith("@")) fail(404, "not_found", "找不到這個行動條碼的會員，請對方重新打開他的行動條碼再試一次");
  const at = iso();
  await db.batch([db.prepare("INSERT OR IGNORE INTO chat_friends (sub, friend_sub, at) VALUES (?, ?, ?)").bind(me.sub, p.sub, at), db.prepare("INSERT OR IGNORE INTO chat_friends (sub, friend_sub, at) VALUES (?, ?, ?)").bind(p.sub, me.sub, at)]);
  return (await personFor(db, me, p.sub))!;
}

/**
 * 在對方的個人頁按「加好友」（杜杜龍 2026-12-18）：按了就生效、互相加（和掃行動條碼一樣）。
 * 對方還沒開過聊天也可以加：先用他的會員資料在名錄放一筆，之後他自己開 App 會更新。
 */
export async function addFriendBySub(db: D1Database, me: ChatMe, target: { sub: string; name: string; avatar: string }): Promise<void> {
  if (!target.sub || target.sub.startsWith("@")) fail(404, "not_found", "找不到這位會員");
  if (target.sub === me.sub) fail(400, "self", "這是你自己");
  const at = iso();
  await db.batch([
    db.prepare("INSERT OR IGNORE INTO chat_people (sub, name, avatar, code, seen_at) VALUES (?, ?, ?, ?, '')").bind(target.sub, target.name, target.avatar, newCode()),
    db.prepare("INSERT OR IGNORE INTO chat_friends (sub, friend_sub, at) VALUES (?, ?, ?)").bind(me.sub, target.sub, at),
    db.prepare("INSERT OR IGNORE INTO chat_friends (sub, friend_sub, at) VALUES (?, ?, ?)").bind(target.sub, me.sub, at),
  ]);
}
/** 他是不是我的好友。 */
export async function isFriend(db: D1Database, me: string, sub: string): Promise<boolean> {
  return !!(await db.prepare("SELECT 1 AS x FROM chat_friends WHERE sub = ? AND friend_sub = ?").bind(me, sub).first());
}

/**
 * 把中央回來的「我的團隊（下線）」名單記下來：我 → 他是下線、他 → 我是上線；順便把還沒開過聊天的人先放進名錄（之後他自己開 App 會更新）。
 * 一次最多 1000 位（中央的上限）。
 */
export async function saveDownline(db: D1Database, me: ChatMe, members: { sub: string; name: string; avatar: string; centerLabel: string; rankLabel: string }[]): Promise<void> {
  const at = iso();
  const stmts = members
    .filter((m) => m.sub && m.sub !== me.sub)
    .flatMap((m) => [
      db.prepare("INSERT INTO chat_links (sub, other_sub, rel, at) VALUES (?, ?, ?, ?) ON CONFLICT(sub, other_sub) DO UPDATE SET rel = chat_links.rel | excluded.rel, at = excluded.at, named = 0").bind(me.sub, m.sub, CHAT_REL.down, at),
      db.prepare("INSERT INTO chat_links (sub, other_sub, rel, at) VALUES (?, ?, ?, ?) ON CONFLICT(sub, other_sub) DO UPDATE SET rel = chat_links.rel | excluded.rel, at = excluded.at, named = 0").bind(m.sub, me.sub, CHAT_REL.up, at),
      db.prepare("INSERT OR IGNORE INTO chat_people (sub, name, avatar, center_label, rank_label, code, seen_at) VALUES (?, ?, ?, ?, ?, ?, '')").bind(m.sub, m.name, m.avatar, m.centerLabel, m.rankLabel, newCode()),
    ]);
  for (let i = 0; i < stmts.length; i += 90) await db.batch(stmts.slice(i, i + 90));
  await db.prepare("UPDATE chat_people SET team_at = ? WHERE sub = ?").bind(at, me.sub).run();
}
/** 團隊名單多久沒同步了（毫秒）；沒同步過回無限大。 */
export async function teamAge(db: D1Database, sub: string): Promise<number> {
  const r = await db.prepare("SELECT team_at FROM chat_people WHERE sub = ?").bind(sub).first<{ team_at: string }>();
  return r?.team_at ? Date.now() - Date.parse(r.team_at) : Infinity;
}

const SECRETARY_PERSON: ChatPerson = { sub: CHAT_SECRETARY, name: CHAT_SECRETARY_NAME, avatarUrl: null, center: "", rankLabel: "", rel: 0 };
type ConvRow = PersonRow & { conv_id: number; unread: number; last_at: string; last_text: string; last_mine: number; pinned_at: string | null };
const LIST_SQL = `SELECT m.conv_id, m.unread, m.last_at, m.last_text, m.last_mine, m.pinned_at, m.peer_sub AS sub, p.name, p.avatar, p.center_key, p.center_label, p.rank_label, (f.friend_sub IS NOT NULL) AS is_friend, l.rel AS link_rel
  FROM chat_members m LEFT JOIN chat_people p ON p.sub = m.peer_sub LEFT JOIN chat_friends f ON f.sub = m.sub AND f.friend_sub = m.peer_sub LEFT JOIN chat_links l ON l.sub = m.sub AND l.other_sub = m.peer_sub`;
const toConv = (r: ConvRow, myCenter: string, lr?: LiveRel): ChatConv => ({ id: r.conv_id, peer: toPerson(r, myCenter, lr), lastAt: r.last_at, lastText: r.last_text, lastMine: !!r.last_mine, unread: r.unread, pinned: !!r.pinned_at });
/** 分類的條件。中心要帶我的中心（放在 ?2）；其他分類不需要多帶參數。 */
// 「好友」分類＝自己加的好友＋同中心＋上線＋下線（杜杜龍 2026-12-18）；同中心要帶我的中心（?2），沒有中心時 ?2 是空字串、不算同中心。
// ?3＝這個分類即時算出來的會員代號（JSON 陣列，名冊裡的中心／上線／下線）。
const IN_LIVE = "m.peer_sub IN (SELECT value FROM json_each(?3))";
const tabWhere = (tab: ChatTab): string =>
  tab === "friend" ? `AND (f.friend_sub IS NOT NULL OR (?2 <> '' AND p.center_key = ?2) OR COALESCE(l.rel, 0) <> 0 OR ${IN_LIVE})`
  : tab === "center" ? `AND ((?2 <> '' AND p.center_key = ?2) OR ${IN_LIVE})`
  : tab === "amg" ? `AND ${IN_LIVE}`
  : tab === "up" ? `AND ((COALESCE(l.rel, 0) & ${CHAT_REL.up}) <> 0 OR ${IN_LIVE})`
  : tab === "down" ? `AND ((COALESCE(l.rel, 0) & ${CHAT_REL.down}) <> 0 OR ${IN_LIVE})`
  : "";

/**
 * 聊天清單的一頁（新的在前；cursor＝上一頁最後一列的時間）。第一頁最前面另外放釘選的對話（最多 5 個）。
 * 各分類的未讀數只看「有未讀的那幾列」（有專用索引），不會隨對話變多而變慢。
 */
export async function chatHome(db: D1Database, me: ChatMe, tab: ChatTab, filter: ChatFilter, cursor: string, live: ChatLive = NO_LIVE): Promise<ChatHome> {
  if (tab === "center" && !me.centerKey && !live.center.length) tab = "all", (filter = "time"), (cursor = "~none"); // 沒有中心：中心分類是空的
  const lr = liveRelOf(live);
  const tabLive = tab === "center" ? live.center : tab === "amg" ? (live.amg ?? []) : tab === "up" ? live.up : tab === "down" ? live.down : [...lr.keys()];
  const base: unknown[] = tab === "all" ? [me.sub] : [me.sub, me.centerKey, JSON.stringify(tabLive)];
  // 「寰宇總部祕書」那一列另外放最前面（下面），一般清單與釘選都不含它。
  const where = `WHERE m.sub = ?1 AND m.last_at <> '' AND m.peer_sub <> '${CHAT_SECRETARY}' ${tabWhere(tab)} ${filter === "unread" ? "AND m.unread > 0" : filter === "read" ? "AND m.unread = 0" : ""}`;
  const none = cursor === "~none";
  // 「依時間排序（最舊的在上面）」（杜杜龍 2026-12-18）：同一份清單倒過來排。
  const old = filter === "old";
  const wantSec = tab === "all" && !cursor && me.sub !== CHAT_SECRETARY;
  const [page, pins, unreadRows, secRow] = await Promise.all([
    none ? Promise.resolve({ results: [] as ConvRow[] }) : db.prepare(`${LIST_SQL} ${where} AND m.pinned_at IS NULL ${cursor ? `AND m.last_at ${old ? ">" : "<"} ?${base.length + 1}` : ""} ORDER BY m.last_at ${old ? "ASC" : "DESC"} LIMIT ${CHAT_PAGE + 1}`).bind(...base, ...(cursor ? [cursor] : [])).all<ConvRow>(),
    cursor ? Promise.resolve({ results: [] as ConvRow[] }) : db.prepare(`${LIST_SQL} ${where} AND m.pinned_at IS NOT NULL ORDER BY m.pinned_at DESC LIMIT ${CHAT_PIN_MAX}`).bind(...base).all<ConvRow>(),
    db.prepare(`${LIST_SQL} WHERE m.sub = ?1 AND m.unread > 0 LIMIT 2000`).bind(me.sub).all<ConvRow>(),
    wantSec ? db.prepare(`${LIST_SQL} WHERE m.sub = ?1 AND m.peer_sub = '${CHAT_SECRETARY}'`).bind(me.sub).first<ConvRow>() : Promise.resolve(null),
  ]);
  const rows = page.results.slice(0, CHAT_PAGE);
  const unread: ChatUnread = { all: 0, friend: 0, center: 0, amg: 0, up: 0, down: 0 };
  for (const r of unreadRows.results) {
    const rel = relOf(r, me.centerKey, lr);
    unread.all += r.unread;
    if (rel) unread.friend += r.unread; // 好友＝所有有關係的人
    if (rel & CHAT_REL.center) unread.center += r.unread;
    if (rel & CHAT_REL.amg) unread.amg += r.unread;
    if (rel & CHAT_REL.up) unread.up += r.unread;
    if (rel & CHAT_REL.down) unread.down += r.unread;
  }
  const secretary: ChatConv | undefined = wantSec ? (secRow ? { ...toConv(secRow, me.centerKey, lr), pinned: true } : { id: 0, peer: SECRETARY_PERSON, lastAt: "", lastText: "", lastMine: false, unread: 0, pinned: true }) : undefined;
  return { convs: [...pins.results, ...rows].map((r) => toConv(r, me.centerKey, lr)), next: page.results.length > CHAT_PAGE ? rows[rows.length - 1]!.last_at : "", unread, ...(secretary ? { secretary } : {}) };
}
/** 底部選單的未讀總數（只加有未讀的那幾列）。 */
export async function chatUnreadTotal(db: D1Database, sub: string): Promise<number> {
  return (await db.prepare("SELECT COALESCE(SUM(unread), 0) AS n FROM chat_members WHERE sub = ? AND unread > 0").bind(sub).first<{ n: number }>())?.n ?? 0;
}

/**
 * 打開和某個人的對話（沒有就建立）。只能找「有關係的人」：好友、同中心、上線、下線，或已經聊過的人；
 * 其他人要先掃行動條碼加好友（避免陌生人亂傳訊息）。
 */
export async function openConv(db: D1Database, me: ChatMe, peerSub: string, live: ChatLive = NO_LIVE, /** 群發（有中心職務的夥伴發給符合條件的會員，杜杜龍 2026-12-18）：不必先是好友。 */ force = false): Promise<number> {
  if (!peerSub || peerSub === me.sub) fail(400, "bad_request", "不能和自己聊天");
  const [a, b] = me.sub < peerSub ? [me.sub, peerSub] : [peerSub, me.sub];
  const old = await db.prepare("SELECT id FROM chat_convs WHERE a_sub = ? AND b_sub = ?").bind(a, b).first<{ id: number }>();
  if (old) return old.id;
  const p = (await personFor(db, me, peerSub)) ?? fail(404, "not_found", "找不到這位會員");
  // 任何會員都可以找「寰宇總部祕書」；秘書（角色）也可以主動找任何會員。
  // 全體會員名冊算出來的同中心／上線／下線（對方沒用過聊天）也可以直接聊（杜杜龍 2026-12-18）。
  const liveRel = live.center.includes(peerSub) || live.up.includes(peerSub) || live.down.includes(peerSub) || !!live.amg?.includes(peerSub);
  if (!force && !p.rel && !liveRel && peerSub !== CHAT_SECRETARY && me.sub !== CHAT_SECRETARY) fail(403, "not_related", "要先加好友才能聊天");
  const at = iso();
  await db.prepare("INSERT OR IGNORE INTO chat_convs (a_sub, b_sub, created_at) VALUES (?, ?, ?)").bind(a, b, at).run();
  const id = (await db.prepare("SELECT id FROM chat_convs WHERE a_sub = ? AND b_sub = ?").bind(a, b).first<{ id: number }>())!.id;
  await db.batch([db.prepare("INSERT OR IGNORE INTO chat_members (sub, conv_id, peer_sub) VALUES (?, ?, ?)").bind(me.sub, id, peerSub), db.prepare("INSERT OR IGNORE INTO chat_members (sub, conv_id, peer_sub) VALUES (?, ?, ?)").bind(peerSub, id, me.sub)]);
  return id;
}

type MemberRow = { peer_sub: string; unread: number; read_seq: number };
const myRow = async (db: D1Database, sub: string, convId: number) => (await db.prepare("SELECT peer_sub, unread, read_seq FROM chat_members WHERE sub = ? AND conv_id = ?").bind(sub, convId).first<MemberRow>()) ?? fail(404, "not_found", "找不到這個聊天室");
type MsgRow = { seq: number; by_sub: string; kind: ChatMsgKind; body: string; ref: string | null; at: string; meta?: string | null };
/** 訊息＋它的檔案編號（傳送者 LINE雲頻道裡的檔案；網址層再換成可以看的檔案資料，不直接給前端）。 */
export type ChatMsgRef = ChatMsg & { ref?: string };
const metaOf = (m: string | null | undefined): { reply?: ChatReply; recalled?: string; bc?: number } => {
  try {
    return m ? JSON.parse(m) : {};
  } catch {
    return {};
  }
};
/** 收回的訊息：資料庫原文永久保留（杜杜龍「所有留言都無法刪除」），只是兩邊畫面都不再顯示內容。 */
const toMsg = (r: MsgRow, me: string): ChatMsgRef => {
  const m = metaOf(r.meta);
  if (m.recalled) return { seq: r.seq, mine: r.by_sub === me, kind: "text", body: "", at: r.at, recalled: true };
  return { seq: r.seq, mine: r.by_sub === me, kind: r.kind, body: r.body, at: r.at, ...(r.ref ? { ref: r.ref } : {}), ...(m.reply ? { reply: m.reply } : {}) };
};
const NOT_RECALLED = `(meta IS NULL OR meta NOT LIKE '%"recalled"%')`;

/**
 * 聊天室的一頁訊息，並把這個對話標成已讀。
 * before＝往上翻更舊的一頁；after＝只拿這一則之後的新訊息（開著聊天室時定時問）；都沒給＝最新的一頁。訊息一律舊的在前、最新的在下面。
 */
export async function chatRoom(db: D1Database, me: ChatMe, convId: number, o: { before?: number; after?: number; /** 搜尋跳到舊訊息：before 之前、一直讀到這一則（含）為止。 */ from?: number; /** false＝畫面沒有真的在看（App 縮到背景、切到別的分頁）：只讀訊息、不算已讀（杜杜龍 2026-12-18）。 */ seen?: boolean } = {}): Promise<ChatRoom & { msgs: ChatMsgRef[] }> {
  const mine = await myRow(db, me.sub, convId);
  const span = o.after == null && o.from != null;
  const sql = o.after != null ? "SELECT seq, by_sub, kind, body, ref, at, meta FROM chat_msgs WHERE conv_id = ? AND seq > ? ORDER BY seq LIMIT 200" : span ? "SELECT seq, by_sub, kind, body, ref, at, meta FROM chat_msgs WHERE conv_id = ? AND seq < ? AND seq >= ? ORDER BY seq DESC LIMIT 3000" : `SELECT seq, by_sub, kind, body, ref, at, meta FROM chat_msgs WHERE conv_id = ? AND seq < ? ORDER BY seq DESC LIMIT ${CHAT_MSG_PAGE + 1}`;
  const binds: (string | number)[] = [convId, o.after ?? o.before ?? Number.MAX_SAFE_INTEGER, ...(span ? [Math.max(0, o.from! - 3)] : [])];
  const [msgs, peerRow, peer] = await Promise.all([
    db.prepare(sql).bind(...binds).all<MsgRow>(),
    db.prepare("SELECT read_seq FROM chat_members WHERE sub = ? AND conv_id = ?").bind(mine.peer_sub, convId).first<{ read_seq: number }>(),
    personFor(db, me, mine.peer_sub),
  ]);
  if (mine.unread > 0 && !o.before && o.seen !== false) await db.prepare("UPDATE chat_members SET unread = 0, read_seq = last_seq WHERE sub = ? AND conv_id = ?").bind(me.sub, convId).run();
  const rows = o.after != null ? msgs.results : span ? [...msgs.results].reverse() : msgs.results.slice(0, CHAT_MSG_PAGE).reverse();
  const more = o.after == null && (span ? (rows[0]?.seq ?? 0) > 1 : msgs.results.length > CHAT_MSG_PAGE);
  // 開著聊天室定時問新訊息時，也告訴前端最近被收回的（畫面上已經有的那幾則要改成「已收回訊息」）。
  const recalled =
    o.after != null ? (await db.prepare(`SELECT seq FROM chat_msgs WHERE conv_id = ? AND seq > ? AND seq <= ? AND NOT ${NOT_RECALLED}`).bind(convId, Math.max(0, o.after - 300), o.after).all<{ seq: number }>()).results.map((r) => r.seq) : undefined;
  return { id: convId, peer: peer ?? { sub: mine.peer_sub, name: "會員", avatarUrl: null, center: "", rankLabel: "", rel: 0 }, msgs: rows.map((r) => toMsg(r, me.sub)), peerRead: peerRow?.read_seq ?? 0, more, ...(recalled?.length ? { recalled } : {}) };
}

// ---------- 搜尋（杜杜龍 2026-12-18：右上角放大鏡只搜尋目前這一頁的內容，操作仿 LINE） ----------
const likeOf = (q: string) => `%${q.replace(/[\\%_]/g, (x) => `\\${x}`)}%`;
const cleanQ = (q: string) => q.replace(/\s+/g, " ").trim().slice(0, 50);
/** 這個聊天室裡含有關鍵字的訊息（只找文字訊息），舊的在前；最多 1000 則。 */
export async function findInConv(db: D1Database, me: ChatMe, convId: number, q: string): Promise<number[]> {
  await myRow(db, me.sub, convId);
  const k = cleanQ(q);
  if (!k) return [];
  const { results } = await db.prepare(`SELECT seq, body FROM chat_msgs WHERE conv_id = ? AND kind = 'text' AND ${NOT_RECALLED} AND body LIKE ? ESCAPE '\\' ORDER BY seq LIMIT 1000`).bind(convId, likeOf(k)).all<{ seq: number; body: string }>();
  // 一個「出現的地方」算一筆（杜杜龍 2026-12-18：同一則出現兩次要算 2）：同一則出現幾次，編號就重複幾次。
  const kl = k.toLowerCase();
  const out: number[] = [];
  for (const r of results) {
    const low = r.body.toLowerCase();
    let n = 0;
    for (let at = low.indexOf(kl); at >= 0; at = low.indexOf(kl, at + kl.length)) n++;
    for (let i = 0; i < Math.max(1, n); i++) out.push(r.seq);
  }
  return out;
}
/** 日曆跳日期：這一天（台灣時間）以後的第一則訊息；沒有就跳最後一則之前的最近一則。 */
export async function seqOnDate(db: D1Database, me: ChatMe, convId: number, ymd: string): Promise<number | null> {
  await myRow(db, me.sub, convId);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(ymd)) fail(400, "bad_request", "日期格式不對");
  const from = new Date(`${ymd}T00:00:00+08:00`).toISOString();
  const r = (await db.prepare("SELECT seq FROM chat_msgs WHERE conv_id = ? AND at >= ? ORDER BY seq LIMIT 1").bind(convId, from).first<{ seq: number }>()) ?? (await db.prepare("SELECT seq FROM chat_msgs WHERE conv_id = ? ORDER BY seq DESC LIMIT 1").bind(convId).first<{ seq: number }>());
  return r?.seq ?? null;
}
/** 聊天首頁搜尋：我所有對話裡含有關鍵字的文字訊息（新的在前，最多 100 則）。 */
export async function searchMyMsgs(db: D1Database, me: ChatMe, q: string): Promise<ChatSearchHit[]> {
  const k = cleanQ(q);
  if (!k) return [];
  const { results } = await db
    .prepare("SELECT m.conv_id, m.seq, m.body, m.at, cm.peer_sub FROM chat_members cm JOIN chat_msgs m ON m.conv_id = cm.conv_id WHERE cm.sub = ? AND m.kind = 'text' AND (m.meta IS NULL OR m.meta NOT LIKE '%\"recalled\"%') AND m.body LIKE ? ESCAPE '\\' ORDER BY m.at DESC LIMIT 100")
    .bind(me.sub, likeOf(k))
    .all<{ conv_id: number; seq: number; body: string; at: string; peer_sub: string }>();
  const people = new Map<string, ChatPerson | null>();
  for (const sub of new Set(results.map((r) => r.peer_sub))) people.set(sub, await personFor(db, me, sub));
  return results.map((r) => ({ convId: r.conv_id, seq: r.seq, body: r.body, at: r.at, peer: people.get(r.peer_sub) ?? { sub: r.peer_sub, name: "會員", avatarUrl: null, center: "", rankLabel: "", rel: 0 } }));
}

/**
 * 傳一則訊息。同一個 batch（要嘛全成功、要嘛全沒有）：對話的編號＋1 → 寫訊息 → 更新兩個人的清單列（對方未讀＋1）。
 * 回傳這一則與收件人（用來推播）。
 */
export async function sendMsg(db: D1Database, me: ChatMe, convId: number, o: { kind?: ChatMsgKind; body: string; ref?: string | null; meta?: string | null; /** 回覆哪一則（長按 › 回覆）。 */ replyTo?: number }): Promise<{ msg: ChatMsgRef; to: string }> {
  const mine = await myRow(db, me.sub, convId);
  if (o.replyTo) {
    const t = await db.prepare("SELECT seq, by_sub, kind, body, ref, at, meta FROM chat_msgs WHERE conv_id = ? AND seq = ?").bind(convId, o.replyTo).first<MsgRow>();
    if (t && !metaOf(t.meta).recalled) {
      const name = t.by_sub === me.sub ? me.name : ((await personFor(db, me, t.by_sub))?.name ?? "會員");
      o = { ...o, meta: JSON.stringify({ ...metaOf(o.meta), reply: { seq: t.seq, name, text: chatPreview(t.kind, t.body) } }) };
    }
  }
  const kind = o.kind ?? "text";
  const body = o.body.replace(/\r/g, "").trim();
  if (kind === "text" && !body) fail(400, "bad_request", "請輸入訊息");
  if (body.length > CHAT_TEXT_MAX) fail(400, "bad_request", `訊息太長了（最多 ${CHAT_TEXT_MAX} 字）`);
  const at = iso();
  const preview = chatPreview(kind, body);
  const seq = "(SELECT last_seq FROM chat_convs WHERE id = ?)";
  await db.batch([
    db.prepare("UPDATE chat_convs SET last_seq = last_seq + 1 WHERE id = ?").bind(convId),
    db.prepare("INSERT INTO chat_msgs (conv_id, seq, by_sub, kind, body, ref, meta, at) SELECT id, last_seq, ?, ?, ?, ?, ?, ? FROM chat_convs WHERE id = ?").bind(me.sub, kind, body, o.ref ?? null, o.meta ?? null, at, convId),
    db.prepare(`UPDATE chat_members SET last_seq = ${seq}, read_seq = ${seq}, unread = 0, last_at = ?, last_text = ?, last_mine = 1 WHERE sub = ? AND conv_id = ?`).bind(convId, convId, at, preview, me.sub, convId),
    db.prepare(`UPDATE chat_members SET last_seq = ${seq}, unread = unread + 1, last_at = ?, last_text = ?, last_mine = 0 WHERE sub = ? AND conv_id = ?`).bind(convId, at, preview, mine.peer_sub, convId),
  ]);
  const row = (await db.prepare("SELECT seq, by_sub, kind, body, ref, at, meta FROM chat_msgs WHERE conv_id = ? AND by_sub = ? AND at = ? ORDER BY seq DESC LIMIT 1").bind(convId, me.sub, at).first<MsgRow>())!;
  return { msg: toMsg(row, me.sub), to: mine.peer_sub };
}

/** 分享（轉傳）訊息一次最多幾則、給幾位。 */
export const CHAT_FWD_MAX = { msgs: 20, people: 500 };
/**
 * 分享訊息給其他聊天好友（杜杜龍 2026-12-18，仿 LINE「選擇訊息 › 分享」）：把選的訊息用我的名義一則一則傳到每一位的對話。
 * 檔案訊息只轉傳檔案編號（檔案仍只在原傳送者的 LINE雲頻道，不存第二份）；收回的不轉。回傳實際送到的人（不能聊的人略過）。
 */
export async function forwardMsgs(db: D1Database, me: ChatMe, fromConv: number, seqs: number[], to: string[], live: ChatLive = NO_LIVE, /** 分享時另外打的一句話（接在分享的訊息後面送）。 */ note = ""): Promise<string[]> {
  await myRow(db, me.sub, fromConv);
  const want = [...new Set(seqs.filter((n) => Number.isSafeInteger(n) && n > 0))].slice(0, CHAT_FWD_MAX.msgs);
  if (!want.length) fail(400, "bad_request", "請先選要分享的訊息");
  const { results } = await db.prepare(`SELECT seq, by_sub, kind, body, ref, at, meta FROM chat_msgs WHERE conv_id = ? AND seq IN (SELECT value FROM json_each(?)) AND ${NOT_RECALLED} ORDER BY seq`).bind(fromConv, JSON.stringify(want)).all<MsgRow>();
  if (!results.length) fail(400, "bad_request", "選的訊息已經收回了");
  const done: string[] = [];
  for (const sub of [...new Set(to)].filter((x) => x && x !== me.sub).slice(0, CHAT_FWD_MAX.people)) {
    const conv = await openConv(db, me, sub, live).catch(() => 0);
    if (!conv) continue;
    for (const r of results) await sendMsg(db, me, conv, { kind: r.kind, body: r.body, ref: r.ref });
    if (note.trim()) await sendMsg(db, me, conv, { kind: "text", body: note.trim() });
    done.push(sub);
  }
  return done;
}

/**
 * 把一段段文字分享給聊天好友（杜杜龍 2026-12-18：AI助理(LINE)、系統、留言這些「只能看」的畫面，分享「站內」用這個；
 * 內容就是畫面上看到的那則原文，不加其他文字）。每段當一則文字訊息送出。
 */
export async function forwardTexts(db: D1Database, me: ChatMe, texts: string[], to: string[], live: ChatLive = NO_LIVE, note = ""): Promise<string[]> {
  const want = texts.map((t) => t.trim().slice(0, CHAT_TEXT_MAX)).filter(Boolean).slice(0, CHAT_FWD_MAX.msgs);
  if (!want.length) fail(400, "bad_request", "請先選要分享的訊息");
  const done: string[] = [];
  for (const sub of [...new Set(to)].filter((x) => x && x !== me.sub && !x.startsWith("@")).slice(0, CHAT_FWD_MAX.people)) {
    const conv = await openConv(db, me, sub, live).catch(() => 0);
    if (!conv) continue;
    for (const body of want) await sendMsg(db, me, conv, { kind: "text", body });
    if (note.trim()) await sendMsg(db, me, conv, { kind: "text", body: note.trim() });
    done.push(sub);
  }
  return done;
}

/**
 * 收回自己傳的訊息（杜杜龍 2026-12-18 長按選單保留「收回」）：兩邊畫面改成「已收回訊息」，
 * 但資料庫的原文永久保留、不刪除（「所有留言都無法刪除，永久保留對話紀錄」）。群發的訊息不能收回。
 */
export async function recallMsg(db: D1Database, me: ChatMe, convId: number, seq: number): Promise<void> {
  const mine = await myRow(db, me.sub, convId);
  const r = await db.prepare("SELECT by_sub, meta FROM chat_msgs WHERE conv_id = ? AND seq = ?").bind(convId, seq).first<{ by_sub: string; meta: string | null }>();
  if (!r) fail(404, "not_found", "找不到這則訊息");
  if (r!.by_sub !== me.sub) fail(403, "forbidden", "只能收回自己傳的訊息");
  const m = metaOf(r!.meta);
  if (m.bc) fail(400, "bad_request", "群發的訊息不能收回");
  if (m.recalled) return;
  const at = iso();
  await db.batch([
    db.prepare("UPDATE chat_msgs SET meta = ? WHERE conv_id = ? AND seq = ?").bind(JSON.stringify({ ...m, recalled: at }), convId, seq),
    // 收回的是最後一則：清單上的預覽也改掉
    db.prepare("UPDATE chat_members SET last_text = ? WHERE conv_id = ? AND last_seq = ? AND sub IN (?, ?)").bind(`${me.name}已收回訊息`, convId, seq, me.sub, mine.peer_sub),
  ]);
}

/** 釘選／取消釘選（最多 5 個）。 */
export async function pinConv(db: D1Database, sub: string, convId: number, on: boolean): Promise<void> {
  const row = await myRow(db, sub, convId);
  if (row.peer_sub === CHAT_SECRETARY) fail(400, "pin_fixed", `「${CHAT_SECRETARY_NAME}」固定在最上面，不用釘選也不能取消`);
  if (on) {
    const n = await db.prepare("SELECT COUNT(*) AS n FROM chat_members WHERE sub = ? AND pinned_at IS NOT NULL AND conv_id <> ?").bind(sub, convId).first<{ n: number }>();
    if ((n?.n ?? 0) >= CHAT_PIN_MAX) fail(400, "pin_full", `最多只能釘選 ${CHAT_PIN_MAX} 個聊天，請先取消其中一個`);
  }
  await db.prepare("UPDATE chat_members SET pinned_at = ? WHERE sub = ? AND conv_id = ?").bind(on ? iso() : null, sub, convId).run();
}
