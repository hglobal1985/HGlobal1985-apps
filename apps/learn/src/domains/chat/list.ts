/**
 * 聊天首頁的清單。未讀數、最後一則都記在 chat_members 那一列，列清單時不用去數訊息，也不用打開任何一間聊天室。
 * 前台帶著上次的版本（?v=）來問：信箱的旗子沒動過，就只回「沒變」，完全不讀清單——很多人同時開著也不會卡。
 */
import type { Base } from "../../kernel/base.ts";
import type { Ctx } from "../../kernel/ctx.ts";
import { type Stmt, rows, run, st } from "../../kernel/db.ts";
import { fail } from "../../kernel/http.ts";
import { CHAT_PAGE, CHAT_PIN_MAX, CHAT_TABS, type Card, type ChatHome, type ChatHomeAnswer, type ChatRow, type ChatSort, type ChatDesk, type ChatTab, HQ_ID, centerRole, chatPreview, isChatRole, isSuper, unitOfRole } from "../../shared.ts";
import { askTalks } from "../ask/mine.ts";
import { pinned, pinsOf } from "../ask/pins.ts";
import { askAll } from "../find/people.ts";
import { pushOn } from "../notices/devices.ts";
import { catchUp, msgsOf } from "./broadcast-in.ts";
import { type Cast, type Line, LINE, SHOWN, boxRead, casts, dressBox } from "./hq-box.ts";
import { dropLost } from "./hide.ts";
import { helpers } from "./helpers.ts";
import { desksOf } from "./center.ts";
import { secretaries } from "./hq.ts";
import { LIST, type Relations, autoTabs, idsIn, ownTabs, peer1, peersOf, relationsOf, tabNow } from "./people.ts";
import { flag, tell } from "./reach.ts";
import { speaker } from "./roles.ts";

/** 還沒聊過的人。 */
const blank = (id: string, at = ""): Line => ({ conv_id: null, peer_sub: id, unread: 0, last_at: at, last_text: "", last_mine: 0, pinned_at: null });

/**
 * who 的幾列一起補上對方的名片、鈴鐺、分類。
 * 對方刪除帳號的：說過話的照樣列（只能看）；只是好友、釘選的不列；名字找不回來的不列，以後也不再算（all＝搜尋、已隱藏那一頁，其他照列）。
 */
export async function rowsOf(b: Base, who: string, lines: Line[], rel: Relations | null, all = false): Promise<ChatRow[]> {
  const ids = [...new Set(lines.map((r) => r.peer_sub))];
  const [peers, bells] = await Promise.all([peersOf(b, ids), pushOn(b, ids.filter((x) => !isChatRole(x)))]);
  const lost = lines.filter((r) => r.conv_id && r.hidden_at !== "lost" && peers.get(r.peer_sub)!.lost);
  if (lost.length) b.after(dropLost(b, who, lost.map((r) => r.conv_id!)).then(() => tell(b, who)), "找不回來的對話");
  const list = lines.filter((r) => {
    const p = peers.get(r.peer_sub)!;
    return !p.gone || (!p.lost && !!r.conv_id && (all || !!r.last_text));
  });
  return list.map((r) => ({
    id: r.conv_id, peer: peers.get(r.peer_sub)!, text: r.last_text, mine: !!r.last_mine, at: r.last_at, unread: r.unread, pinned: !!r.pinned_at, bell: bells.has(r.peer_sub) && !peers.get(r.peer_sub)!.gone,
    ...(r.hidden_at ? { hidden: true as const } : {}),
    ...(r.seen === undefined ? {} : { seen: r.seen }),
    auto: rel ? autoTabs(rel, r.peer_sub) : [], own: rel ? ownTabs(rel, r.peer_sub) : [],
  }));
}

type Page = { list: Line[]; next: string | null };
/** 照時間排的游標＝那一列的「時間|對象」。 */
const cursor = (r: Line): string => `${r.last_at}|${r.peer_sub}`;
const cut = (list: Line[], size = CHAT_PAGE): Page => ({ list: list.slice(0, size), next: list.length > size ? cursor(list[size - 1]!) : null });
const byTime = (up: boolean) => (a: Line, b: Line): number => (cursor(a) < cursor(b) ? -1 : 1) * (up ? 1 : -1);
const from = (after: string | null, up: boolean): [at: string, id: string] => {
  const i = after?.lastIndexOf("|") ?? -1;
  return i < 0 ? [up ? "" : "9", ""] : [after!.slice(0, i), after!.slice(i + 1)];
};

