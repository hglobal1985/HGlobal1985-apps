/**
 * 聊天裡的人：名片、誰和我有關係（好友、同中心、上線、下線、會後會）、加好友。
 * 關係只有「好友」和「自己加的分類」存在聊天資料庫；中心、上下線一律問名冊，不另存一份。
 */
import type { Card } from "../../shared.ts";
import type { Base } from "../../kernel/base.ts";
import type { Ctx } from "../../kernel/ctx.ts";
import { row, rows, run, st, write } from "../../kernel/db.ts";
import { fail } from "../../kernel/http.ts";
import { ranksOf, teamOf } from "../../kernel/org.ts";
import { CHAT_OWN_TABS, type ChatOwnTab, type ChatPeer, type ChatTab, DEPOT, DEPOT_NAME, GONE_NAME, HQ_ID, HQ_PEER, KEEP_GONE_NAME, friendCodeOf, isChatRole, isSuper, unitOfRole } from "../../shared.ts";
import { cardOwners } from "../members/am-card.ts";
import { tell } from "./reach.ts";
import { rolePeer } from "./roles.ts";

export const LIST = "(SELECT value FROM json_each(?))";
export const peerOf = (c: Card): ChatPeer =>
  c.state === "gone"
    ? { id: c.id, name: KEEP_GONE_NAME ? c.name : GONE_NAME, avatar: null, code: null, rankName: null, badge: null, center: null, registered: false, gone: true }
    : { id: c.id, name: c.name, avatar: c.avatar, code: c.code, rankName: c.rankName, badge: c.badge, center: c.center, registered: c.registered };
const unknown = (id: string): ChatPeer => ({ ...HQ_PEER, id, name: "（暫時看不到名字）" });

export const GONE_SAYS = "他已經刪除帳號，這份對話封存起來了，只能看";
/** 他刪除帳號了：不可以再傳給他。名冊記的可能是一分鐘前的，所以也看聊天名錄記的。 */
export async function mustStay(b: Base, id: string): Promise<void> {
  if (!id || isChatRole(id)) return;
  const [p, had] = await Promise.all([peer1(b, id), row<{ gone_at: string | null }>(b.chat, "SELECT gone_at FROM chat_people WHERE sub = ?", id)]);
  if (p.gone || had?.gone_at) fail(409, "gone", GONE_SAYS);
}

/** 這些人的名片。名冊問不到，就用聊天名錄裡上次的名字和頭像；不可以因此說「沒有這個人」。 */
export async function peersOf(b: Base, ids: Iterable<string>): Promise<Map<string, ChatPeer>> {
  const all = new Set(ids);
  const out = new Map<string, ChatPeer>([[HQ_ID, HQ_PEER]]);
  // 直接放進課程檔案下載的檔案沒有主人，寫「課程檔案下載」。
  if (all.has(DEPOT)) out.set(DEPOT, { ...HQ_PEER, id: DEPOT, name: DEPOT_NAME });
  for (const id of all) if (unitOfRole(id)) out.set(id, (await rolePeer(b, id))!);
  const want = [...all].filter((x) => x && !out.has(x) && !isChatRole(x));
  if (!want.length) return out;
  const cards = await b.roster.cards(want).catch(() => null);
  for (const [id, c] of cards ?? []) out.set(id, peerOf(c));
  const left = want.filter((x) => !out.has(x));
  // 以前刪除的人，名冊沒有留名字：用聊天名錄裡記著的；清單不再列他，只有打開舊的網址、群發紀錄才看得到。
  const nameless = KEEP_GONE_NAME ? want.filter((x) => out.get(x)?.gone && out.get(x)!.name === GONE_NAME) : [];
  if (left.length + nameless.length)
    for (const r of await rows<{ sub: string; name: string; avatar: string; gone_at: string | null }>(b.chat, `SELECT sub, CASE name WHEN '（未填本名）' THEN '' ELSE name END AS name, avatar, gone_at FROM chat_people WHERE sub IN ${LIST}`, JSON.stringify([...left, ...nameless]))) {
      const was = out.get(r.sub) ?? { ...unknown(r.sub), ...(r.gone_at ? { gone: true as const } : { avatar: r.avatar || null }) };
      const name = was.gone && !KEEP_GONE_NAME ? GONE_NAME : r.name;
      out.set(r.sub, { ...was, ...(name ? { name } : {}) });
    }
  for (const x of nameless) out.set(x, { ...out.get(x)!, lost: true });
  for (const x of left) if (!out.has(x)) out.set(x, unknown(x));
  return out;
}
export const peer1 = async (b: Base, id: string): Promise<ChatPeer> => (await peersOf(b, [id])).get(id)!;

