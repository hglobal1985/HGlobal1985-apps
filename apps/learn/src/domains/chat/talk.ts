/** 一個對話：打開、看訊息、傳、已讀、收回、找字、跳日期。不是這個對話的人，一律回「找不到」。 */
import type { Base } from "../../kernel/base.ts";
import type { Ctx } from "../../kernel/ctx.ts";
import { type Stmt, row, st, write } from "../../kernel/db.ts";
import { fail } from "../../kernel/http.ts";
import { CHAT_SHARE_MAX, CHAT_TEXT_MAX, type Card, type ChatDraft, type ChatMsg, type ChatPage, HQ_ID, isChatRole, unitOfRole } from "../../shared.ts";
import { pushOn } from "../notices/devices.ts";
import { pushTo } from "../notices/push.ts";
import { again } from "./backup.ts";
import { catchUp } from "./broadcast-in.ts";
import { keepInFolder, myFiles } from "./files.ts";
import { HELD, held } from "./center.ts";
import { enlist, mayTalk, mustMember, mustStay, peer1, peerOf } from "./people.ts";
import { type Voice, dress, post, sumUnread } from "./post.ts";
import { room, tell } from "./reach.ts";
import type { NewMsg, RoomMsg, RoomPage } from "./room.ts";
import { rolePeer, speaker } from "./roles.ts";

type Side = { peer_sub: string; pinned_at: string | null; hidden_at: string | null };
const MISSING = "找不到這個聊天室";
export async function voiceOf(c: Ctx, as?: unknown): Promise<Voice> {
  const who = await speaker(c, as === undefined ? c.q("as") : as);
  return { ...who, me: c.self, peer: (await rolePeer(c, who.id)) ?? peerOf(c.self) };
}
/** 這個對話的對方是誰；我不在裡面＝找不到。 */
export async function sideOf(b: Base, who: string, conv: number): Promise<Side> {
  const r = Number.isSafeInteger(conv) && conv > 0 ? await row<Side>(b.chat, "SELECT peer_sub, pinned_at, hidden_at FROM chat_members WHERE sub = ? AND conv_id = ?", who, conv) : null;
  return r ?? fail(404, "not_found", MISSING);
}

/**
 * 和這一位的對話編號：聊過就是原本那一個；第一次要有關係（好友、同中心、上下線、會後會），或對方是總部、自己的中心。
 * free＝不用檢查關係（群發、試傳）。
 */
export async function openConv(b: Base, me: Pick<Card, "id" | "center">, to: string, free = false): Promise<number> {
  if (me.id === to) return fail(400, "self", "不能和自己聊天");
  const find = () => row<{ id: number }>(b.chat, "SELECT conv_id AS id FROM chat_members WHERE sub = ? AND peer_sub = ? ORDER BY last_at DESC LIMIT 1", me.id, to);
  const had = await find();
  if (had) return had.id;
  await mustStay(b, to);
  const center = unitOfRole(to);
  if (center && !free && !(await mayTalk(b, me, to))) return fail(403, "not_center", "這是中心的對話，只有這個中心的會員可以開始");
  if (!free && held(b) && (center || unitOfRole(me.id))) return fail(409, "preview_only", HELD);
  if (isChatRole(to) ? to !== HQ_ID && !center : !free && !(await mustMember(b, to))) return fail(404, "no_member", "找不到這位會員");
  if (!free && !(await mayTalk(b, me, to))) return fail(403, "not_related", "要先加好友才能聊天");
  const [a, z] = me.id < to ? [me.id, to] : [to, me.id];
  // 新的對話從 1000001 號開始：萬一要退回舊網站，舊網站接著編的號碼不會和新的撞到同一間聊天室。
  const seat = "INSERT OR IGNORE INTO chat_members (sub, conv_id, peer_sub) SELECT ?1, id, ?2 FROM chat_convs WHERE a_sub = ?3 AND b_sub = ?4";
  await write(b.chat, [
    st(b.chat, "INSERT OR IGNORE INTO chat_convs (id, a_sub, b_sub, created_at) SELECT MAX(COALESCE(MAX(id), 0), 1000000) + 1, ?1, ?2, ?3 FROM chat_convs", a, z, b.now),
    st(b.chat, seat, me.id, to, a, z),
    st(b.chat, seat, to, me.id, a, z),
  ]);
  return (await find())!.id;
}
export async function open(c: Ctx): Promise<{ id: number }> {
  const b = await c.body<{ to?: unknown; as?: unknown }>();
  const v = await voiceOf(c, b.as ?? null);
  const to = String(b.to ?? "");
  // 從中心廣播的手機通知點進來：先把那一則放進來，對話就有了（換了中心的人也打得開以前的）。
  if (unitOfRole(to)) await catchUp(c, c.self.id);
  return { id: await openConv(c, v.role ? { id: v.id, center: null } : v.me, to) };
}