/** 聊過的，照時間一頁。寰宇總部固定在最上面，不列在這裡。 */
function talked(b: Base, who: string, sort: ChatSort, after: string | null): Stmt {
  const up = sort === "old";
  const only = sort === "unread" ? "AND unread > 0" : sort === "read" ? "AND unread = 0" : "";
  const [op, dir] = up ? [">", ""] : ["<", "DESC"];
  return st(b.chat, `SELECT ${LINE} FROM chat_members WHERE sub = ?1 AND last_at <> '' AND ${SHOWN} ${only} AND peer_sub <> '${HQ_ID}' AND (last_at, peer_sub) ${op} (?2, ?3) ORDER BY last_at ${dir}, peer_sub ${dir} LIMIT ${CHAT_PAGE + 1}`, who, ...from(after, up));
}
/** 還沒聊過的好友，照加好友的時間一頁（和聊過的排在一起）。 */
function newFriends(b: Base, me: string, sort: ChatSort, after: string | null): Stmt {
  const up = sort === "old";
  const [op, dir] = up ? [">", ""] : ["<", "DESC"];
  return st(
    b.chat, `SELECT NULL AS conv_id, f.friend_sub AS peer_sub, 0 AS unread, f.at AS last_at, '' AS last_text, 0 AS last_mine, NULL AS pinned_at FROM chat_friends f WHERE f.sub = ?1 AND (f.at, f.friend_sub) ${op} (?2, ?3)
     AND NOT EXISTS (SELECT 1 FROM chat_members m WHERE m.sub = ?1 AND m.peer_sub = f.friend_sub AND (m.last_at <> '' OR m.hidden_at IS NOT NULL)) ORDER BY f.at ${dir}, f.friend_sub ${dir} LIMIT ${CHAT_PAGE + 1}`,
    me, ...from(after, up),
  );
}
/** 我和中心的對話（收過中心廣播才會有；換了中心，以前的也還在）：列在「中心」那一類。 */
const centerTalks = async (b: Base, me: string): Promise<string[]> =>
  (await rows<{ id: string }>(b.chat, "SELECT peer_sub AS id FROM chat_members WHERE sub = ?1 AND peer_sub >= ?2 AND peer_sub < ?3 AND last_at <> '' AND hidden_at IS NULL", me, centerRole(""), "@center;")).map((r) => r.id);
/** 其他分類：這一類所有人，有時間的（聊過的、好友）在前面，其他的照名字在後面。游標＝第幾位。 */
async function tabPage(b: Base, me: string, rel: Relations, tab: Exclude<ChatTab, "all" | "ai">, sort: ChatSort, after: string | null): Promise<Page> {
  const ids = idsIn(rel, tab);
  ids.delete(me);
  if (tab === "center") for (const x of await centerTalks(b, me)) ids.add(x);
  const talks = await rows<Line>(b.chat, `SELECT ${LINE} FROM chat_members WHERE sub = ? AND peer_sub IN ${LIST} AND (last_at <> '' OR hidden_at IS NOT NULL)`, me, JSON.stringify([...ids]));
  for (const r of talks) ids.delete(r.peer_sub);
  const had = talks.filter((r) => !r.hidden_at);
  const filtered = sort === "unread" || sort === "read";
  const timed = filtered ? had.filter((r) => r.unread > 0 === (sort === "unread")) : [...had, ...[...ids].filter((x) => rel.friend.has(x)).map((x) => blank(x, rel.friend.get(x)))];
  timed.sort(byTime(sort === "old"));
  const rest = filtered ? [] : [...ids].filter((x) => !rel.friend.has(x));
  const start = Math.max(0, Number(after) || 0);
  const list = timed.slice(start, start + CHAT_PAGE);
  if (list.length < CHAT_PAGE && rest.length) {
    const names = await peersOf(b, rest);
    rest.sort((x, y) => names.get(x)!.name.localeCompare(names.get(y)!.name, "zh-Hant"));
    const skip = Math.max(0, start - timed.length);
    list.push(...rest.slice(skip, skip + CHAT_PAGE - list.length).map((x) => blank(x)));
  }
  const end = start + list.length;
  return { list, next: end < timed.length + rest.length ? String(end) : null };
}
/** 角色的信箱（總部、中心）：寫來還沒看的在最上面，再來是每一位會員最新的那一則（hq-box.ts）；「r!」開頭的游標＝已經排到下面那一段。 */
async function boxPage(b: Base, who: string, all: Cast[], sort: ChatSort, after: string | null): Promise<Page> {
  const one = async (s: ChatSort, at: string | null) => cut((await talked(b, who, s, at || null).all<Line>()).results);
  if (sort === "unread" || sort === "old") return one(sort, after);
  const seen = after?.startsWith("r!") ? after.slice(2) : null;
  const fresh: Page = seen === null && sort === "new" ? await one("unread", after) : { list: [], next: null };
  const room = CHAT_PAGE - fresh.list.length;
  if (fresh.next || !room) return { list: fresh.list, next: fresh.next ?? "r!" };
  const rest = await boxRead(b, who, all, seen, room);
  return { list: [...fresh.list, ...rest.list], next: rest.next && `r!${rest.next}` };
}

