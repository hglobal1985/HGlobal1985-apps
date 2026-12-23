/**
 * 聊天的資料存取（杜杜龍 2026-12-18）。資料庫是獨立的 learn-chat（env.CHAT），規則見 docs/rules/chat.md。
 * 速度原則：清單讀 chat_members 的一頁（未讀數、最後一則都記在那一列）、聊天室讀 chat_msgs 的一頁；任何查詢都不可以掃整個對話的歷史。
 */
import { CHAT_PAGE, CHAT_PIN_MAX, CHAT_REL, CHAT_SECRETARY, CHAT_SECRETARY_NAME, CHAT_TAG_TABS, CHAT_TEXT_MAX, chatPreview, type ChatConv, type ChatFilter, type ChatFoundPerson, type ChatFriends, type ChatHome, type ChatMsg, type ChatMsgKind, type ChatPerson, type ChatReply, type ChatRoom, type ChatSearchHit, type ChatTab, type ChatUnread } from "../contract/chat.ts";
import { NO_LEGAL_NAME } from "../contract/members-courses.ts";
import type { D1Database, D1PreparedStatement, Env } from "../d1.ts";
import { fail } from "./base.ts";
import type { RoomMsgRow } from "./chat-room-core.ts";
import { ROOM_UNINIT } from "./chat-room-core.ts";
import { doRooms, type ChatRooms } from "./chat-rooms.ts";

const iso = () => new Date().toISOString();
/**
 * 聊天資料庫＋聊天室小房間（杜杜龍 2026-12-19 聊天擴充到 20 萬人）：訊息存在每個對話自己的房間（core/chat-room-core.ts），
 * 聊天資料庫只留清單、名錄、好友這些小資料。一律用 chatDb(env) 取得，不要直接用 env.CHAT（拿不到房間）。
 */
export type ChatDb = D1Database & { rooms?: ChatRooms };
const wrapped = new WeakMap<object, ChatDb>();
export const chatDb = (env: Env): ChatDb => {
  const d = env.CHAT ?? fail(503, "chat_off", "聊天功能還沒有開通");
  let w = wrapped.get(d);
  if (!w) {
    w = { prepare: (q) => d.prepare(q), batch: (st) => d.batch(st), rooms: env.CHAT_ROOM && env.CHAT_INBOX ? doRooms(env.CHAT_ROOM, env.CHAT_INBOX) : undefined };
    wrapped.set(d, w);
  }
  return w;
};
const roomsOf = (db: D1Database): ChatRooms => (db as ChatDb).rooms ?? fail(503, "chat_off", "聊天功能還沒有開通");
/**
 * 對某個對話的房間做一個動作。房間第一次用到還不知道成員是誰：查聊天資料庫補上再做一次（也因此舊對話不用搬家）。
 * 成員檢查在房間裡做（不是這個對話的人一律「找不到這個聊天室」）。
 */
async function roomOp<T>(db: D1Database, convId: number, op: string, body: Record<string, unknown>): Promise<T> {
  const r = roomsOf(db);
  try {
    return await r.room<T>(convId, op, body);
  } catch (e) {
    if (!(e instanceof Error && (e as { code?: string }).code === ROOM_UNINIT)) throw e;
  }
  const c = (await db.prepare("SELECT a_sub, b_sub FROM chat_convs WHERE id = ?").bind(convId).first<{ a_sub: string; b_sub: string }>()) ?? fail(404, "not_found", "找不到這個聊天室");
  await r.room(convId, "init", { a: c.a_sub, b: c.b_sub });
  return r.room<T>(convId, op, body);
}
/** 這些人的聊天清單有變化：信箱旗子版本加 1（底部未讀數、聊天首頁下次定時詢問才會重讀）。 */
export const bumpChat = (db: D1Database, subs: string[]) => roomsOf(db).bump(subs).catch(() => undefined);
/** 這些人目前的信箱旗子版本（合成一個字串）；讀不到回空字串（當作有變化）。 */
export const chatVer = (db: D1Database, subs: string[]) => ((db as ChatDb).rooms ? (db as ChatDb).rooms!.ver(subs) : Promise.resolve(""));

/** 目前登入的人（從登入資料帶來的名字、頭像、中心）。 */
export type ChatMe = { sub: string; name: string; avatar: string; centerKey: string; centerLabel: string; rankLabel: string };

const CODE_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
export const newCode = () => [...crypto.getRandomValues(new Uint8Array(10))].map((b) => CODE_CHARS[b % CODE_CHARS.length]).join("");
/** 同一台伺服器 10 分鐘內同一個人資料沒變就不重寫名錄。 */
const seen = new Map<string, { sig: string; at: number; code: string }>();
export const clearChatMemo = () => (seen.clear(), (secMemo = null));

