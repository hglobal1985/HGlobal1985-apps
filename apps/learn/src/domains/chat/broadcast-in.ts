/**
 * 群發怎麼到會員手上：發送時只存一份，會員打開 App 時才把「他還沒拿到的那幾次」放進他的對話。
 * 每一次發出、修改、收回都換一個新號碼（rev），會員記著自己拿到第幾號，所以大部分的人只要比一個數字。
 */
import type { Base } from "../../kernel/base.ts";
import { parse, row, rows, run, st } from "../../kernel/db.ts";
import { enqueue } from "../../kernel/jobs.ts";
import { logError } from "../../kernel/log.ts";
import { chatPreview, isChatRole, iso } from "../../shared.ts";
import { again } from "./backup.ts";
import { peer1 } from "./people.ts";
import { setRow } from "./post.ts";
import { room, tell } from "./reach.ts";
import type { NewMsg, RoomMsg } from "./room.ts";
import { openConv } from "./talk.ts";

/** 內容的一則：p＝第幾段，0 是文字那一則（修改只換它）。 */
export type BcMsg = { kind: string; body: string; ref?: string; p: number };
export type BcData = { id: number; by_sub: string; sender: string; parts_json: string; filter_json: string; everyone: number; state: "sched" | "live" | "erased" | "off" | "hold"; rev: number; total: number; push_n: number; read_n: number; put_n: number; created_at: string; send_at: string; live_at: string | null; edited_at: string | null; hidden: number; sweep_left: number };
export const BC = "id, by_sub, sender, parts_json, filter_json, everyone, state, rev, total, push_n, read_n, put_n, created_at, send_at, live_at, edited_at, hidden, sweep_left";
export const NEXT_REV = "(SELECT COALESCE(MAX(rev), 0) + 1 FROM chat_broadcasts)";
export const msgsOf = (x: Pick<BcData, "parts_json">): BcMsg[] => parse<BcMsg[]>(x.parts_json, []);

const HEAD = "chat:bc:head";
/** 剛發了、改了、收回了：這一台記著的最新號碼作廢。 */
export const newHead = (b: Base): void => void b.mem.notes.delete(HEAD);
async function head(b: Base): Promise<{ rev: number; due: string | null }> {
  const had = b.mem.note<{ rev: number; due: string | null }>(HEAD);
  if (had) return had;
  const [rev, due] = await b.chat.batch<{ rev?: number | null; due?: string | null }>([st(b.chat, "SELECT MAX(rev) AS rev FROM chat_broadcasts"), st(b.chat, "SELECT MIN(send_at) AS due FROM chat_broadcasts WHERE state = 'sched'")]);
  const v = { rev: rev!.results[0]?.rev ?? 0, due: due!.results[0]?.due ?? null };
  b.mem.keep(HEAD, v, 10_000);
  return v;
}

/** 用角色（總部、中心）發了、改了、收回了：信箱每一列顯示的那一則跟著變，告訴正在看的人。 */
export const boxNew = async (b: Base, sender: string): Promise<void> => void (isChatRole(sender) && (await tell(b, sender)));

/** 預約的時間到了：正式發出。同時好幾個人碰到也只會成功一次，成功的那一次負責響手機。 */
export async function goLive(b: Base, id: number): Promise<boolean> {
  const now = iso();
  if (!(await run(b.chat, `UPDATE chat_broadcasts SET state = 'live', live_at = ?2, rev = ${NEXT_REV} WHERE id = ?1 AND state = 'sched' AND send_at <= ?2`, id, now))) return false;
  newHead(b);
  b.after(row<{ sender: string }>(b.chat, "SELECT sender FROM chat_broadcasts WHERE id = ?", id).then((x) => boxNew(b, x!.sender)), "角色信箱");
  await enqueue(b, { kind: "chat.bc.push", key: `bc${id}`, payload: { id } });
  return true;
}

/** 放進（或換成修改過的內容）這位會員的對話；已經放過、沒有改過就什麼都不做。 */
async function deliver(b: Base, x: BcData, member: string): Promise<boolean> {
  const conv = await openConv(b, { id: x.sender, center: null }, member, true);
  const meta = isChatRole(x.sender) ? { by: x.by_sub, name: (await peer1(b, x.by_sub)).name } : {};
  const r = await room<{ added: RoomMsg[]; edited: RoomMsg | null; wasLast: boolean; unread: Record<string, number> }>(b, conv, "bcast", { sub: x.sender, bc: x.id, msgs: msgsOf(x) satisfies NewMsg[], meta, at: x.live_at ?? x.created_at });
  const last = r.added.at(-1) ?? (r.wasLast ? r.edited : null);
  if (last) {
    const text = chatPreview(last);
    await b.chat.batch([
      setRow(b, conv, member, { seq: last.seq, at: last.at, text, mine: false }, r.unread[member] ?? 0),
      // 發的人這一邊：本來就有往來的才更新，沒聊過的不可以因為群發就排進他的清單。
      st(b.chat, "UPDATE chat_members SET last_text = CASE WHEN last_at <> '' THEN ?4 ELSE last_text END, last_mine = CASE WHEN last_at <> '' THEN 1 ELSE last_mine END, last_seq = ?3, read_seq = CASE WHEN unread = 0 THEN ?3 ELSE read_seq END WHERE sub = ?1 AND conv_id = ?2 AND last_seq <= ?3", x.sender, conv, last.seq, text),
      ...(r.added.length ? [st(b.chat, "UPDATE chat_broadcasts SET put_n = put_n + 1 WHERE id = ?", x.id)] : []),
    ]);
  }
  return !!(r.added.length || r.edited);
}
/** 把某一次群發從這個對話拿掉，不留痕跡；兩邊清單、開著的畫面一起改。 */
export async function eraseIn(b: Base, sender: string, conv: number, member: string, bc: number): Promise<boolean> {
  const r = await room<{ gone: number[]; last: number; lastMsg: RoomMsg | null; unread: Record<string, number> }>(b, conv, "erase", { sub: sender, bc });
  if (!r.gone.length) return false;
  const m = r.lastMsg;
  const side = (who: string) =>
    st(b.chat, "UPDATE chat_members SET unread = ?3, last_at = CASE WHEN last_at = '' THEN '' ELSE ?4 END, last_text = ?5, last_mine = ?6 WHERE sub = ?1 AND conv_id = ?2 AND last_seq <= ?7", who, conv, r.unread[who] ?? 0, m?.at ?? "", m ? chatPreview(m) : "", m && m.by_sub === who ? 1 : 0, r.last);
  await b.chat.batch([side(sender), side(member), again(b, conv)]);
  await Promise.all([sender, member].map((who) => tell(b, who, [{ t: "gone", c: conv, seqs: r.gone }])));
  return true;
}