type Count = { id: string; n: number };
/** 只看「還有未讀」的那幾列，不管一共聊過幾個人。 */
const UNREAD = `SELECT peer_sub AS id, unread AS n FROM chat_members WHERE sub = ? AND unread > 0 AND ${SHOWN} LIMIT 3000`;
const PINS = `SELECT ${LINE} FROM chat_members WHERE sub = ? AND pinned_at IS NOT NULL AND ${SHOWN} ORDER BY pinned_at DESC LIMIT ${CHAT_PIN_MAX}`;
const HIDDEN = "SELECT COUNT(*) AS n FROM chat_members WHERE sub = ? AND hidden_at IS NOT NULL AND hidden_at <> 'lost'";
/** 每一類各有幾則還沒讀。 */
function unreadBy(list: Count[], rel: Relations | null): Record<ChatTab, number> {
  const out: Record<ChatTab, number> = { all: 0, friend: 0, center: 0, amg: 0, team: 0, ai: 0 };
  const sets = rel ? CHAT_TABS.flatMap((t) => (t === "all" || t === "ai" ? [] : [[t, idsIn(rel, t)] as const])) : [];
  for (const r of list) {
    out.all += r.n;
    for (const [t, ids] of sets) if (ids.has(r.id) || (t === "center" && unitOfRole(r.id))) out[t] += r.n;
  }
  return out;
}

const SORTS: readonly string[] = ["new", "old", "unread", "read"] satisfies ChatSort[];
/** 聊天首頁（自己的，或 ?as= 總部、中心的）。 */
export async function home(c: Ctx): Promise<ChatHomeAnswer> {
  const who = await speaker(c);
  const tab = tabNow((c.q("tab") ?? "all") as ChatTab);
  const sort = (c.q("sort") ?? "new") as ChatSort;
  if (!CHAT_TABS.includes(tab) || !SORTS.includes(sort)) return fail(400, "bad_tab", "沒有這個分類");
  const after = c.q("after");
  const [now, added] = await Promise.all([flag(c, who.id), who.role ? false : catchUp(c, who.id)]);
  // 剛把還沒收到的群發放進來：旗子再看一次，不然會以為沒有新的。
  const v = added ? await flag(c, who.id) : now;
  if (v && !after && v === c.q("v")) return { same: true, v };
  if (who.role) return box(c, who.id, v, sort, after);
  return tab === "ai" ? bots(c, c.self, v) : mine(c, c.self, v, tab, sort, after);
}

/** 釘選的固定在最上面，下面的清單就不再出現一次。 */
const unpinned = (list: Line[]): Line[] => list.filter((r) => !r.pinned_at);
const pinsFor = (list: Line[], sort: ChatSort, ids: Set<string> | null): Line[] => list.filter((r) => (!ids || ids.has(r.peer_sub)) && (sort === "unread" ? r.unread > 0 : sort === "read" ? !r.unread : true));

/** 前面是釘選的、後面是清單；中間可能有幾列（刪除帳號的人）沒有列出來。 */
function split(all: ChatRow[], pins: Line[]): [ChatRow[], ChatRow[]] {
  const ids = new Set(pins.map((r) => r.conv_id));
  return [all.filter((r) => ids.has(r.id)), all.filter((r) => !ids.has(r.id))];
}

