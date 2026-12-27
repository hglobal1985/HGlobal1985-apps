/**
 * 角色（寰宇總部、中心）信箱的清單：會員寫來還沒看的在最上面；下面是每一位會員，顯示我們最新傳給他的那一則，並標他看過了沒。
 * 群發只存一份，還沒打開網站的人聊天室裡沒有那一則，所以這裡是拿那一份去對「誰是對象、誰看過」，不是去讀每一間聊天室。
 * 一次只讀一頁，兩萬位會員也一樣快。
 */
import type { Base } from "../../kernel/base.ts";
import { rows } from "../../kernel/db.ts";
import { CHAT_PAGE, chatPreview } from "../../shared.ts";
import { type BcMsg, msgsOf } from "./broadcast-in.ts";
import { LIST } from "./people.ts";

export type Line = { conv_id: number | null; peer_sub: string; unread: number; last_at: string; last_text: string; last_mine: number; pinned_at: string | null; /** 自己把它隱藏了；lost＝對方很久以前就刪除、名字也找不回來。 */ hidden_at?: string | null; /** 對方看過最後那一則了沒（只有角色的信箱才算）。 */ seen?: boolean };
export const LINE = "conv_id, peer_sub, unread, last_at, last_text, last_mine, pinned_at, hidden_at";
/** 清單上看得到的（沒有收起來）。每一句列清單、數未讀都要有。 */
export const SHOWN = "hidden_at IS NULL";
type Page = { list: Line[]; next: string | null };

/** 往回看最近幾次群發；更早的，沒寫過訊息的人就不再列。 */
const RECENT = 6;
export type Cast = { id: number; everyone: number; at: string; text: string };
export async function casts(b: Base, who: string): Promise<Cast[]> {
  const list = await rows<{ id: number; everyone: number; at: string; parts_json: string }>(b.chat, `SELECT id, everyone, live_at AS at, parts_json FROM chat_broadcasts WHERE sender = ? AND state = 'live' ORDER BY id DESC LIMIT ${RECENT}`, who);
  return list.map((x) => ({ id: x.id, everyone: x.everyone, at: x.at, text: chatPreview(msgsOf(x).at(-1) as BcMsg) })).sort((x, y) => (x.at < y.at ? 1 : -1));
}

/** 每一列補上「我們最新傳給他的」和他看過了沒。寫來還沒看的那幾列，留著他寫的那一句。 */
export async function dressBox(b: Base, role: string, list: Line[], all: Cast[]): Promise<Line[]> {
  if (!list.length) return list;
  const who = JSON.stringify(list.map((r) => r.peer_sub));
  const [to, sides] = await Promise.all([
    all.length ? rows<{ bc: number; sub: string; read_at: string | null }>(b.chat, `SELECT bc, sub, read_at FROM chat_bc_to WHERE bc IN ${LIST} AND sub IN ${LIST}`, JSON.stringify(all.map((x) => x.id)), who) : [],
    rows<{ peer: string; id: number; seen: number }>(b.chat, `SELECT m.peer_sub AS peer, m.conv_id AS id, m.last_mine = 0 OR COALESCE((SELECT p.read_seq FROM chat_members p WHERE p.sub = m.peer_sub AND p.conv_id = m.conv_id), 0) >= m.last_seq AS seen FROM chat_members m WHERE m.sub = ? AND m.peer_sub IN ${LIST}`, role, who),
  ]);
  const read = new Map(to.map((x) => [`${x.bc}/${x.sub}`, !!x.read_at]));
  const conv = new Map(sides.map((x) => [x.peer, x]));
  return list.map((r) => {
    const mine = conv.get(r.peer_sub);
    const line = { ...r, conv_id: r.conv_id ?? mine?.id ?? null };
    if (r.unread) return line;
    const bc = all.find((x) => x.at > r.last_at && (x.everyone || read.has(`${x.id}/${r.peer_sub}`)));
    return bc ? { ...line, last_at: bc.at, last_text: bc.text, last_mine: 1, seen: read.get(`${bc.id}/${r.peer_sub}`) ?? false } : { ...line, seen: !!mine?.seen };
  });
}

/**
 * 看過的那一段照時間排。每一次群發把時間切成幾段，依序是：
 * talk＝這次群發之後還有往來的 → old＝這次的對象裡，以前聊過的 → rest＝這次的對象裡，沒聊過的 → 再往前一次群發。
 * 每個人只會出現在他最新的那一段。游標＝「段落:第幾次群發:排到哪裡」。
 */
