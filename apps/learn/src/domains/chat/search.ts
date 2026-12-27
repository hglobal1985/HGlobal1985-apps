/** 聊天首頁的搜尋：人（聊過的、有關係的）和訊息內容。一律問伺服器，不是只找畫面上已經載入的。 */
import type { Ctx } from "../../kernel/ctx.ts";
import { likeText, rows } from "../../kernel/db.ts";
import { type ChatSearch, KEEP_GONE_NAME, unitOfRole } from "../../shared.ts";
import { catchUp } from "./broadcast-in.ts";
import { LINE, type Line } from "./hq-box.ts";
import { rowsOf } from "./list.ts";
import { LIST, centerMembers, idsIn, peerOf, peersOf, relationsOf } from "./people.ts";
import { room } from "./reach.ts";
import { speaker } from "./roles.ts";

/** 訊息只找最近的兩百個對話，一次問十間，最多一百則。 */
const ROOMS = 200;
const HITS = 100;

export async function search(c: Ctx): Promise<ChatSearch> {
  const v = await speaker(c);
  const q = (c.q("q") ?? "").trim().slice(0, 60);
  if (!q) return { people: [], msgs: [] };
  if (!v.role) await catchUp(c, v.id);
  const rel = v.role ? null : await relationsOf(c, c.self);
  const lines = await rows<Line>(c.chat, `SELECT ${LINE} FROM chat_members WHERE sub = ? AND COALESCE(hidden_at, '') <> 'lost' ORDER BY last_at DESC LIMIT 3000`, v.id);
  const [people, msgs] = await Promise.all([findPeople(c, v.id, q, lines, rel, unitOfRole(v.id)), c.q("msgs") === null ? [] : findMsgs(c, v.id, q, lines)]);
  return { people: people.rows, msgs, ...(v.role ? { members: people.others } : {}) };
}

async function findPeople(c: Ctx, who: string, q: string, lines: Line[], rel: Awaited<ReturnType<typeof relationsOf>> | null, unit: string | null) {
  const talked = new Map(lines.map((r) => [r.peer_sub, r]));
  const mine = [...new Set([...talked.keys(), ...(rel ? idsIn(rel, "friend") : []), ...(unit ? await centerMembers(c, unit) : [])])].filter((x) => x !== c.self.id && !x.startsWith("@"));
  // 總部可以和任何一位會員聊，所以找全部；中心只找自己中心的和聊過的；一般會員只找自己聊過的和有關係的。
  const hit = await c.roster.people({ text: q, limit: 100, ...(rel || unit ? { ids: mine } : {}) }).then((l) => l.map(peerOf), async () => {
    // 名冊問不到：用聊天名錄裡上次的名字找，不可以說「沒有這個人」。
    const old = await rows<{ sub: string }>(c.chat, `SELECT sub FROM chat_people WHERE sub IN ${LIST} AND name LIKE ? ESCAPE '\\' LIMIT 100`, JSON.stringify(mine), likeText(q));
    return [...(await peersOf(c, old.map((r) => r.sub))).values()].filter((p) => !p.id.startsWith("@"));
  });
  // 刪除帳號的人不在名冊的搜尋裡：聊過的用聊天名錄記著的名字找。
  const left = KEEP_GONE_NAME ? await rows<{ id: string }>(c.chat, `SELECT sub AS id FROM chat_people WHERE sub IN ${LIST} AND gone_at IS NOT NULL AND name LIKE ? ESCAPE '\\' LIMIT 100`, JSON.stringify(lines.filter((r) => r.last_text).map((r) => r.peer_sub)), likeText(q)) : [];
  const found = [...hit.filter((p) => p.id !== c.self.id && p.registered && !p.gone), ...left];
  const blank = (id: string): Line => ({ conv_id: null, peer_sub: id, unread: 0, last_at: "", last_text: "", last_mine: 0, pinned_at: null });
  const known = found.filter((p) => rel || talked.has(p.id)).map((p) => talked.get(p.id) ?? blank(p.id));
  known.sort((x, y) => (x.last_at < y.last_at ? 1 : x.last_at > y.last_at ? -1 : 0));
  return { rows: await rowsOf(c, who, known, rel, true), others: rel ? [] : hit.filter((p) => p.registered && !p.gone && p.id !== c.self.id && !talked.has(p.id)) };
}

async function findMsgs(c: Ctx, who: string, q: string, lines: Line[]): Promise<ChatSearch["msgs"]> {
  const list = lines.filter((r) => r.last_at).slice(0, ROOMS);
  const out: { line: Line; seq: number; body: string; at: string }[] = [];
  for (let i = 0; i < list.length && out.length < HITS; i += 10) {
    // 某一間剛好連不上就先略過，不要整個搜尋失敗。
    const got = await Promise.all(list.slice(i, i + 10).map((line) => room<{ seq: number; body: string; at: string }[]>(c, line.conv_id!, "search", { sub: who, q }).then((r) => r.map((m) => ({ line, ...m })), () => [])));
    out.push(...got.flat());
  }
  out.sort((x, y) => (x.at < y.at ? 1 : -1));
  const hits = out.slice(0, HITS);
  const peers = await peersOf(c, hits.map((h) => h.line.peer_sub));
  return hits.map((h) => ({ id: h.line.conv_id!, peer: peers.get(h.line.peer_sub)!, seq: h.seq, text: around(h.body, q), at: h.at, ...(h.line.hidden_at ? { hidden: true as const } : {}) }));
}
/** 很長的一則：從關鍵字前面一點點開始顯示，才看得到為什麼找到它。 */
function around(body: string, q: string): string {
  const s = body.replace(/\s+/g, " ").trim();
  const i = s.toLowerCase().indexOf(q.toLowerCase());
  const from = i > 24 ? i - 12 : 0;
  return `${from ? "…" : ""}${s.slice(from, from + 120)}`;
}