async function box(c: Ctx, who: string, v: string, sort: ChatSort, after: string | null): Promise<ChatHome> {
  const all = await casts(c, who);
  const [page, more] = await Promise.all([boxPage(c, who, all, sort, after), after === null ? c.chat.batch([st(c.chat, PINS, who), st(c.chat, UNREAD, who)]) : null]);
  const pins = more ? pinsFor(more[0]!.results as Line[], sort, null) : [];
  const items = await rowsOf(c, who, await dressBox(c, who, [...pins, ...unpinned(page.list)], sort === "old" ? [] : all), null);
  const [top, rest] = split(items, pins);
  return { v, self: (await peer1(c, who)).name, items: rest, next: page.next, ...(more ? { pins: top, unread: unreadBy(more[1]!.results as Count[], null) } : {}) };
}

/** 「AI」那一類：每一位可以問的人。人不多，一次給完。三位 AI助理只在「全部」（杜杜龍 2026-12-28）；helpers 留空的給還沒更新的舊畫面讀。 */
async function bots(c: Ctx, me: Card, v: string): Promise<ChatHome> {
  const [rel, [unread, hidden], all, desk] = await Promise.all([
    relationsOf(c, me),
    c.chat.batch([st(c.chat, UNREAD, me.id), st(c.chat, HIDDEN, me.id)]),
    askTalks(c, me.id).then((mine) => askAll(c, mine)),
    deskLine(c, me),
  ]);
  const [cat, pins] = await Promise.all([c.catalog(), pinsOf(c, me.id)]);
  const people = pinned(cat, all, pins);
  return { v, items: [], next: null, pins: [], hidden: (hidden!.results[0] as { n: number } | undefined)?.n ?? 0, unread: withMore(unreadBy(unread!.results as Count[], rel), desk), bots: { helpers: [], people } };
}

async function mine(c: Ctx, me: Card, v: string, tab: Exclude<ChatTab, "ai">, sort: ChatSort, after: string | null): Promise<ChatHome> {
  const first = after === null;
  const top = first && tab === "all";
  const lists = tab !== "all" ? [] : sort === "unread" || sort === "read" ? [talked(c, me.id, sort, after)] : [talked(c, me.id, sort, after), newFriends(c, me.id, sort, after)];
  const heads = first ? [st(c.chat, PINS, me.id), st(c.chat, UNREAD, me.id), st(c.chat, `SELECT ${LINE} FROM chat_members WHERE sub = ? AND peer_sub = '${HQ_ID}'`, me.id), st(c.chat, HIDDEN, me.id)] : [];
  const [rel, got, help, ai, hqBox, amg, desk] = await Promise.all([
    relationsOf(c, me),
    lists.length + heads.length ? c.chat.batch([...lists, ...heads]) : [],
    top ? helpers(c, me) : [],
    top ? askTalks(c, me.id) : [],
    top ? boxLine(c, me) : null,
    top ? amgFirst(c, me) : false,
    first ? deskLine(c, me) : null,
  ]);
  const page = tab === "all" ? cut(got.slice(0, lists.length).flatMap((r) => r.results as Line[]).sort(byTime(sort === "old"))) : await tabPage(c, me.id, rel, tab, sort, after);
  const [pinned, unread, hq, hidden] = got.slice(lists.length).map((r) => r.results) as [Line[]?, Count[]?, Line[]?, { n: number }[]?];
  const pins = pinsFor(pinned ?? [], sort, tab === "all" ? null : idsIn(rel, tab));
  const all = await rowsOf(c, me.id, [...(top ? [hq![0] ?? blank(HQ_ID)] : []), ...pins, ...unpinned(page.list)], rel);
  const total = top ? all.shift()! : null;
  const [head, items] = split(all, pins);
  return {
    v, items, next: page.next,
    ...(first ? { pins: head, hidden: hidden![0]?.n ?? 0, unread: withMore(unreadBy(unread!, rel), desk) } : {}),
    ...(total ? { top: { hq: total, box: hqBox, helpers: help, ai, amgFirst: amg } } : {}),
    ...(first && (tab === "center" || tab === "amg") ? { desk } : {}),
  };
}