// ---------- 寰宇總部祕書（一個角色；由杜杜龍在後台指定哪些會員擔任，可以多位，杜杜龍 2026-12-21） ----------
export type SecretaryPerson = { sub: string; name: string };
let secMemo: { list: SecretaryPerson[]; at: number } | null = null;
/** 目前擔任秘書的所有會員（沒設定＝空清單）。舊格式 {sub,name}（只有一位）也讀得懂。同一台伺服器 60 秒內不重查。 */
export async function secretariesOf(db: D1Database): Promise<SecretaryPerson[]> {
  if (secMemo && Date.now() - secMemo.at < 60_000) return secMemo.list;
  const r = await db.prepare("SELECT value FROM chat_settings WHERE key = 'secretary'").first<{ value: string }>();
  let v: { sub?: unknown; name?: unknown; list?: unknown } = {};
  try {
    v = r?.value ? (JSON.parse(r.value) as typeof v) : {};
  } catch {
    v = {};
  }
  const raw = Array.isArray(v.list) ? (v.list as { sub?: unknown; name?: unknown }[]) : [v];
  const list = raw.filter((x) => x && typeof x.sub === "string" && x.sub).map((x) => ({ sub: x.sub as string, name: typeof x.name === "string" ? x.name : "" }));
  secMemo = { list, at: Date.now() };
  return list;
}
/** 這位會員是不是目前擔任秘書的其中一位。 */
export async function isSecretary(db: D1Database, sub: string): Promise<boolean> {
  return !!sub && (await secretariesOf(db)).some((x) => x.sub === sub);
}
export async function setSecretaries(db: D1Database, list: SecretaryPerson[]): Promise<void> {
  const seen = new Set<string>();
  const clean = list.filter((x) => x.sub && !x.sub.startsWith("@") && !seen.has(x.sub) && (seen.add(x.sub), true)).slice(0, 20);
  await db.prepare("INSERT INTO chat_settings (key, value) VALUES ('secretary', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").bind(JSON.stringify({ list: clean })).run();
  secMemo = null;
}
/** 用「秘書」這個角色的身分看清單、回訊息（只有目前擔任秘書的會員可以）。 */
export const secretaryMe = (): ChatMe => ({ sub: CHAT_SECRETARY, name: CHAT_SECRETARY_NAME, avatar: "", centerKey: "", centerLabel: "", rankLabel: "" });

/**
 * 把自己登記進會員名錄（名字、頭像、中心有變才寫）。回傳自己的加好友短碼。
 * unsure＝會員中心這次沒有回答、不知道他的中心：沿用名錄裡記的中心（同時填回 me，這次的「中心」分類才不會變空的），不可以寫成沒有中心。
 */
