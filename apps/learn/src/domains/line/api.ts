/**
 * 和 LINE 連線的唯一出口：回覆、讀照片影片的內容、問是不是好友。
 * 【永久】只用「回覆訊息」（免費，不算每月的則數）。會扣則數的那幾種主動傳訊息一律不可以寫（tests/line.test.ts 會掃整個程式）。
 */
import type { Base } from "../../kernel/base.ts";
import type { Env } from "../../kernel/env.ts";
import { net } from "../../kernel/net.ts";
import { lineOutText, logLine } from "../chat/line-log.ts";
import { skinAt } from "../core/festivals.ts";
import { dress } from "./dress.ts";

const API = "https://api.line.me/v2/bot";
const DATA = "https://api-data.line.me/v2/bot";
export const lineReady = (env: Env): boolean => !!env.LINE_CHANNEL_SECRET && !!env.LINE_CHANNEL_ACCESS_TOKEN;
export const addFriendUrl = (env: Env): string | null => (env.LINE_BOT_ID ? `https://line.me/R/ti/p/${encodeURIComponent(env.LINE_BOT_ID.startsWith("@") ? env.LINE_BOT_ID : `@${env.LINE_BOT_ID}`)}` : null);

export type LineCall = { method?: string; json?: unknown; body?: BodyInit; type?: string; ms?: number; /** 照片影片那一台。 */ data?: boolean };
export function lineCall(env: Env, path: string, o: LineCall = {}): Promise<Response> {
  const type = o.json !== undefined ? "application/json" : o.type;
  return net.fetch(`${o.data ? DATA : API}${path}`, {
    method: o.method ?? "GET",
    headers: { authorization: `Bearer ${env.LINE_CHANNEL_ACCESS_TOKEN ?? ""}`, ...(type ? { "content-type": type } : {}) },
    ...(o.json !== undefined ? { body: JSON.stringify(o.json) } : o.body !== undefined ? { body: o.body } : {}),
    signal: AbortSignal.timeout(o.ms ?? 8000),
  });
}

export type LineMessage = Record<string, unknown>;
export const say = (text: string): LineMessage => ({ type: "text", text: text.slice(0, 4500) });
/** 回給誰、用哪一次的回覆機會。 */
export type To = { line: string; token?: string };
/**
 * 回覆，一次最多 5 則。回覆機會只能用一次、收到後很快就過期（停機後補送的一定過期）：過期就安靜略過，不重試。
 * 卡片被退回時改成只回第一則文字（被退回的不會用掉這次機會）。
 */
export async function reply(b: Base, to: To, list: LineMessage[]): Promise<void> {
  if (!list.length) return;
  const messages = dress(list.slice(0, 5), await skinAt(b));
  const send = async (m: LineMessage[]): Promise<{ ok: boolean; status: number; why: string }> => {
    if (!to.token || !b.env.LINE_CHANNEL_ACCESS_TOKEN) return { ok: true, status: 0, why: "" };
    const res = await lineCall(b.env, "/message/reply", { method: "POST", json: { replyToken: to.token, messages: m }, ms: 5000 }).catch(() => null);
    return res?.ok ? { ok: true, status: 200, why: "" } : { ok: false, status: res?.status ?? 0, why: res ? (await res.text().catch(() => "")).slice(0, 300) : "連不上" };
  };
  const [got] = await Promise.all([send(messages), logLine(b, to.line, "out", messages.map(lineOutText)).catch((e) => console.error("LINE 紀錄", (e as Error).message))]);
  if (got.ok || /invalid reply token/i.test(got.why)) return;
  console.error("LINE 回覆失敗", got.status, got.why);
  if (got.status === 400 && messages.length > 1) await send([messages[0]!]);
}

/** 這則訊息的內容（preview＝影片的預覽圖）。 */
export const contentOf = (env: Env, message: string, preview = false): Promise<Response> => lineCall(env, `/message/${encodeURIComponent(message)}/content${preview ? "/preview" : ""}`, { data: true, ms: preview ? 8000 : 20_000 });
export const typeIn = (res: Response): string => (res.headers.get("content-type") ?? "").split(";")[0]!.trim().toLowerCase() || "application/octet-stream";
export const sizeIn = (res: Response): number => Number(res.headers.get("content-length")) || 0;
/** 問 LINE 這個人：friend＝true 是好友、false 沒加或封鎖、null 這次問不到。 */
export async function profileOf(env: Env, line: string): Promise<{ friend: boolean | null; name: string }> {
  const res = env.LINE_CHANNEL_ACCESS_TOKEN ? await lineCall(env, `/profile/${encodeURIComponent(line)}`, { ms: 4000 }).catch(() => null) : null;
  if (!res?.ok) return { friend: res?.status === 404 ? false : null, name: "" };
  const x = (await res.json().catch(() => null)) as { displayName?: unknown } | null;
  return { friend: true, name: typeof x?.displayName === "string" ? x.displayName.slice(0, 50) : "" };
}
