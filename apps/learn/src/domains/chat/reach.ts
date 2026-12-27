/** 伺服器怎麼叫聊天室和信箱做事（房間裡的邏輯在 room.ts、外殼在 rooms.ts）。 */
import type { Base } from "../../kernel/base.ts";
import { row, rows, run, st, write } from "../../kernel/db.ts";
import { HttpError, fail } from "../../kernel/http.ts";
import { type ChatEvent, type DoNamespace, asOfRole, chatPreview, isChatRole } from "../../shared.ts";
import { ROOM_NEW, type RoomMsg, metaOf } from "./room.ts";
import { watchersOf } from "./roles.ts";

type Answer<T> = { data?: T; err?: { status: number; code: string; message: string } };
const DOWN = "聊天室暫時連不上，請過一會兒再試";
const WAIT = 10_000;

async function ask<T>(ns: DoNamespace | undefined, name: string, op: string, body: unknown): Promise<Answer<T>> {
  if (!ns) return fail(503, "chat_room_down", DOWN);
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<never>((_, no) => (timer = setTimeout(() => no(new HttpError(503, "chat_room_down", DOWN)), WAIT)));
  try {
    const res = await Promise.race([ns.get(ns.idFromName(name)).fetch(`https://chat/${op}`, { method: "POST", body: JSON.stringify(body) }), late]);
    return (await res.json()) as Answer<T>;
  } catch (e) {
    throw e instanceof HttpError ? e : new HttpError(503, "chat_room_down", DOWN);
  } finally {
    clearTimeout(timer);
  }
}

export const roomName = (conv: number): string => `c${conv}`;
/** 叫某個對話的房間做一件事；房間第一次用到時，先告訴它成員是誰。 */
export async function room<T>(b: Base, conv: number, op: string, body: Record<string, unknown> = {}): Promise<T> {
  let r = await ask<T>(b.env.CHAT_ROOM, roomName(conv), op, body);
  if (r.err?.code === ROOM_NEW) {
    const who = await row<{ a_sub: string; b_sub: string }>(b.chat, "SELECT a_sub, b_sub FROM chat_convs WHERE id = ?", conv);
    if (!who) return fail(404, "not_found", "找不到這個聊天室");
    await ask(b.env.CHAT_ROOM, roomName(conv), "init", { members: [who.a_sub, who.b_sub] });
    r = await ask<T>(b.env.CHAT_ROOM, roomName(conv), op, body);
  }
  // 房間說「沒有這個人」：可能是帳號剛合併，這一間還沒跟著改；改好再問一次。
  if (r.err?.code === "not_found" && (await settle(b, conv))) r = await ask<T>(b.env.CHAT_ROOM, roomName(conv), op, body);
  return r.err ? fail(r.err.status, r.err.code, r.err.message) : (r.data as T);
}

type Join = { conv_id: number; into_id: number | null; from_sub: string; to_sub: string };
/** 兩個帳號合併後，把還沒跟著改的聊天室改好（conv 不寫＝全部，一次最多 200 間）；回改了幾間。做到一半斷掉，下次從還沒做的接著做。 */
export async function settle(b: Base, conv?: number): Promise<number> {
  const list = await rows<Join>(b.chat, `SELECT conv_id, into_id, from_sub, to_sub FROM chat_joins ${conv ? "WHERE conv_id = ?1 OR into_id = ?1" : ""} ORDER BY at, conv_id LIMIT 200`, ...(conv ? [conv] : []));
  for (const j of list) {
    if (j.into_id) await joinRooms(b, j, j.into_id);
    else await room(b, j.conv_id, "rename", { from: j.from_sub, to: j.to_sub });
    await run(b.chat, "DELETE FROM chat_joins WHERE conv_id = ?", j.conv_id);
  }
  return list.length;
}
type Dump = { msgs: RoomMsg[]; more: boolean; reads: Record<string, number> };
type Joined = { last: number; lastMsg: RoomMsg | null; reads: Record<string, number>; unread: Record<string, number> };
/** 同一位對方的兩間接成一間：訊息照時間重排，兩邊的清單列照接好的樣子重算。原本那一間的內容留著不動。 */
async function joinRooms(b: Base, j: Join, into: number): Promise<void> {
  const msgs: RoomMsg[] = [];
  let reads: Record<string, number> = {};
  for (let after = 0; ; ) {
    const p = await room<Dump>(b, j.conv_id, "export", { after });
    msgs.push(...p.msgs);
    reads = p.reads;
    if (!p.more) break;
    after = p.msgs.at(-1)!.seq;
  }
  const r = await room<Joined>(b, into, "absorb", { src: String(j.conv_id), from: j.from_sub, to: j.to_sub, msgs, reads });
  const m = r.lastMsg;
  if (m) await write(b.chat, Object.keys(r.reads).map((who) => st(b.chat, "UPDATE chat_members SET read_seq = ?3, unread = ?4, last_seq = ?5, last_at = ?6, last_text = ?7, last_mine = ?8 WHERE sub = ?1 AND conv_id = ?2", who, into, r.reads[who]!, r.unread[who] ?? 0, r.last, m.at, metaOf(m.meta).recalled ? "已收回訊息" : chatPreview(m), m.by_sub === who ? 1 : 0)));
}

/** 清單有沒有變過：回這位的旗子；問不到回空字串（＝當作有變過，照樣給新的）。 */
export const flag = async (b: Base, who: string): Promise<string> => (await ask<{ v: string }>(b.env.CHAT_INBOX, who, "ver", {}).catch(() => null))?.data?.v ?? "";

/**
 * 告訴一位「有新的事」：旗子加一，並馬上送到他開著的 App。回他正在看哪幾間聊天室。
 * 寫給總部、中心的，看得到那個信箱的每一位都要知道。送不到也不影響訊息本身（訊息已經在房間裡），所以不丟錯誤。
 */
export async function tell(b: Base, who: string, list: ChatEvent[] = [{ t: "list" }]): Promise<number[]> {
  const send = async (name: string, ev: ChatEvent[]): Promise<number[]> => (await ask<{ looking: number[] }>(b.env.CHAT_INBOX, name, "tell", { list: ev }).catch(() => null))?.data?.looking ?? [];
  if (!isChatRole(who)) return send(who, list);
  const as = asOfRole(who);
  const box = (calm: boolean) => list.map((e): ChatEvent => (e.t === "list" ? e : { ...e, as, ...(calm ? { calm: true as const } : {}) }));
  const [, ...each] = await Promise.all([send(who, []), ...(await watchersOf(b, who)).map((s) => send(s.id, box(s.calm)))]);
  return each.flat();
}
/** 這位的某一筆登入（不寫＝全部）登出了：把他開著的即時連線關掉。 */
export const kick = async (b: Base, who: string, sid?: string): Promise<void> => void (await ask(b.env.CHAT_INBOX, who, "kick", { sid }).catch(() => undefined));