/** 自己加的分類，在 chat_tags 裡各佔一個位元（舊網站就是這幾個數字，不可以改）。團隊＝以前的上線 4 和下線 8，有一個就算。 */
const BIT: Record<ChatOwnTab, number> = { friend: 1, center: 2, team: 12 };
/** 還沒更新的畫面會送以前的「上線」「下線」。 */
export const tabNow = <T>(t: T): T | "team" => ((t as unknown) === "up" || (t as unknown) === "down" ? "team" : t);
export type Relations = { /** 好友 → 加好友的時間。 */ friend: Map<string, string>; center: Set<string>; amg: Set<string>; up: Set<string>; down: Set<string>; tags: Map<string, number> };

const KEEP = 5 * 60_000;
/** 名冊給的關係留五分鐘；問不到就用上一次的（再不行就先當作沒有，不記起來，下次再問）。 */
async function kept<T>(b: Base, key: string, none: T, ask: () => Promise<T>): Promise<T> {
  const had = b.mem.note<{ v: T; at: number }>(key);
  if (had && Date.now() - had.at < KEEP) return had.v;
  try {
    const v = await ask();
    b.mem.keep(key, { v, at: Date.now() }, 3600_000);
    return v;
  } catch {
    return had?.v ?? none;
  }
}
/** 一個中心最多列幾位；團隊最多幾位。 */
const MANY = 2000;
export const centerMembers = (b: Base, unit: string): Promise<string[]> =>
  kept(b, `chat:unit:${unit}`, [], async () => {
    const out: string[] = [];
    for (let after: string | undefined; out.length < MANY; ) {
      const p = await b.roster.filter({ units: [unit], limit: 500, ...(after ? { after } : {}) });
      out.push(...p.cards.map((x) => x.id));
      if (!p.next) break;
      after = p.next;
    }
    return out;
  });
type TeamIds = { up: string[]; down: string[]; amg: string[] };
const teamIds = async (b: Base, me: string): Promise<TeamIds> => {
  const t = await teamOf(b, me).catch(() => null);
  return t ? { up: t.up, down: [...new Set([...t.down, ...t.all])].slice(0, MANY), amg: t.group } : { up: [], down: [], amg: [] };
};

/** 我和誰有關係。清單分類、能不能直接聊天、搜尋都用這一份。 */
export async function relationsOf(b: Base, me: Pick<Card, "id" | "center">): Promise<Relations> {
  const [own, center, team] = await Promise.all([
    b.chat.batch<{ id: string; at: string; tags: number }>([
      st(b.chat, "SELECT friend_sub AS id, at, 0 AS tags FROM chat_friends WHERE sub = ?", me.id),
      st(b.chat, "SELECT other_sub AS id, at, tags FROM chat_tags WHERE sub = ?", me.id),
    ]),
    me.center ? centerMembers(b, me.center.id) : [],
    teamIds(b, me.id),
  ]);
  const others = (list: string[]) => new Set(list.filter((x) => x !== me.id));
  return { friend: new Map(own[0]!.results.map((r) => [r.id, r.at])), tags: new Map(own[1]!.results.map((r) => [r.id, r.tags])), center: others(center), amg: others(team.amg), up: others(team.up), down: others(team.down) };
}
/** 系統自動分的分類：這些不能自己移出。「好友」＝所有有關係的人。 */
export function autoTabs(r: Relations, id: string): ChatOwnTab[] {
  if (unitOfRole(id)) return ["center"];
  const out: ChatOwnTab[] = [];
  if (r.center.has(id)) out.push("center");
  if (r.up.has(id) || r.down.has(id)) out.push("team");
  if (out.length || r.friend.has(id) || r.amg.has(id)) out.unshift("friend");
  return out;
}
export const ownTabs = (r: Relations, id: string): ChatOwnTab[] => CHAT_OWN_TABS.filter((t) => (r.tags.get(id) ?? 0) & BIT[t]);
/** 可以直接聊天的關係：自己加的分類不算（那只影響自己看到的清單）。 */
export const related = (r: Relations, id: string): boolean => r.friend.has(id) || r.center.has(id) || r.up.has(id) || r.down.has(id) || r.amg.has(id);
/** 這一類有哪些人。 */
export function idsIn(r: Relations, tab: Exclude<ChatTab, "all" | "ai">): Set<string> {
  const mine = (t: ChatOwnTab) => [...r.tags].filter(([, bits]) => bits & BIT[t]).map(([id]) => id);
  if (tab === "amg") return new Set(r.amg);
  if (tab === "team") return new Set([...r.up, ...r.down, ...mine(tab)]);
  if (tab === "center") return new Set([...r.center, ...mine(tab)]);
  return new Set([...r.friend.keys(), ...r.center, ...r.up, ...r.down, ...r.amg, ...r.tags.keys()]);
}

