/** 伺服器怎麼叫聊天室和信箱做事（房間裡的邏輯在 room.ts、外殼在 rooms.ts）。 */
import type { Base } from "../../kernel/base.ts";
import { row } from "../../kernel/db.ts";
import { HttpError, fail } from "../../kernel/http.ts";
import { type ChatEvent, type DoNamespace, HQ_ID } from "../../shared.ts";
import { ROOM_NEW } from "./room.ts";
import { secretaries } from "./hq.ts";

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
  return r.err ? fail(r.err.status, r.err.code, r.err.message) : (r.data as T);
}

/** 清單有沒有變過：回這位的旗子；問不到回空字串（＝當作有變過，照樣給新的）。 */
export const flag = async (b: Base, who: string): Promise<string> => (await ask<{ v: string }>(b.env.CHAT_INBOX, who, "ver", {}).catch(() => null))?.data?.v ?? "";

/**
 * 告訴一位「有新的事」：旗子加一，並馬上送到他開著的 App。回他正在看哪幾間聊天室。
 * 寫給總部的，每一位秘書都要知道。送不到也不影響訊息本身（訊息已經在房間裡），所以不丟錯誤。
 */
export async function tell(b: Base, who: string, list: ChatEvent[] = [{ t: "list" }]): Promise<number[]> {
  const send = async (name: string, ev: ChatEvent[]): Promise<number[]> => (await ask<{ looking: number[] }>(b.env.CHAT_INBOX, name, "tell", { list: ev }).catch(() => null))?.data?.looking ?? [];
  if (who !== HQ_ID) return send(who, list);
  const box = list.map((e) => (e.t === "list" ? e : { ...e, as: "sec" as const }));
  const [, ...each] = await Promise.all([send(HQ_ID, []), ...(await secretaries(b)).map((s) => send(s, box))]);
  return each.flat();
}
/** 這位的某一筆登入（不寫＝全部）登出了：把他開著的即時連線關掉。 */
export const kick = async (b: Base, who: string, sid?: string): Promise<void> => void (await ask(b.env.CHAT_INBOX, who, "kick", { sid }).catch(() => undefined));