export async function touchChatPerson(db: D1Database, me: ChatMe, unsure = false): Promise<string> {
  const sig = [me.name, me.avatar, me.centerKey, me.centerLabel, me.rankLabel].join("|");
  const memo = seen.get(me.sub);
  // 10 分鐘內資料沒變：完全不碰資料庫（底部選單的未讀數每 30 秒會經過這裡）。
  if (memo && memo.sig === sig && Date.now() - memo.at < 600_000) return memo.code;
  const row = await db.prepare("SELECT code, name, avatar, center_key, center_label, rank_label FROM chat_people WHERE sub = ?").bind(me.sub).first<{ code: string; name: string; avatar: string; center_key: string; center_label: string; rank_label: string }>();
  if (row && unsure) {
    me.centerKey = row.center_key ?? "";
    me.centerLabel = row.center_label ?? "";
    me.rankLabel ||= row.rank_label ?? "";
    return row.code;
  }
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
/** 關係對照表；tags＝我自己長按歸類的（chat_tags，杜杜龍 2026-12-22），和系統算的分開放，才知道哪些可以自己拿掉。 */
type LiveRel = Map<string, number> & { tags?: Map<string, number> };
/** 我自己歸類的人（只影響我看到的分類，不能拿來判斷能不能聊天、也不影響對方）。 */
const tagsOf = async (db: D1Database, sub: string) => new Map((await db.prepare("SELECT other_sub, tags FROM chat_tags WHERE sub = ? LIMIT 5000").bind(sub).all<{ other_sub: string; tags: number }>()).results.map((r) => [r.other_sub, r.tags]));
const tagged = (tags: Map<string, number>, bit: number) => [...tags].filter(([, t]) => t & bit).map(([s]) => s);
/** 長按名單：把某個人加到（或移出）好友／中心／上線／下線分類。 */
export async function setChatTag(db: D1Database, me: ChatMe, otherSub: string, tab: unknown, on: boolean): Promise<void> {
  const t = CHAT_TAG_TABS.find((x) => x === tab) ?? fail(400, "bad_request", "沒有這個分類");
  if (!otherSub || otherSub.startsWith("@") || otherSub === me.sub) fail(400, "bad_request", "這一位不能歸類");
  if (!(await db.prepare("SELECT 1 AS x FROM chat_people WHERE sub = ?").bind(otherSub).first())) fail(404, "not_found", "找不到這位會員");
  const bit = CHAT_REL[t];
  if (on) await db.prepare("INSERT INTO chat_tags (sub, other_sub, tags, at) VALUES (?, ?, ?, ?) ON CONFLICT(sub, other_sub) DO UPDATE SET tags = chat_tags.tags | excluded.tags, at = excluded.at").bind(me.sub, otherSub, bit, iso()).run();
  else await db.batch([db.prepare("UPDATE chat_tags SET tags = tags & ~? WHERE sub = ? AND other_sub = ?").bind(bit, me.sub, otherSub), db.prepare("DELETE FROM chat_tags WHERE sub = ? AND other_sub = ? AND tags = 0").bind(me.sub, otherSub)]);
}
const liveRelOf = (live: ChatLive, tags?: Map<string, number>): LiveRel => {
  const m: LiveRel = new Map();
  m.tags = tags;
  const add = (subs: string[], bit: number) => subs.forEach((s) => m.set(s, (m.get(s) ?? 0) | bit));
  add(live.center, CHAT_REL.center), add(live.up, CHAT_REL.up), add(live.down, CHAT_REL.down), add(live.amg ?? [], CHAT_REL.amg);
  return m;
};
const relOf = (r: PersonRow, myCenter: string, lr?: LiveRel) => (r.is_friend ? CHAT_REL.friend : 0) | (myCenter && r.center_key === myCenter ? CHAT_REL.center : 0) | (r.link_rel ?? 0) | (lr?.get(r.sub) ?? 0);
const toPerson = (r: PersonRow, myCenter: string, lr?: LiveRel): ChatPerson => {
  const auto = relOf(r, myCenter, lr);
  const tag = (lr?.tags?.get(r.sub) ?? 0) & ~auto;
  return { sub: r.sub, name: r.name || NO_LEGAL_NAME, avatarUrl: r.avatar || null, center: r.center_label ?? "", rankLabel: r.rank_label ?? "", rel: auto | tag, ...(tag ? { tag } : {}), ...(r.friend_at ? { friendAt: r.friend_at } : {}) };
};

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
  const lr = liveRelOf(live, await tagsOf(db, me.sub));
  const known = [...new Set([...lr.keys(), ...lr.tags!.keys()])];
  const [friends, center, links, extra] = await Promise.all([
    db.prepare(`SELECT ${cols}, 1 AS is_friend, l.rel AS link_rel, f.at AS friend_at FROM chat_friends f JOIN chat_people p ON p.sub = f.friend_sub LEFT JOIN chat_links l ON l.sub = ?1 AND l.other_sub = p.sub WHERE f.sub = ?1 ORDER BY p.name LIMIT 2000`).bind(me.sub).all<PersonRow>(),
    me.centerKey ? db.prepare(`SELECT ${cols}, (f.friend_sub IS NOT NULL) AS is_friend, l.rel AS link_rel FROM chat_people p ${joins} WHERE p.center_key = ?2 AND p.sub <> ?1 ORDER BY p.name LIMIT 500`).bind(me.sub, me.centerKey).all<PersonRow>() : Promise.resolve({ results: [] as PersonRow[] }),
    db.prepare(`SELECT ${cols}, (f.friend_sub IS NOT NULL) AS is_friend, k.rel AS link_rel FROM chat_links k JOIN chat_people p ON p.sub = k.other_sub LEFT JOIN chat_friends f ON f.sub = ?1 AND f.friend_sub = p.sub WHERE k.sub = ?1 ORDER BY p.name LIMIT 2000`).bind(me.sub).all<PersonRow>(),
    known.length ? db.prepare(`SELECT ${cols}, (f.friend_sub IS NOT NULL) AS is_friend, l.rel AS link_rel FROM chat_people p ${joins} WHERE p.sub IN (SELECT value FROM json_each(?2)) AND p.sub <> ?1 LIMIT 5000`).bind(me.sub, JSON.stringify(known)).all<PersonRow>() : Promise.resolve({ results: [] as PersonRow[] }),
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
  const tags = await tagsOf(db, me.sub);
  const mine = tagged(tags, tab === "center" ? CHAT_REL.center : tab === "up" ? CHAT_REL.up : tab === "down" ? CHAT_REL.down : tab === "friend" ? ~0 : 0);
  if (tab === "center" && !me.centerKey && !live.center.length && !mine.length) tab = "all", (filter = "time"), (cursor = "~none"); // 沒有中心：中心分類是空的
  const lr = liveRelOf(live, tags);
  const autoLive = tab === "center" ? live.center : tab === "amg" ? (live.amg ?? []) : tab === "up" ? live.up : tab === "down" ? live.down : [...lr.keys()];
  const tabLive = mine.length ? [...new Set([...autoLive, ...mine])] : autoLive;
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
    const rel = relOf(r, me.centerKey, lr) | (tags.get(r.sub) ?? 0);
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

/** 最新一則還沒看的聊天（App 開著時上方橫幅用，杜杜龍 2026-12-23）。 */
export async function chatLastUnread(db: D1Database, sub: string): Promise<{ conv: number; name: string; text: string; at: string } | null> {
  const r = await db
    .prepare("SELECT m.conv_id AS conv, m.peer_sub AS peer, p.name AS name, m.last_text AS text, m.last_at AS at FROM chat_members m LEFT JOIN chat_people p ON p.sub = m.peer_sub WHERE m.sub = ? AND m.unread > 0 AND m.last_mine = 0 ORDER BY m.last_at DESC LIMIT 1")
    .bind(sub)
    .first<{ conv: number; peer: string; name: string | null; text: string; at: string }>();
  return r ? { conv: r.conv, name: r.peer === CHAT_SECRETARY ? CHAT_SECRETARY_NAME : r.name || "新訊息", text: r.text, at: r.at } : null;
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
  await roomsOf(db).room(id, "init", { a, b });
  return id;
}

type MemberRow = { peer_sub: string; unread: number; read_seq: number };
const myRow = async (db: D1Database, sub: string, convId: number) => (await db.prepare("SELECT peer_sub, unread, read_seq FROM chat_members WHERE sub = ? AND conv_id = ?").bind(sub, convId).first<MemberRow>()) ?? fail(404, "not_found", "找不到這個聊天室");
type MsgRow = { seq: number; by_sub: string; kind: ChatMsgKind; body: string; ref: string | null; at: string; meta?: string | null };
/** 訊息＋它的檔案編號（傳送者 Line雲端頻道裡的檔案；網址層再換成可以看的檔案資料，不直接給前端）。 */
export type ChatMsgRef = ChatMsg & { ref?: string };
const metaOf = (m: string | null | undefined): { reply?: ChatReply; recalled?: string; bc?: number; by?: string; name?: string } => {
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
  // 多位秘書共用同一個聊天（杜杜龍 2026-12-21）：用秘書身分看時，秘書送出的訊息標出實際是哪一位傳的；會員那邊看不到。
  const by = me === CHAT_SECRETARY && r.by_sub === CHAT_SECRETARY && typeof m.name === "string" && m.name ? { by: m.name.slice(0, 50) } : {};
  // 自己送出的群發標上群發編號（可以整批刪除，杜杜龍 2026-12-22）；對方看不到。
  const bc = r.by_sub === me && typeof m.bc === "number" ? { bc: m.bc } : {};
  return { seq: r.seq, mine: r.by_sub === me, kind: r.kind, body: r.body, at: r.at, ...(r.ref ? { ref: r.ref } : {}), ...(m.reply ? { reply: m.reply } : {}), ...by, ...bc };
};

/**
 * 聊天室的一頁訊息，並把這個對話標成已讀。
 * before＝往上翻更舊的一頁；after＝只拿這一則之後的新訊息（開著聊天室時定時問）；都沒給＝最新的一頁。訊息一律舊的在前、最新的在下面。
 */
export async function chatRoom(db: D1Database, me: ChatMe, convId: number, o: { before?: number; after?: number; /** 搜尋跳到舊訊息：before 之前、一直讀到這一則（含）為止。 */ from?: number; /** false＝畫面沒有真的在看（App 縮到背景、切到別的分頁）：只讀訊息、不算已讀（杜杜龍 2026-12-18）。 */ seen?: boolean } = {}): Promise<ChatRoom & { msgs: ChatMsgRef[] }> {
  const seen = o.seen !== false;
  // 訊息、已讀都在這個對話的房間裡（不碰聊天資料庫）；開著聊天室每幾秒問一次也只問房間。
  const first = o.after == null && o.before == null && o.from == null;
  // 第一次打開：先記下「進來之前有幾則未讀」（畫面用來放「以下為尚未閱讀的訊息」分隔列，杜杜龍 2026-12-22），再讀訊息、算已讀。
  const unreadWas = first ? ((await db.prepare("SELECT unread FROM chat_members WHERE sub = ? AND conv_id = ?").bind(me.sub, convId).first<{ unread: number }>())?.unread ?? 0) : 0;
  const r = await roomOp<{ msgs: RoomMsgRow[]; more: boolean; peer: string; peerRead: number; advanced: boolean; recalled: number[]; erased?: number[]; readBcs?: number[]; lastSeq?: number }>(db, convId, "page", { sub: me.sub, before: o.before, after: o.after, from: o.from, seen });
  // 這次新讀到的群發：那幾次群發的已讀人數加 1。
  if (r.readBcs?.length) await db.prepare("UPDATE chat_broadcasts SET read_n = read_n + 1 WHERE id IN (SELECT value FROM json_each(?))").bind(JSON.stringify(r.readBcs.slice(0, 100))).run().catch(() => undefined);
  // 讀到新訊息（或第一次打開）：清單的未讀數歸零，信箱旗子加 1（底部數字下次就會更新）。
  if (seen && o.before == null && (r.advanced || first)) {
    const done = await db.prepare("UPDATE chat_members SET unread = 0, read_seq = last_seq WHERE sub = ? AND conv_id = ? AND unread > 0").bind(me.sub, convId).run();
    if ((done.meta?.changes ?? 0) > 0 || r.advanced) await bumpChat(db, [me.sub]);
  }
  // 定時詢問（after）不用再查對方資料（畫面已經有了）。
  const peer = o.after == null ? await personFor(db, me, r.peer) : null;
  return { id: convId, peer: peer ?? { sub: r.peer, name: "會員", avatarUrl: null, center: "", rankLabel: "", rel: 0 }, msgs: r.msgs.map((m) => toMsg(m as MsgRow, me.sub)), peerRead: r.peerRead, more: r.more, ...(r.recalled.length ? { recalled: r.recalled } : {}), ...(r.erased?.length ? { erased: r.erased } : {}), ...(first ? { unreadWas, lastSeq: r.lastSeq ?? 0 } : {}) };
}

// ---------- 搜尋（杜杜龍 2026-12-18：右上角放大鏡只搜尋目前這一頁的內容，操作仿 LINE） ----------
const cleanQ = (q: string) => q.replace(/\s+/g, " ").trim().slice(0, 50);
/** 這個聊天室裡含有關鍵字的訊息（只找文字訊息），舊的在前；最多 1000 則。 */
export async function findInConv(db: D1Database, me: ChatMe, convId: number, q: string): Promise<number[]> {
  return roomOp<number[]>(db, convId, "find", { sub: me.sub, q: cleanQ(q) });
}
/** 日曆跳日期：這一天（台灣時間）以後的第一則訊息；沒有就跳最後一則之前的最近一則。 */
export async function seqOnDate(db: D1Database, me: ChatMe, convId: number, ymd: string): Promise<number | null> {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(ymd)) fail(400, "bad_request", "日期格式不對");
  return roomOp<number | null>(db, convId, "date", { sub: me.sub, from: new Date(`${ymd}T00:00:00+08:00`).toISOString() });
}
const likeName = (q: string) => `%${q.replace(/[\\%_]/g, (x) => `\\${x}`)}%`;
/**
 * 用名字找人（杜杜龍 2026-12-22 回報：搜尋「測試」只出現一個人）：找的是資料庫裡所有「跟我有關係的人」——聊過的、好友、同中心、上線、下線，
 * 不是只找畫面上已經載入的那一頁。所有對話都算（convId＝已經有對話的編號；沒有＝0，點了才建立）。最多 200 位。
 * 秘書身分（寰宇總部可以找任何會員）：全部會員都找，extra＝會員名冊（主資料庫）裡名字符合的人，聊天名錄裡沒有的也補上。
 */
export async function searchPeople(db: D1Database, me: ChatMe, q: string, live: ChatLive = NO_LIVE, extra: { sub: string; name: string; avatar: string }[] = []): Promise<ChatFoundPerson[]> {
  const k = cleanQ(q);
  if (!k) return [];
  const lr = liveRelOf(live);
  const all = me.sub === CHAT_SECRETARY;
  const { results } = await db
    .prepare(`SELECT p.sub, p.name, p.avatar, p.center_key, p.center_label, p.rank_label, (f.friend_sub IS NOT NULL) AS is_friend, l.rel AS link_rel, m.conv_id, m.last_at
      FROM chat_people p LEFT JOIN chat_friends f ON f.sub = ?1 AND f.friend_sub = p.sub LEFT JOIN chat_links l ON l.sub = ?1 AND l.other_sub = p.sub LEFT JOIN chat_members m ON m.sub = ?1 AND m.peer_sub = p.sub
      WHERE p.name LIKE ?2 ESCAPE '\\' AND p.sub <> ?1 AND p.sub NOT LIKE '@%'
      ${all ? "" : "AND (f.friend_sub IS NOT NULL OR (?3 <> '' AND p.center_key = ?3) OR COALESCE(l.rel, 0) <> 0 OR COALESCE(m.last_at, '') <> '' OR p.sub IN (SELECT value FROM json_each(?4)))"}
      ORDER BY COALESCE(m.last_at, '') DESC, p.name LIMIT 200`)
    .bind(...(all ? [me.sub, likeName(k)] : [me.sub, likeName(k), me.centerKey, JSON.stringify([...lr.keys()])]))
    .all<PersonRow & { conv_id: number | null; last_at: string | null }>();
  const out: ChatFoundPerson[] = results.map((r) => ({ ...toPerson(r, me.centerKey, lr), convId: r.conv_id ?? 0 }));
  const have = new Set(out.map((p) => p.sub));
  for (const x of extra) if (!have.has(x.sub) && x.sub !== me.sub) out.push({ sub: x.sub, name: x.name, avatarUrl: x.avatar || null, center: "", rankLabel: "", rel: 0, convId: 0 });
  return out.slice(0, 200);
}
/**
 * 聊天首頁搜尋：我所有對話裡含有關鍵字的文字訊息（新的在前，最多 100 則）。
 * 訊息分散在各房間：只問最近有往來的 200 個對話，一次問 10 間；某一間暫時問不到就略過，不讓整個搜尋失敗。
 */
export async function searchMyMsgs(db: D1Database, me: ChatMe, q: string): Promise<ChatSearchHit[]> {
  const k = cleanQ(q);
  if (!k) return [];
  const convs = (await db.prepare("SELECT conv_id, peer_sub FROM chat_members WHERE sub = ? AND last_at <> '' ORDER BY last_at DESC LIMIT 200").bind(me.sub).all<{ conv_id: number; peer_sub: string }>()).results;
  const hits: { conv_id: number; seq: number; body: string; at: string; peer_sub: string }[] = [];
  for (let i = 0; i < convs.length; i += 10)
    await Promise.all(
      convs.slice(i, i + 10).map(async (c) => {
        const rows = await roomOp<{ seq: number; body: string; at: string }[]>(db, c.conv_id, "search", { sub: me.sub, q: k, limit: 100 }).catch(() => []);
        for (const r of rows) hits.push({ ...r, conv_id: c.conv_id, peer_sub: c.peer_sub });
      }),
    );
  const results = hits.sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0)).slice(0, 100);
  const people = new Map<string, ChatPerson | null>();
  for (const sub of new Set(results.map((r) => r.peer_sub))) people.set(sub, await personFor(db, me, sub));
  return results.map((r) => ({ convId: r.conv_id, seq: r.seq, body: r.body, at: r.at, peer: people.get(r.peer_sub) ?? { sub: r.peer_sub, name: "會員", avatarUrl: null, center: "", rankLabel: "", rel: 0 } }));
}