/** 一頁訊息。open＝剛打開：先把還沒放進來的群發補進來。 */
export async function page(c: Ctx): Promise<ChatPage> {
  const v = await voiceOf(c);
  const conv = Number(c.params.id);
  const n = (k: string) => (/^\d{1,15}$/.test(c.q(k) ?? "") ? Number(c.q(k)) : null);
  const open = c.q("open") !== null;
  // 總部、中心打開一位還沒打開網站的會員：先把群發放進去，看到的才和清單上一樣。
  if (open && v.role) {
    const him = (await sideOf(c, v.id, conv)).peer_sub;
    await enlist(c, him);
    await catchUp(c, him);
  } else if (open) await catchUp(c, v.id);
  const [side, r] = await Promise.all([sideOf(c, v.id, conv), room<RoomPage>(c, conv, "page", { sub: v.id, before: n("before"), after: n("after"), from: n("from"), open })]);
  const [peer, bell, items] = await Promise.all([peer1(c, side.peer_sub), pushOn(c, isChatRole(side.peer_sub) ? [] : [side.peer_sub]), dress(c, v.id, r.msgs)]);
  return { id: conv, peer, items, more: r.more, last: r.last, read: r.read, peerRead: r.peerRead, recalled: r.recalled, erased: r.erased, era: r.era, pinned: !!side.pinned_at, ...(side.hidden_at ? { hidden: true as const } : {}), bell: bell.has(side.peer_sub) && !peer.gone, ...(v.role ? { self: v.peer.name } : {}) };
}

/** 真的看到第 seq 則了（畫面在前景時才會叫這一支）。 */
export async function read(c: Ctx): Promise<{ read: number; unread: number }> {
  const b = await c.body<{ seq?: unknown; as?: unknown }>();
  const v = await voiceOf(c, b.as ?? null);
  const conv = Number(c.params.id);
  const [side, r] = await Promise.all([sideOf(c, v.id, conv), room<{ moved: boolean; read: number; left: number; bcs: number[] }>(c, conv, "read", { sub: v.id, seq: Number(b.seq) || 0 })]);
  const list: Stmt[] = [st(c.chat, "UPDATE chat_members SET read_seq = MAX(read_seq, ?3), unread = CASE WHEN ?3 >= read_seq THEN ?4 ELSE unread END WHERE sub = ?1 AND conv_id = ?2", v.id, conv, r.read, r.left)];
  if (r.bcs.length) {
    const bcs = JSON.stringify(r.bcs);
    list.push(
      st(c.chat, "UPDATE chat_broadcasts SET read_n = read_n + 1 WHERE id IN (SELECT value FROM json_each(?))", bcs),
      st(c.chat, "INSERT INTO chat_bc_to (bc, sub, read_at) SELECT value, ?2, ?3 FROM json_each(?1) WHERE true ON CONFLICT(bc, sub) DO UPDATE SET read_at = COALESCE(read_at, excluded.read_at)", bcs, v.id, c.now),
    );
  }
  const got = await c.chat.batch<{ n: number }>([...list, sumUnread(c, v.id)]);
  const u = got.at(-1)!.results[0]?.n ?? 0;
  if (r.moved) c.after(Promise.all([tell(c, v.id, [{ t: "read", c: conv, me: true, seq: r.read, u }]), tell(c, side.peer_sub, [{ t: "read", c: conv, me: false, seq: r.read }])]), "聊天已讀");
  return { read: r.read, unread: u };
}