/** 一次最多補幾次群發。 */
const BACK = 50;
/** 這位會員還沒拿到的群發現在放進他的對話；回有沒有放進（或改掉）東西。列清單、看未讀數、打開對話時都叫這一支。 */
export async function catchUp(b: Base, member: string): Promise<boolean> {
  if (isChatRole(member)) return false;
  const [at, wait] = [`chat:bc:${member}`, `chat:bcwait:${member}`];
  const mineRev = async () => (await row<{ bc_rev: number }>(b.chat, "SELECT bc_rev FROM chat_people WHERE sub = ? AND gone_at IS NULL", member)) ?? null;
  // 最新號碼和他拿到第幾號一起問，剛開的機器才不用排隊問兩趟。
  let [h, me] = await Promise.all([head(b), b.mem.note(at) === undefined ? mineRev() : undefined]);
  if (h.due && h.due <= iso()) {
    for (const x of await rows<{ id: number }>(b.chat, "SELECT id FROM chat_broadcasts WHERE state = 'sched' AND send_at <= ? ORDER BY send_at LIMIT 5", iso())) await goLive(b, x.id);
    newHead(b);
    h = await head(b);
  }
  if ((b.mem.note<number>(at) ?? -1) >= h.rev || b.mem.note(wait)) return false;
  if (me === undefined) me = await mineRev();
  if (!me) return false; // 還沒登記進聊天名錄（登入後第一次問紅點就會登記），或已經刪除帳號（回來再補）
  let done = me.bc_rev;
  let changed = false;
  if (done < h.rev) {
    const list = (await rows<BcData>(b.chat, `SELECT ${BC} FROM chat_broadcasts WHERE rev > ? AND state IN ('live', 'erased') ORDER BY rev DESC LIMIT ${BACK}`, done)).reverse();
    const mine = new Set((await rows<{ bc: number }>(b.chat, "SELECT bc FROM chat_bc_to WHERE sub = ? AND bc IN (SELECT value FROM json_each(?))", member, JSON.stringify(list.filter((x) => !x.everyone).map((x) => x.id)))).map((r) => r.bc));
    let stuck = 0;
    for (const x of list) {
      if (x.sender === member) continue; // 用自己的身分發的：自己和自己沒有聊天室。用總部身分發的，按下去的那位和大家一樣收得到。
      try {
        changed = (await one(b, x, member, !!x.everyone || mine.has(x.id))) || changed;
      } catch (e) {
        // 一則失敗不影響其他則；進度只記到它前面，下次再補——跳過的話，收回的訊息會永遠留在他的聊天室。
        stuck ||= x.rev;
        b.after(logError(b, "群發放進對話", e), "群發");
      }
    }
    done = stuck ? stuck - 1 : h.rev;
    if (stuck) b.mem.keep(wait, true, 60_000);
    await run(b.chat, "UPDATE chat_people SET bc_rev = ?1 WHERE sub = ?2 AND bc_rev < ?1", done, member);
    if (changed) await tell(b, member);
  }
  b.mem.keep(at, done, 600_000);
  return changed;
}
async function one(b: Base, x: BcData, member: string, mine: boolean): Promise<boolean> {
  const conv = async () => (await row<{ id: number }>(b.chat, "SELECT conv_id AS id FROM chat_members WHERE sub = ? AND peer_sub = ?", member, x.sender))?.id;
  const wipe = async () => {
    const id = await conv();
    return !!id && (await eraseIn(b, x.sender, id, member, x.id));
  };
  if (x.state === "erased") return wipe();
  if (!mine) return false;
  const put = await deliver(b, x, member);
  // 放進去的同時剛好被收回：馬上再拿掉，不留在會員的聊天室。
  if (put && (await row<{ state: string }>(b.chat, "SELECT state FROM chat_broadcasts WHERE id = ?", x.id))?.state === "erased") await wipe();
  return put;
}