/**
 * 傳一則訊息：先存進這個對話的房間（房間給編號，同一間一次只處理一件，編號不會重複），
 * 再更新兩個人的清單列（對方未讀＋1），最後把兩個人的信箱旗子加 1。回傳這一則與收件人（用來推播）。
 */
export async function sendMsg(db: D1Database, me: ChatMe, convId: number, o: { kind?: ChatMsgKind; body: string; ref?: string | null; meta?: string | null; /** 回覆哪一則（長按 › 回覆）。 */ replyTo?: number }): Promise<{ msg: ChatMsgRef; to: string }> {
  const kind = o.kind ?? "text";
  const body = o.body.replace(/\r/g, "").trim();
  if (kind === "text" && !body) fail(400, "bad_request", "請輸入訊息");
  if (body.length > CHAT_TEXT_MAX) fail(400, "bad_request", `訊息太長了（最多 ${CHAT_TEXT_MAX} 字）`);
  if (o.replyTo) {
    const t = await roomOp<RoomMsgRow | null>(db, convId, "get", { sub: me.sub, seq: o.replyTo });
    if (t && !metaOf(t.meta).recalled) {
      const name = t.by_sub === me.sub ? me.name : ((await personFor(db, me, t.by_sub))?.name ?? "會員");
      o = { ...o, meta: JSON.stringify({ ...metaOf(o.meta), reply: { seq: t.seq, name, text: chatPreview(t.kind as ChatMsgKind, t.body) } }) };
    }
  }
  const at = iso();
  const { msg, peer } = await roomOp<{ msg: RoomMsgRow; peer: string }>(db, convId, "send", { sub: me.sub, kind, body, ref: o.ref ?? null, meta: o.meta ?? null, at });
  const preview = chatPreview(kind, body);
  try {
    await db.batch([
      // 同時有好幾則在送時，清單列只記「編號最大的那一則」（SET 裡的 last_seq 都是更新前的值）。
      db.prepare("UPDATE chat_members SET read_seq = MAX(read_seq, ?1), unread = 0, last_at = CASE WHEN last_seq < ?1 THEN ?2 ELSE last_at END, last_text = CASE WHEN last_seq < ?1 THEN ?3 ELSE last_text END, last_mine = CASE WHEN last_seq < ?1 THEN 1 ELSE last_mine END, last_seq = MAX(last_seq, ?1) WHERE sub = ?4 AND conv_id = ?5").bind(msg.seq, at, preview, me.sub, convId),
      db.prepare("UPDATE chat_members SET unread = unread + 1, last_at = CASE WHEN last_seq < ?1 THEN ?2 ELSE last_at END, last_text = CASE WHEN last_seq < ?1 THEN ?3 ELSE last_text END, last_mine = CASE WHEN last_seq < ?1 THEN 0 ELSE last_mine END, last_seq = MAX(last_seq, ?1) WHERE sub = ?4 AND conv_id = ?5").bind(msg.seq, at, preview, peer, convId),
    ]);
  } catch (e) {
    // 訊息已經存進房間（對方打開聊天室看得到）：清單這次沒更新成功就算了，不要讓畫面以為沒送出而重送一次。
    console.error("chat list update", e instanceof Error ? e.message : "error");
  }
  await bumpChat(db, [me.sub, peer]);
  return { msg: toMsg(msg as MsgRow, me.sub), to: peer };
}

