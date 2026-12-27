/**
 * 把訊息放進一個對話，並讓兩邊都知道：訊息進房間 → 兩邊清單更新 → 開著的 App 馬上看到 → 沒在看的響手機。
 * 傳訊息、分享、群發試傳都走這裡。訊息一進房間就算傳成功了；後面的步驟失敗，下次有人傳或打開時會自己補正。
 */
import type { Base } from "../../kernel/base.ts";
import { type Stmt, row, st } from "../../kernel/db.ts";
import { type Card, type ChatEvent, type ChatKind, type ChatMsg, type ChatPeer, asOfRole, chatPreview, isChatRole } from "../../shared.ts";
import { pushTo } from "../notices/push.ts";
import { chatFiles } from "./files.ts";
import { SHOWN } from "./hq-box.ts";
import { mustStay, peersOf } from "./people.ts";
import { room, tell } from "./reach.ts";
import { watchersOf } from "./roles.ts";
import { type NewMsg, type RoomMsg, type Sent, metaOf } from "./room.ts";

/** 這次用誰的身分說話：自己，或一個角色（role；寰宇總部、中心）。me＝真正按下去的那位；peer＝對方看到的樣子。 */
export type Voice = { id: string; role: boolean; me: Card; peer: ChatPeer };

const FILES: readonly string[] = ["image", "video", "file"];
/** 房間裡的幾則 → 畫面看的樣子。who＝誰在看；收回的不帶內容，是哪一位傳的、第幾次群發只給傳的那一邊看。 */
export async function dress(b: Base, who: string, list: readonly RoomMsg[]): Promise<ChatMsg[]> {
  const refs = (ok: (kind: string) => boolean) => [...new Set(list.filter((m) => m.ref && ok(m.kind) && !metaOf(m.meta).recalled).map((m) => m.ref!))];
  const [people, files] = await Promise.all([peersOf(b, refs((k) => k === "contact")), chatFiles(b, refs((k) => FILES.includes(k)))]);
  return list.map((m): ChatMsg => {
    const x = metaOf(m.meta);
    const mine = m.by_sub === who;
    const base = { seq: m.seq, mine, at: m.at, ...(mine && m.cid ? { cid: m.cid } : {}) };
    if (x.recalled) return { ...base, kind: "text", body: "", recalled: true };
    return {
      ...base, kind: m.kind as ChatKind, body: m.body,
      ...(x.reply ? { reply: x.reply } : {}),
      ...(mine && x.bc ? { bc: x.bc } : {}),
      ...(mine && isChatRole(who) && x.name ? { by: x.name } : {}),
      ...(m.kind === "contact" && m.ref ? { person: people.get(m.ref) } : {}),
      ...(FILES.includes(m.kind) ? { file: files.get(m.ref ?? "") ?? { id: m.ref ?? "", name: m.body, kind: m.kind as "file", size: 0, gone: true } } : {}),
    };
  });
}

/** 有人真的說話了（show）：隱藏起來的對話回到清單。群發放進來的不算。
 * 清單那一列換成最新的樣子；seq 比現在記的舊就不動（兩則幾乎同時傳，後到的不可以蓋掉先到的）。 */
export const setRow = (b: Base, conv: number, who: string, m: { seq: number; at: string; text: string; mine: boolean }, unread: number, show = false): Stmt =>
  st(
    b.chat,
    `UPDATE chat_members SET unread = CASE WHEN last_seq > ?3 THEN unread WHEN read_seq >= ?3 THEN 0 ELSE ?4 END,
      last_at = CASE WHEN last_seq > ?3 THEN last_at ELSE MAX(last_at, ?5) END, last_text = CASE WHEN last_seq > ?3 THEN last_text ELSE ?6 END,
      last_mine = CASE WHEN last_seq > ?3 THEN last_mine ELSE ?7 END, last_seq = MAX(last_seq, ?3)${show ? ", hidden_at = CASE hidden_at WHEN 'lost' THEN hidden_at END" : ""} WHERE sub = ?1 AND conv_id = ?2`,
    who, conv, m.seq, unread, m.at, m.text, m.mine ? 1 : 0,
  );
/** 那一邊現在一共幾則還沒讀。 */
export const sumUnread = (b: Base, who: string): Stmt => st(b.chat, `SELECT COALESCE(SUM(unread), 0) AS n FROM chat_members WHERE sub = ? AND unread > 0 AND ${SHOWN}`, who);