const PARTS = ["talk", "old", "rest"] as const;
type Part = (typeof PARTS)[number];
/** 空的段落最多連著翻幾段就先回，剩下的下一頁再翻。 */
const TRIES = 20;
export async function boxRead(b: Base, who: string, all: Cast[], after: string | null, size: number): Promise<Page> {
  const steps: { part: Part; i: number }[] = [];
  let whole = false;
  for (let i = 0; i <= all.length && !whole; i++) {
    whole = !!all[i]?.everyone;
    for (const part of i < all.length ? PARTS : (["talk"] as const)) steps.push({ part, i });
  }
  const [, part, bc, inner] = /^(talk|old|rest):(\d+):(.*)$/s.exec(after ?? "") ?? [];
  let at = part ? steps.findIndex((s) => s.part === part && String(all[s.i]?.id ?? 0) === bc) : 0;
  // 那一次群發剛好被收回：從頭排，畫面上已經有的人不會再出現一次。
  let from: string | null = at < 0 ? null : inner || null;
  if (at < 0) at = 0;
  const list: Line[] = [];
  for (let n = 0; at < steps.length; n++) {
    const s = steps[at]!;
    const key = (rest: string) => `${s.part}:${all[s.i]?.id ?? 0}:${rest}`;
    if (list.length >= size || n >= TRIES) return { list, next: key(from ?? "") };
    const got = await (s.part === "rest" ? restOf : talkOf)(b, who, all, s.i, s.part, from, size - list.length);
    list.push(...got.list);
    from = got.next;
    if (from === null) at++;
  }
  return { list, next: null };
}
/** 不在比較新的那幾次群發裡（那些人前面已經列過）。 */
const NEW = (sub: string) => `NOT EXISTS (SELECT 1 FROM chat_bc_to t WHERE t.bc IN (SELECT value FROM json_each(?2)) AND t.sub = ${sub})`;
const newer = (all: Cast[], i: number): string => JSON.stringify(all.slice(0, i).map((x) => x.id));

/** 聊過的：talk＝比第 i 次群發新的、old＝比它舊而且是它的對象。 */
async function talkOf(b: Base, who: string, all: Cast[], i: number, part: Part, from: string | null, size: number): Promise<Page> {
  const bc = all[i];
  const top = part === "talk" ? all[i - 1]?.at : bc?.at;
  const cut = from?.lastIndexOf("|") ?? -1;
  const [at, id] = cut < 0 ? [top ?? "9", "~~"] : [from!.slice(0, cut), from!.slice(cut + 1)];
  const more = part === "talk" ? "AND last_at > ?6" : bc?.everyone ? "AND ?6 IS NOT NULL" : "AND EXISTS (SELECT 1 FROM chat_bc_to x WHERE x.bc = ?6 AND x.sub = m.peer_sub)";
  const got = await rows<Line>(
    b.chat, `SELECT ${LINE} FROM chat_members m WHERE sub = ?1 AND last_at <> '' AND ${SHOWN} AND unread = 0 AND (last_at, peer_sub) < (?3, ?4) AND ${NEW("m.peer_sub")} ${more} ORDER BY last_at DESC, peer_sub DESC LIMIT ?5`,
    who, newer(all, i), at, id, size + 1, part === "talk" ? (bc?.at ?? "") : (bc?.id ?? 0),
  );
  const last = got[size - 1];
  return { list: got.slice(0, size), next: got.length > size ? `${last!.last_at}|${last!.peer_sub}` : null };
}
const line = (id: string): Line => ({ conv_id: null, peer_sub: id, unread: 0, last_at: "", last_text: "", last_mine: 0, pinned_at: null });
/** 這次的對象裡，還沒和我們聊過的。發給全體的沒有名單，一頁一頁問會員名冊。 */
async function restOf(b: Base, who: string, all: Cast[], i: number, _part: Part, from: string | null, size: number): Promise<Page> {
  const bc = all[i]!;
  const never = (sub: string) => `NOT EXISTS (SELECT 1 FROM chat_members m WHERE m.sub = ?1 AND m.peer_sub = ${sub} AND m.last_at <> '')`;
  if (!bc.everyone) {
    const got = await rows<{ sub: string }>(b.chat, `SELECT l.sub FROM chat_bc_to l WHERE l.bc = ?3 AND l.sub > ?4 AND NOT EXISTS (SELECT 1 FROM chat_people p WHERE p.sub = l.sub AND p.gone_at IS NOT NULL) AND ${never("l.sub")} AND ${NEW("l.sub")} ORDER BY l.sub LIMIT ?5`, who, newer(all, i), bc.id, from ?? "", size + 1);
    return { list: got.slice(0, size).map((r) => line(r.sub)), next: got.length > size ? got[size - 1]!.sub : null };
  }
  const p = await b.roster.filter({ limit: Math.min(size, CHAT_PAGE), ...(from ? { after: from } : {}) });
  const ids = p.cards.filter((c) => c.registered && c.state === "ok").map((c) => c.id);
  const ok = new Set((await rows<{ sub: string }>(b.chat, `SELECT json_each.value AS sub FROM json_each(?3) WHERE ${never("json_each.value")} AND ${NEW("json_each.value")}`, who, newer(all, i), JSON.stringify(ids))).map((r) => r.sub));
  return { list: ids.filter((x) => ok.has(x)).map(line), next: p.next ?? null };
}