/** 選的那幾則文字訊息的原文（分享時把裡面的網址存進自己的「聊天檔案」用）；收回的不算。 */
export async function chatTexts(db: D1Database, me: ChatMe, convId: number, seqs: number[]): Promise<string[]> {
  const rows = await roomOp<RoomMsgRow[]>(db, convId, "getMany", { sub: me.sub, seqs: seqs.slice(0, 50) }).catch(() => [] as RoomMsgRow[]);
  return rows.filter((r) => r.kind === "text").map((r) => r.body);
}

/** 分享（轉傳）訊息一次最多幾則、給幾位。 */
export const CHAT_FWD_MAX = { msgs: 20, people: 500 };
/**
 * 分享訊息給其他聊天好友（杜杜龍 2026-12-18，仿 LINE「選擇訊息 › 分享」）：把選的訊息用我的名義一則一則傳到每一位的對話。
 * 檔案訊息只轉傳檔案編號（檔案仍只在原傳送者的 Line雲端頻道，不存第二份）；收回的不轉。回傳實際送到的人（不能聊的人略過）。
 */
export async function forwardMsgs(db: D1Database, me: ChatMe, fromConv: number, seqs: number[], to: string[], live: ChatLive = NO_LIVE, /** 分享時另外打的一句話（接在分享的訊息後面送）。 */ note = ""): Promise<string[]> {
  const want = [...new Set(seqs.filter((n) => Number.isSafeInteger(n) && n > 0))].slice(0, CHAT_FWD_MAX.msgs);
  if (!want.length) fail(400, "bad_request", "請先選要分享的訊息");
  const results = (await roomOp<RoomMsgRow[]>(db, fromConv, "getMany", { sub: me.sub, seqs: want })) as MsgRow[];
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
  const r = await roomOp<{ done: boolean; last: boolean; peer: string }>(db, convId, "recall", { sub: me.sub, seq });
  if (!r.done) return;
  // 收回的是最後一則：清單上的預覽也改掉
  if (r.last) await db.prepare("UPDATE chat_members SET last_text = ? WHERE conv_id = ? AND last_seq = ? AND sub IN (?, ?)").bind(`${me.name}已收回訊息`, convId, seq, me.sub, r.peer).run();
  await bumpChat(db, [me.sub, r.peer]);
}