/** 可以看總部信箱的人：那一列（沒有未讀也照樣顯示）。 */
async function boxLine(b: Base, me: Card): Promise<{ text: string; at: string; unread: number } | null> {
  if (!isSuper(me) && !(await secretaries(b)).some((x) => x.read && x.id === me.id)) return null;
  const [n, last] = await Promise.all([rows<{ n: number }>(b.chat, "SELECT COALESCE(SUM(unread), 0) AS n FROM chat_members WHERE sub = ? AND unread > 0 AND hidden_at IS NULL", HQ_ID), latestIn(b, [HQ_ID])]);
  return { ...last, unread: n[0]?.n ?? 0 };
}
/** 這幾個信箱裡最新的一則。群發只存一份，不會動到每一列的時間，所以對話和群發各找最新的一則再比。 */
async function latestIn(b: Base, roles: string[]): Promise<{ text: string; at: string }> {
  const who = JSON.stringify(roles);
  const [said, sent] = await b.chat.batch<{ text?: string; parts_json?: string; at: string }>([
    st(b.chat, "SELECT m.last_text AS text, m.last_at AS at FROM json_each(?) JOIN chat_members m ON m.sub = json_each.value AND m.conv_id = (SELECT x.conv_id FROM chat_members x WHERE x.sub = json_each.value AND x.last_at <> '' ORDER BY x.last_at DESC LIMIT 1) ORDER BY m.last_at DESC LIMIT 1", who),
    st(b.chat, "SELECT parts_json, live_at AS at FROM chat_broadcasts WHERE id IN (SELECT (SELECT x.id FROM chat_broadcasts x WHERE x.sender = json_each.value AND x.state = 'live' ORDER BY x.id DESC LIMIT 1) FROM json_each(?)) ORDER BY live_at DESC LIMIT 1", who),
  ]);
  const [chat, bc] = [said!.results[0], sent!.results[0]];
  if (bc && bc.at > (chat?.at ?? "")) return { text: chatPreview(msgsOf({ parts_json: bc.parts_json! }).at(-1)!), at: bc.at };
  return { text: chat?.text ?? "", at: chat?.at ?? "" };
}
/** 自己負責的中心有人寫來、AI助理有新的事：那一顆膠囊也要有數字，不然在別的分類看不到。 */
const withMore = (n: Record<ChatTab, number>, desk: ChatDesk | null): Record<ChatTab, number> => ({ ...n, center: n.center + (desk?.units ?? []).reduce((a, u) => a + (u.mine ? u.unread : 0), 0) });
/** 「中心廣播系統」那一列：看得到的幾個中心，各有幾則還沒讀；沒有就是 null。 */
async function deskLine(b: Base, me: Card): Promise<ChatDesk | null> {
  const units = await desksOf(b, me);
  if (!units.length) return null;
  const roles = units.map((u) => centerRole(u.id));
  const [got, last] = await Promise.all([rows<{ sub: string; n: number }>(b.chat, "SELECT value AS sub, COALESCE((SELECT SUM(m.unread) FROM chat_members m INDEXED BY chat_members_unread WHERE m.sub = json_each.value AND m.unread > 0 AND m.hidden_at IS NULL), 0) AS n FROM json_each(?)", JSON.stringify(roles)), latestIn(b, roles)]);
  const n = new Map(got.map((r) => [r.sub, r.n]));
  const list = units.map((u) => ({ ...u, unread: n.get(centerRole(u.id)) ?? 0 }));
  return { ...last, unread: list.reduce((a, x) => a + x.unread, 0), units: list };
}
/** 這位的中心是不是設定成一開始就顯示「會後會」（後台「溝通 › 聊天」）。 */
const amgFirst = async (b: Base, me: Card): Promise<boolean> => !!me.center && (await b.settings("chat")).amgUnits.includes(me.center.id);

/** 釘選、取消釘選。 */
export async function setPin(c: Ctx): Promise<{ pinned: boolean }> {
  const who = await speaker(c);
  const id = Number(c.params.id);
  const { on } = await c.body<{ on?: boolean }>();
  const had = await rows<{ peer_sub: string; conv_id: number }>(c.chat, "SELECT peer_sub, conv_id FROM chat_members WHERE sub = ?1 AND conv_id = ?2 UNION ALL SELECT peer_sub, conv_id FROM chat_members WHERE sub = ?1 AND pinned_at IS NOT NULL AND conv_id <> ?2", who.id, id);
  const it = had.find((r) => r.conv_id === id) ?? fail(404, "not_found", "找不到這個對話");
  if (it.peer_sub === HQ_ID) return fail(400, "pin_fixed", "寰宇總部固定在最上面，不用釘選");
  if (on && had.length > CHAT_PIN_MAX) return fail(400, "pin_full", `最多釘選 ${CHAT_PIN_MAX} 個，請先取消一個`);
  await run(c.chat, `UPDATE chat_members SET pinned_at = ?${on ? ", hidden_at = NULL" : ""} WHERE sub = ? AND conv_id = ?`, on ? c.now : null, who.id, id);
  c.after(tell(c, who.id), "聊天清單");
  return { pinned: !!on };
}