const URLS = /https?:\/\/[^\s<>"'）】」』，。！？]+/g;
export const urlsIn = (text: string): string[] => [...new Set(text.match(URLS) ?? [])].slice(0, 10);
/** 畫面送來的內容 → 可以放進房間的樣子：字數、檔案是不是我的、名片是不是真的會員。 */
export async function draftOf(c: Ctx, items: unknown): Promise<{ msgs: NewMsg[]; files: string[]; urls: string[] }> {
  const list = (Array.isArray(items) ? items : []).filter((x) => x && typeof x === "object") as ChatDraft[];
  if (!list.length) return fail(400, "empty", "請輸入訊息");
  if (list.length > CHAT_SHARE_MAX.items) return fail(400, "too_many", `一次最多傳 ${CHAT_SHARE_MAX.items} 則`);
  const pick = (k: "file" | "person") => [...new Set(list.map((x) => x?.[k]).filter((x): x is string => typeof x === "string" && !!x))];
  const [fileIds, personIds] = [pick("file"), pick("person")];
  const [files, people] = await Promise.all([fileIds.length ? myFiles(c, fileIds) : [], personIds.length ? c.roster.cards(personIds) : new Map<string, Card>()]);
  const byId = new Map(files.map((f) => [f.id, f]));
  const urls: string[] = [];
  const msgs = list.map((x): NewMsg => {
    const cid = typeof x.cid === "string" && /^[\w-]{8,64}$/.test(x.cid) ? x.cid : null;
    if (x.file) {
      const f = byId.get(x.file) ?? fail(404, "no_file", "找不到這個檔案，可能已經刪掉了");
      // 雲端檔案裡的「連結」沒有檔案本身，傳它的網址就好。
      if (f.kind === "link") return { kind: "text", body: f.link ?? f.name, cid };
      return { kind: f.kind === "image" || f.kind === "video" ? f.kind : "file", body: f.name, ref: f.id, cid };
    }
    if (x.person) return { kind: "contact", body: people.get(x.person)?.name ?? fail(404, "no_member", "找不到這位會員"), ref: x.person, cid };
    const body = String(x.text ?? "").replace(/\r/g, "").trimEnd();
    if (!body.trim()) return fail(400, "empty", "請輸入訊息");
    if (body.length > CHAT_TEXT_MAX) return fail(400, "too_long", `訊息太長了（最多 ${CHAT_TEXT_MAX} 字），請分成幾則傳`);
    urls.push(...urlsIn(body));
    return { kind: "text", body, cid };
  });
  return { msgs, files: fileIds, urls: [...new Set(urls)] };
}
export async function send(c: Ctx): Promise<{ items: ChatMsg[] }> {
  const b = await c.body<{ items?: unknown; reply?: unknown; as?: unknown }>();
  const v = await voiceOf(c, b.as ?? null);
  const conv = Number(c.params.id);
  const [side, d] = await Promise.all([sideOf(c, v.id, conv), draftOf(c, b.items)]);
  // 用總部、中心的身分回訊息前，先把他還沒收到的群發放進去，時間順序才對。
  if (v.role) await catchUp(c, side.peer_sub);
  const items = await post(c, v, conv, side.peer_sub, d.msgs, { reply: Number.isSafeInteger(b.reply) ? (b.reply as number) : null });
  if (d.files.length || d.urls.length) c.after(keepInFolder(c, v.me.id, d.files, d.urls), "聊天檔案");
  return { items };
}

/** 收回自己的一則：按了就生效，兩邊都改顯示「已收回訊息」，還沒看到的人手機上那一張通知也拿掉。 */
export async function recall(c: Ctx): Promise<{ item: ChatMsg }> {
  const b = await c.body<{ seq?: unknown; as?: unknown }>();
  const v = await voiceOf(c, b.as ?? null);
  const conv = Number(c.params.id);
  const seq = Number(b.seq) || 0;
  const side = await sideOf(c, v.id, conv);
  const r = await room<{ done: boolean; wasLast: boolean; msg: RoomMsg }>(c, conv, "recall", { sub: v.id, seq, at: c.now });
  const [item, theirs] = await Promise.all([dress(c, v.id, [r.msg]), dress(c, side.peer_sub, [r.msg])]);
  if (r.done) {
    const { name } = v.peer;
    const text = "UPDATE chat_members SET last_text = ? WHERE sub = ? AND conv_id = ? AND last_seq = ?";
    await write(c.chat, [...(r.wasLast ? [st(c.chat, text, "你已收回訊息", v.id, conv, seq), st(c.chat, text, `${name}已收回訊息`, side.peer_sub, conv, seq)] : []), again(c, conv)]);
    c.after(
      Promise.all([
        tell(c, v.id, [{ t: "fix", c: conv, m: item[0]! }]),
        tell(c, side.peer_sub, [{ t: "fix", c: conv, m: theirs[0]! }]),
        unsend(c, conv, seq, side.peer_sub, name),
      ]),
      "聊天收回",
    );
  }
  return { item: item[0]! };
}

/** 他還沒看到的那一則被收回了：手機上那一張通知換成「已收回訊息」，不再響。 */
async function unsend(b: Base, conv: number, seq: number, peer: string, name: string): Promise<void> {
  if (isChatRole(peer)) return;
  const r = await row<{ read_seq: number }>(b.chat, "SELECT read_seq FROM chat_members WHERE sub = ? AND conv_id = ?", peer, conv);
  if ((r?.read_seq ?? 0) < seq) await pushTo(b, peer, { title: name, body: "已收回訊息", link: `/chat/${conv}`, id: `c-${conv}-${seq}` }, { kind: "unsend" });
}

/** 在這個對話裡找字：回第幾則（同一則出現兩次算兩個），畫面自己跳。 */
export async function find(c: Ctx): Promise<{ seqs: number[] }> {
  const v = await voiceOf(c);
  return { seqs: await room<number[]>(c, Number(c.params.id), "find", { sub: v.id, q: (c.q("q") ?? "").slice(0, 100) }) };
}
/** 日曆跳到某一天：from＝那一天開始的時刻（看的人那裡的時間，前台算好）。 */
export async function jump(c: Ctx): Promise<{ seq: number | null }> {
  const v = await voiceOf(c);
  const t = Date.parse(c.q("from") ?? "");
  if (!Number.isFinite(t)) return fail(400, "bad_date", "日期格式不正確");
  return { seq: await room<number | null>(c, Number(c.params.id), "date", { sub: v.id, from: new Date(t).toISOString() }) };
}