/**
 * 刪除訊息（杜杜龍 2026-12-22：秘書不小心重複送出，要能刪、不留痕跡，不是收回）。只能刪自己（或秘書角色）傳的。
 * 整筆從房間刪掉；清單預覽改成剩下的最後一則（一則都不剩＝這個對話不再列在清單），對方還沒讀的未讀數一起扣掉。回傳刪了幾則。
 */
export async function eraseMsgs(db: D1Database, me: ChatMe, convId: number, o: { seqs?: number[]; bc?: number }): Promise<number> {
  const r = await roomOp<{ erased: number[]; peer: string; last: RoomMsgRow | null; wasLast: boolean; peerRead?: number }>(db, convId, "erase", { sub: me.sub, seqs: o.seqs, bc: o.bc });
  if (!r.erased.length) return 0;
  const unseen = r.erased.filter((x) => x > (r.peerRead ?? 0)).length;
  const jobs: D1PreparedStatement[] = [];
  if (unseen) jobs.push(db.prepare("UPDATE chat_members SET unread = MAX(0, unread - ?) WHERE sub = ? AND conv_id = ?").bind(unseen, r.peer, convId));
  if (r.wasLast) {
    const t = r.last ? (metaOf(r.last.meta).recalled ? "已收回訊息" : chatPreview(r.last.kind as ChatMsgKind, r.last.body)) : "";
    for (const sub of [me.sub, r.peer]) jobs.push(db.prepare("UPDATE chat_members SET last_text = ?, last_at = ?, last_mine = ? WHERE sub = ? AND conv_id = ?").bind(t, r.last?.at ?? "", r.last ? Number(r.last.by_sub === sub) : 0, sub, convId));
  }
  // 訊息已經從房間刪掉了：清單一定要跟著改，資料庫剛好忙就再試一次（不然預覽會留著已刪的文字）。
  if (jobs.length) await db.batch(jobs).catch(() => db.batch(jobs));
  await bumpChat(db, [me.sub, r.peer]);
  return r.erased.length;
}