/** 長按名單：把一個人加進（或移出）自己的分類。 */
export async function setTag(c: Ctx): Promise<{ own: ChatOwnTab[] }> {
  const me = c.self;
  const b = await c.body<{ id?: string; tab?: ChatOwnTab; on?: boolean }>();
  b.tab = tabNow(b.tab);
  const id = String(b.id ?? "");
  if (!id || isChatRole(id) || id === me.id || !b.tab || !CHAT_OWN_TABS.includes(b.tab)) return fail(400, "bad_tag", "這一位不能分類");
  if (b.on) await mustStay(c, id);
  const rel = await relationsOf(c, me);
  if (!b.on && autoTabs(rel, id).includes(b.tab)) return fail(400, "auto_tab", "系統自動分類的，不能移出");
  if (b.on && !related(rel, id) && !(await row(c.chat, "SELECT 1 FROM chat_members WHERE sub = ? AND peer_sub = ?", me.id, id))) await mustMember(c, id);
  const bit = BIT[b.tab];
  await write(c.chat, b.on
    ? [st(c.chat, "INSERT INTO chat_tags (sub, other_sub, tags, at) VALUES (?1, ?2, ?3, ?4) ON CONFLICT(sub, other_sub) DO UPDATE SET tags = tags | ?3, at = ?4", me.id, id, bit, c.now)]
    : [st(c.chat, "UPDATE chat_tags SET tags = tags & ~?3, at = ?4 WHERE sub = ?1 AND other_sub = ?2", me.id, id, bit, c.now), st(c.chat, "DELETE FROM chat_tags WHERE sub = ? AND other_sub = ? AND tags = 0", me.id, id)]);
  c.after(tell(c, me.id), "聊天清單");
  const tags = b.on ? (rel.tags.get(id) ?? 0) | bit : (rel.tags.get(id) ?? 0) & ~bit;
  return { own: CHAT_OWN_TABS.filter((t) => tags & BIT[t]) };
}

/** 這個編號真的是會員：名冊問不到＝暫時不知道（請稍後再試），不可以說沒有這個人。 */
export async function mustMember(b: Base, id: string): Promise<Card> {
  const card = await b.roster.card(id);
  if (card?.state === "gone") return fail(409, "gone", "這位會員已經刪除帳號");
  return card?.registered && card.state === "ok" ? card : fail(404, "no_member", "找不到這位會員，請確認編號有沒有打錯");
}

// ── 加好友 ─────────────────────────────────────────────────────────

/** 加好友用的短碼：沒有會員編號的人，條碼裡放的是它。避開容易看錯的字。 */
const LETTERS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
export const shortCode = (): string => [...crypto.getRandomValues(new Uint8Array(10))].map((n) => LETTERS[n % 32]).join("");

/** 我自己的條碼要放什麼：有會員編號就用編號，沒有才用短碼。 */
export async function myCode(c: Ctx): Promise<{ code: string | null; short: string; name: string }> {
  const me = c.self;
  const had = await row<{ code: string }>(c.chat, "SELECT code FROM chat_people WHERE sub = ?", me.id);
  return { code: me.code, short: had?.code ?? (await signIn(c)), name: me.name };
}
/** 把自己登記進聊天名錄（名字、頭像的抄本＋短碼）；回自己的短碼。 */
export async function signIn(c: Ctx): Promise<string> {
  const me = c.self;
  await run(c.chat, "INSERT INTO chat_people (sub, name, avatar, code, seen_at) VALUES (?1, ?2, ?3, ?4, ?5) ON CONFLICT(sub) DO UPDATE SET gone_at = NULL, name = CASE WHEN ?2 <> '' THEN ?2 ELSE name END, avatar = CASE WHEN ?3 <> '' THEN ?3 ELSE avatar END, seen_at = ?5", me.id, me.name, me.avatar ?? "", shortCode(), c.now);
  return (await row<{ code: string }>(c.chat, "SELECT code FROM chat_people WHERE sub = ?", me.id))?.code ?? "";
}

/** 還沒打開過聊天的會員也先登記（總部打開他的對話時）；他自己來的時候名字、頭像會再更新。 */
export async function enlist(b: Base, id: string): Promise<void> {
  const him = isChatRole(id) || (await row(b.chat, "SELECT 1 FROM chat_people WHERE sub = ?", id)) ? null : await b.roster.card(id);
  if (him && him.state !== "gone") await run(b.chat, "INSERT OR IGNORE INTO chat_people (sub, name, avatar, code, seen_at) VALUES (?, ?, ?, ?, '2000-01-01T00:00:00.000Z')", id, him.name, him.avatar ?? "", shortCode());
}