/** 兩邊的清單列更新成房間現在的樣子，回兩邊的未讀總數。 */
export async function setRows(b: Base, conv: number, v: { id: string }, peer: string, last: RoomMsg, unread: Record<string, number>): Promise<{ mine: number; theirs: number }> {
  const text = chatPreview({ kind: last.kind, body: last.body });
  const side = (who: string) => setRow(b, conv, who, { seq: last.seq, at: last.at, text, mine: last.by_sub === who }, unread[who] ?? 0, true);
  const r = await b.chat.batch<{ n: number }>([side(v.id), side(peer), sumUnread(b, v.id), sumUnread(b, peer)]);
  return { mine: r[2]!.results[0]?.n ?? 0, theirs: r[3]!.results[0]?.n ?? 0 };
}

export type PostOptions = {
  /** 回覆第幾則。 */
  reply?: number | null;
  /** 手機通知的內文；不寫＝最後一則的預覽。 */
  push?: string;
  /** 這次傳的是群發試傳：標記起來，不算進任何統計。 */
  test?: boolean;
  /** 清單和手機通知做完才回來（在背景一次傳很多位時用，才不會全部擠在一起）。 */
  wait?: boolean;
};
/** 傳幾則訊息進這個對話；回自己這一邊看到的樣子（重送的回原本那一則，不會變成兩則）。 */
export async function post(b: Base, v: Voice, conv: number, peer: string, msgs: NewMsg[], o: PostOptions = {}): Promise<ChatMsg[]> {
  // 他剛好在這時候刪除帳號：這裡擋下來，每一種傳法都一樣。
  await mustStay(b, peer);
  const asking = peersOf(b, [peer]);
  // 引用別人的話時要寫是誰說的，才需要先等名字。
  const names = o.reply ? { [v.id]: v.peer.name, [peer]: (await asking).get(peer)!.name } : {};
  const meta = { ...(v.role ? { by: v.me.id, name: v.me.name } : {}), ...(o.test ? { test: true } : {}) };
  const sent = await room<Sent>(b, conv, "send", { sub: v.id, at: b.now, msgs, reply: o.reply ?? null, names, meta });
  const mine = await dress(b, v.id, sent.msgs);
  const last = sent.msgs.at(-1)!;
  if (!sent.fresh) {
    // 重送的：上一次可能剛放進房間就斷線，清單再補一次，手機不再響。
    b.after(setRows(b, conv, v, peer, last, sent.unread), "聊天清單");
    return mine;
  }
  const rest = (async () => {
    const [n, theirs] = await Promise.all([setRows(b, conv, v, peer, last, sent.unread), dress(b, peer, sent.msgs)]);
    const ev = (list: ChatMsg[], who: ChatPeer, u: number): ChatEvent[] => list.map((m) => ({ t: "msg", c: conv, m, peer: who, u }));
    const him = (await asking).get(peer)!;
    const [looking] = await Promise.all([tell(b, peer, ev(theirs, v.peer, n.theirs)), tell(b, v.id, ev(mine, him, n.mine))]);
    await ring(b, v, conv, peer, last.seq, o.push ?? chatPreview({ kind: last.kind, body: last.body }), looking.includes(conv));
  })();
  b.after(rest, "聊天傳訊息");
  if (o.wait) await rest.catch(() => undefined);
  return mine;
}

/** 他正開著這個聊天室：先等這麼久，真的看到了就不響手機。 */
export const patience = { look: 6000 };
/** 響對方的手機。寫給總部、中心的，負責的每一位都響（自己傳的那一位、只是看得到的人不用）。 */
async function ring(b: Base, v: Voice, conv: number, peer: string, seq: number, text: string, looking: boolean): Promise<void> {
  if (looking) {
    await new Promise((ok) => setTimeout(ok, patience.look));
    const r = await row<{ read_seq: number }>(b.chat, "SELECT read_seq FROM chat_members WHERE sub = ? AND conv_id = ?", peer, conv);
    if ((r?.read_seq ?? 0) >= seq) return;
  }
  const id = `c-${conv}-${seq}`;
  const body = text.slice(0, 120);
  if (!isChatRole(peer)) return void (await pushTo(b, peer, { title: v.peer.name, body, link: `/chat/${conv}`, id }, { kind: "chat" }));
  const [who, to] = await Promise.all([watchersOf(b, peer), peersOf(b, [peer])]);
  const title = `${v.me.name}（寫給${to.get(peer)!.name}）`;
  await Promise.all(who.filter((s) => !s.calm && s.id !== v.me.id).map((s) => pushTo(b, s.id, { title, body, link: `/chat/${conv}?as=${asOfRole(peer)}`, id }, { kind: "chat" })));
}