/** 兩個人的對話編號（沒有回 0）。 */
export async function convBetween(db: D1Database, x: string, y: string): Promise<number> {
  const [a, b] = x < y ? [x, y] : [y, x];
  return (await db.prepare("SELECT id FROM chat_convs WHERE a_sub = ? AND b_sub = ?").bind(a, b).first<{ id: number }>())?.id ?? 0;
}

/**
 * 把一次群發放進「送的人 ↔ 這位會員」的對話（杜杜龍 2026-12-22 新架構：會員打開 App 時才放）。同一次群發在同一個對話只會放一次（房間裡檢查）；
 * 已經放過、文字被修改過＝把那一則換成新文字。editOnly＝只修改不新增（舊做法已經複製過的群發）。回傳清單有沒有變化。
 * 會員這邊：未讀數加上去、清單預覽換成這次群發。送的人那邊（秘書信箱）：清單不動——不然全體群發會讓秘書信箱一次冒出所有會員的對話。
 */
export async function deliverBroadcast(db: D1Database, sender: ChatMe, peerSub: string, o: { bc: number; msgs: { kind: ChatMsgKind; body: string; ref?: string | null; p: number }[]; at: string; by: string; name: string; editOnly?: boolean }): Promise<boolean> {
  const conv = o.editOnly ? await convBetween(db, sender.sub, peerSub) : await openConv(db, sender, peerSub, NO_LIVE, true);
  if (!conv) return false;
  const r = await roomOp<{ added: RoomMsgRow[]; edited: RoomMsgRow | null; wasLast?: boolean }>(db, conv, "bcast", { sub: sender.sub, bc: o.bc, msgs: o.msgs, at: o.at, meta: { by: o.by, name: o.name }, only: !!o.editOnly });
  if (r.added.length) {
    const last = r.added[r.added.length - 1]!;
    const preview = chatPreview(last.kind as ChatMsgKind, last.body);
    await db.batch([
      db.prepare("UPDATE chat_members SET unread = unread + ?1, last_at = CASE WHEN last_seq < ?2 THEN ?3 ELSE last_at END, last_text = CASE WHEN last_seq < ?2 THEN ?4 ELSE last_text END, last_mine = CASE WHEN last_seq < ?2 THEN 0 ELSE last_mine END, last_seq = MAX(last_seq, ?2) WHERE sub = ?5 AND conv_id = ?6").bind(r.added.length, last.seq, o.at, preview, peerSub, conv),
      // 送的人那一列：已經有往來的對話才更新預覽（沒聊過的不讓它出現在秘書信箱）。
      db.prepare("UPDATE chat_members SET last_text = CASE WHEN last_at <> '' AND last_seq < ?1 THEN ?2 ELSE last_text END, last_mine = CASE WHEN last_at <> '' AND last_seq < ?1 THEN 1 ELSE last_mine END, last_seq = MAX(last_seq, ?1) WHERE sub = ?3 AND conv_id = ?4").bind(last.seq, preview, sender.sub, conv),
    ]);
    return true;
  }
  if (r.edited) {
    await db.prepare("UPDATE chat_members SET last_text = ? WHERE conv_id = ? AND last_seq = ?").bind(chatPreview(r.edited.kind as ChatMsgKind, r.edited.body), conv, r.edited.seq).run();
    return true;
  }
  return false;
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
  await bumpChat(db, [sub]);
}