/** 掃到的條碼、貼上的網址、打的編號是誰。 */
export async function whoIs(c: Ctx, text: string, pick = ""): Promise<string> {
  const x = friendCodeOf(text);
  // 我們自己的條碼、編號先認；認不出來，才看是不是哪一位上傳的 Am-Card。
  const short = x && "short" in x ? await row<{ sub: string }>(c.chat, "SELECT sub FROM chat_people WHERE code = ?", x.short) : null;
  const own = short ? [short.sub] : x && "code" in x ? (await c.roster.byCode(x.code)).members : [];
  const ids = own.length ? own : await cardOwners(c, text);
  if (ids.includes(pick)) return pick;
  if (ids.length > 1) {
    const cards = await c.roster.cards(ids);
    return fail(409, "couple", "這是夫妻共用的會員編號，請對方給你他自己的加好友網址（編號後面有 -1 或 -2）", { list: ids.flatMap((id) => cards.get(id) ?? []) });
  }
  if (ids[0]) return ids[0];
  if (!x) return fail(400, "bad_code", "認不出這張條碼是誰的，請對方打開自己的「Am-Card條碼」再掃一次");
  return "short" in x ? fail(404, "no_member", "找不到這位會員，請他重新打開自己的條碼給你掃") : fail(404, "no_member", "找不到這位會員，請確認編號有沒有打錯");
}

/** 寰宇系統創辦人加好友只限鑽石以上（杜杜龍 2026-12-18 永久特別設定）。只管「主動加好友」，本來就有關係的照常能聊。 */
async function founderGate(c: Ctx, him: Card): Promise<void> {
  const me = c.self;
  if (!him.founder || me.founder || isSuper(me)) return;
  const steps = await ranksOf(c);
  const need = steps.find((s) => s.code === "Diamond" || s.name === "鑽石")?.level ?? Infinity;
  if (me.rankLevel < need) fail(403, "founder_diamond_only", `${him.name}是寰宇系統創辦人，只開放「鑽石」以上獎銜的夥伴主動加好友；你目前的獎銜還沒達到鑽石，所以不能加好友。`);
}
export type FriendState = { peer: ChatPeer; /** 已經是好友。 */ friend: boolean; /** 可以直接聊天。 */ can: boolean; me: boolean };

/** 這個條碼是誰、是不是已經是好友（掃到以後先給他看是誰）。 */
export async function lookFriend(c: Ctx): Promise<FriendState> {
  const me = c.self;
  const id = c.q("id") ?? (await whoIs(c, c.q("code") ?? ""));
  if (id === me.id) return { peer: await peer1(c, id), friend: false, can: false, me: true };
  await mustMember(c, id);
  const [peer, rel] = await Promise.all([peer1(c, id), relationsOf(c, me)]);
  return { peer, friend: rel.friend.has(id), can: related(rel, id), me: false };
}
/** 加好友：按了就生效，雙方互為好友。 */
export async function addFriend(c: Ctx): Promise<FriendState> {
  const b = await c.body<{ id?: string; code?: string }>();
  return (await befriend(c, b.id ? String(b.id) : await whoIs(c, String(b.code ?? ""))))[0];
}
/** 雙方互為好友；第二個值＝這一次才成為好友。 */
export async function befriend(c: Ctx, id: string): Promise<[FriendState, boolean]> {
  const me = c.self;
  if (id === me.id) return fail(400, "self", "這是你自己的條碼");
  if (isChatRole(id)) return fail(400, "bad_code", "這不是行動大學的加好友條碼或會員編號");
  const him = await mustMember(c, id);
  await founderGate(c, him);
  const add = "INSERT OR IGNORE INTO chat_friends (sub, friend_sub, at) VALUES (?, ?, ?)";
  const n = await write(c.chat, [st(c.chat, add, me.id, id, c.now), st(c.chat, add, id, me.id, c.now)]);
  if (n.some(Boolean)) c.after(Promise.all([tell(c, me.id), tell(c, id)]), "聊天清單");
  return [{ peer: peerOf(him), friend: true, can: true, me: false }, n.some(Boolean)];
}
/** 我能不能和這一位聊：有關係、聊過，或是總部。中心的對話只有那個中心的會員。 */
export async function mayTalk(b: Base, me: Pick<Card, "id" | "center">, id: string): Promise<boolean> {
  const [mine, his] = [unitOfRole(me.id), unitOfRole(id)];
  if (his) return me.center?.id === his;
  if (mine) return (await b.roster.card(id))?.center?.id === mine;
  return id === HQ_ID || me.id === HQ_ID || related(await relationsOf(b, me), id);
}
