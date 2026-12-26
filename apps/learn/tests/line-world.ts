/** LINE 測試共用的起手式：整套網站＋假的 LINE（收得到回覆、給得出照片影片的內容）。 */
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { type Call, fakeOutside } from "../dev/outside.ts";
import { pace } from "../src/domains/line/webhook.ts";
import { type WorldOptions, world } from "./world.ts";

Object.assign(pace, { save: 3000, answer: 4000, read: 6000, quiet: 15 });
export const SECRET = "test-line-secret";
/** 1×1 的小圖；後面加不同的字，內容就不一樣。 */
export const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==", "base64");
export const pic = (n: string | number): Uint8Array => new Uint8Array(Buffer.concat([PNG, Buffer.from(String(n))]));
type Content = { type: string; data: Uint8Array; preview?: Uint8Array; status?: number };
let seq = 0;

export async function start(more: WorldOptions = {}) {
  const o = await fakeOutside();
  /** LINE 那邊每則訊息的內容；沒寫的都是一張小照片。 */
  const contents = new Map<string, Content>();
  /** 收到的回覆：[replyToken, 訊息們]。 */
  const replies: { token: string; messages: any[] }[] = [];
  const line = { contents, replies, /** 回覆憑證過期了。 */ expired: false, names: new Map<string, string>() };
  o.on((c: Call) => {
    if (c.url.hostname === "api.line.me" && c.url.pathname === "/v2/bot/message/reply") {
      if (line.expired) return Response.json({ message: "Invalid reply token" }, { status: 400 });
      replies.push({ token: c.json.replyToken, messages: c.json.messages });
      return Response.json({});
    }
    const content = /^\/v2\/bot\/message\/([^/]+)\/content(\/preview)?$/.exec(c.url.pathname);
    if (c.url.hostname === "api-data.line.me" && content) {
      const x = contents.get(content[1]!) ?? { type: "image/png", data: pic(content[1]!) };
      if (x.status) return new Response("", { status: x.status });
      const data = content[2] ? x.preview : x.data;
      return data ? new Response(data as BodyInit, { headers: { "content-type": content[2] ? "image/jpeg" : x.type, "content-length": String(data.byteLength) } }) : new Response("", { status: 404 });
    }
    const who = /^\/v2\/bot\/profile\/(.+)$/.exec(c.url.pathname);
    if (c.url.hostname === "api.line.me" && who) return Response.json({ displayName: line.names.get(who[1]!) ?? "LINE 上的名字" });
    return null;
  });
  const w = await world({ ...more, env: { ...(o.env as object), LINE_CHANNEL_SECRET: SECRET, LINE_CHANNEL_ACCESS_TOKEN: "test-line-token", LINE_BOT_ID: "@demo", ...more.env } });
  const send = async (events: object[], o2: { secret?: string; raw?: string } = {}) => {
    const body = o2.raw ?? JSON.stringify({ destination: "x", events });
    return w.as("guest").raw("/api/v2/line/webhook", { method: "POST", body, headers: { "content-type": "application/json", "x-line-signature": createHmac("sha256", o2.secret ?? SECRET).update(body).digest("base64") } });
  };
  /** 一則 LINE 訊息的樣子。 */
  const msg = (from: string, message: object, o2: { at?: number; id?: string } = {}) => {
    const id = o2.id ?? String(5_000_000 + ++seq);
    return { type: "message", webhookEventId: `ev-${id}`, timestamp: o2.at ?? Date.now(), replyToken: `rt-${id}`, source: { type: "user", userId: from }, message: { id, ...message } };
  };
  const tap = (from: string, data: string) => ({ type: "postback", webhookEventId: `ev-tap-${++seq}`, timestamp: Date.now(), replyToken: `rt-tap-${seq}`, source: { type: "user", userId: from }, postback: { data } });
  /** 送一批事件、等背景做完，回這次收到的回覆。 */
  const said = async (...events: object[]) => {
    const n = replies.length;
    assert.equal((await send(events)).status, 200);
    await w.drain();
    return replies.slice(n);
  };
  /** 直接綁好（不走綁定頁）。 */
  const bind = async (from: string, member: string) => void (await w.env.DB.prepare("INSERT OR REPLACE INTO line_binds (line_id, member_id, created_at) VALUES (?, ?, ?)").bind(from, member, "2026-12-01T00:00:00.000Z").run());
  /** 回覆裡所有的字（卡片裡的也算）。 */
  const texts = (list: { messages: any[] }[]): string => {
    const out: string[] = [];
    const walk = (x: any): void => {
      if (Array.isArray(x)) return x.forEach(walk);
      if (x && typeof x === "object") {
        if (typeof x.text === "string") out.push(x.text);
        if (typeof x.label === "string") out.push(x.label);
        Object.values(x).forEach(walk);
      }
    };
    walk(list.map((r) => r.messages));
    return out.join("\n");
  };
  /** 卡片上按鈕的記號。 */
  const buttons = (list: { messages: any[] }[]): string[] => [...JSON.stringify(list).matchAll(/"data":"([^"]+)"/g)].map((m) => m[1]!);
  /** 跑一次排程（line.inbox、line.menu…），連它排進佇列的工作也做完。 */
  const cron = async (name: string) => {
    await w.app.queue({ messages: [{ id: "", body: { cron: name }, attempts: 1, timestamp: new Date(), ack() {}, retry() {} }] } as never, w.env, w.exec);
    await w.drain(true);
  };
  const files = (who: string) => w.all("SELECT * FROM locker_files WHERE owner_id = ? ORDER BY created_at, id", who);
  return Object.assign(w, { o, line, send, msg, tap, said, bind, texts, buttons, files, cron });
}
export const U = (n: number): string => `U${String(n).padStart(32, "0")}`;
