/**
 * 微信公眾號串接（LINE微信儲存櫃，杜杜龍 2026-12-12，規則見 docs/rules/line-locker.md「微信」）：
 * - 第一階段用微信「測試號」封測，只開放給名單上的會員（locker_wechat_members）。
 * - 和 LINE 共用同一個儲存櫃、收件匣（line_inbox）、綁定表（line_binds）；微信帳號一律寫成 wx:openid，訊息編號 wx:MsgId。
 * - 綁定和 LINE 一樣：傳會員編號 → 在行動大學按「是我」（core/chat-bind.ts）。
 * - 微信要求 5 秒內回應：收到就立刻回應，下載存檔在背景做；存好的結果用「客服訊息」回覆（對方 48 小時內傳過訊息才能傳，免費）。
 * - 金鑰（WECHAT_APPID、WECHAT_SECRET、WECHAT_TOKEN）由杜杜龍放在 Cloudflare 後台，程式庫與資料庫都不存。
 */
import { extractUrls, LOCKER_NAME } from "./contract.ts";
import type { D1Database, Env } from "./d1.ts";
import { bindRequestReply } from "./core/chat-bind.ts";
import { lockerCodePath } from "./core/locker-code.ts";
import { babyName, BOT_ONLY_REPLY, chatOrSave, politeReply } from "./line-phrases.ts";
import { batchReplyText, destinationOf, lineErrorTag, processLineInbox, realNameOf, reportBatch } from "./line.ts";

const API = "https://api.weixin.qq.com/cgi-bin";
/** 測試時可以換掉對外連線。 */
let fetcher: typeof fetch = (...a) => fetch(...a);
export const setWechatFetch = (f: typeof fetch | null) => void (fetcher = f ?? ((...a) => fetch(...a)));

export const wechatConfigured = (env: Env) => !!env.WECHAT_APPID && !!env.WECHAT_SECRET && !!env.WECHAT_TOKEN;
/** 微信版的「這是機器人」說明（文字同 LINE，只把 LINE 換成微信）。 */
const WX_BOT_ONLY = BOT_ONLY_REPLY.replace("LINE", "微信");
const HOWTO = `請把你的會員編號（只要數字，例如 9475831）傳到這裡，再到行動大學「我 › ${LOCKER_NAME}」按「是我」確認，就完成綁定（只要一次）。`;

async function sha1Hex(s: string): Promise<string> {
  const d = new Uint8Array(await crypto.subtle.digest("SHA-1", new TextEncoder().encode(s)));
  return [...d].map((b) => b.toString(16).padStart(2, "0")).join("");
}
/** 微信的簽章：token、timestamp、nonce 依字母排序接起來做 SHA-1，要等於 signature。 */
export async function verifyWechat(env: Env, url: URL): Promise<boolean> {
  const sig = url.searchParams.get("signature") ?? "";
  const ts = url.searchParams.get("timestamp") ?? "";
  const nonce = url.searchParams.get("nonce") ?? "";
  if (!env.WECHAT_TOKEN || !sig || !ts) return false;
  const want = await sha1Hex([env.WECHAT_TOKEN, ts, nonce].sort().join(""));
  if (want.length !== sig.length) return false;
  let diff = 0;
  for (let i = 0; i < want.length; i++) diff |= want.charCodeAt(i) ^ sig.charCodeAt(i);
  return diff === 0;
}

/** 微信傳來的 XML（一層、欄位不重複）→ 物件。 */
export function parseWechatXml(xml: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const m of xml.matchAll(/<(\w+)>(?:<!\[CDATA\[([\s\S]*?)\]\]>|([^<]*))<\/\1>/g)) out[m[1]!] = m[2] ?? m[3] ?? "";
  return out;
}
const cdata = (s: string) => `<![CDATA[${s.replace(/]]>/g, "]]]]><![CDATA[>")}]]>`;
/** 被動回覆的文字訊息（收到訊息當下回應，5 秒內）。 */
export const wechatTextXml = (to: string, from: string, text: string) => `<xml><ToUserName>${cdata(to)}</ToUserName><FromUserName>${cdata(from)}</FromUserName><CreateTime>${Math.floor(Date.now() / 1000)}</CreateTime><MsgType><![CDATA[text]]></MsgType><Content>${cdata(text.slice(0, 600))}</Content></xml>`;

async function stateGet(db: D1Database, k: string): Promise<string | null> {
  const r = await db.prepare("SELECT v, until FROM wechat_state WHERE k = ?").bind(k).first<{ v: string; until: string }>();
  return r && r.until > new Date().toISOString() ? r.v : null;
}
const stateSet = (db: D1Database, k: string, v: string, sec: number) => db.prepare("INSERT INTO wechat_state (k, v, until) VALUES (?1, ?2, ?3) ON CONFLICT(k) DO UPDATE SET v = ?2, until = ?3").bind(k, v, new Date(Date.now() + sec * 1000).toISOString()).run();

/** 連線憑證（2 小時有效）：存在資料庫重複用，提早 10 分鐘換新；force＝微信說過期了，重拿。 */
export async function wechatToken(env: Env, db: D1Database, force = false): Promise<string> {
  if (!force) {
    const cur = await stateGet(db, "token");
    if (cur) return cur;
  }
  const res = await fetcher(`${API}/token?grant_type=client_credential&appid=${encodeURIComponent(env.WECHAT_APPID ?? "")}&secret=${encodeURIComponent(env.WECHAT_SECRET ?? "")}`, { signal: AbortSignal.timeout(6000) });
  const b = (await res.json().catch(() => null)) as { access_token?: string; expires_in?: number; errcode?: number; errmsg?: string } | null;
  if (!b?.access_token) throw Error(`取得微信連線憑證失敗（${b?.errcode ?? res.status}）`);
  await stateSet(db, "token", b.access_token, Math.max(60, (b.expires_in ?? 7200) - 600));
  return b.access_token;
}
/** 呼叫微信（憑證過期 40001／42001 自動重拿一次）。 */
async function wxCall(env: Env, db: D1Database, path: string, init: RequestInit = {}): Promise<Response> {
  for (let i = 0; i < 2; i++) {
    const t = await wechatToken(env, db, i > 0);
    const res = await fetcher(`${API}${path}${path.includes("?") ? "&" : "?"}access_token=${encodeURIComponent(t)}`, { ...init, signal: AbortSignal.timeout(20_000) });
    if (!(res.headers.get("content-type") ?? "").includes("json")) return res;
    const text = await res.text();
    const code = (JSON.parse(text || "{}") as { errcode?: number }).errcode;
    if (i === 0 && (code === 40001 || code === 42001 || code === 40014)) continue;
    return new Response(text, { status: res.status, headers: { "content-type": "application/json" } });
  }
  throw Error("微信連線憑證無效");
}

/** 客服訊息（對方 48 小時內傳過訊息才能傳；免費）：用來回報背景存檔的結果。 */
export async function wechatSend(env: Env, db: D1Database, openid: string, text: string): Promise<void> {
  const res = await wxCall(env, db, "/message/custom/send", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ touser: openid, msgtype: "text", text: { content: text.slice(0, 1800) } }) });
  const b = (await res.json().catch(() => null)) as { errcode?: number } | null;
  if (b?.errcode) console.error("wechat send", b.errcode);
}

/**
 * 下載微信傳來的照片／影片／語音：照片先用 PicUrl（不算下載次數），失敗再用 media_id；影片 media/get 回的是影片網址，再去下載。
 * 回傳 Response（成功）或 "skip:代碼|原因"（確定拿不到）；暫時失敗丟例外讓排程重試。
 */
export async function wechatMediaResponse(env: Env, db: D1Database, ref: string, kind: string): Promise<Response | string> {
  let r: { m?: string; p?: string } = {};
  try {
    r = JSON.parse(ref || "{}") as typeof r;
  } catch {
    r = {};
  }
  if (kind === "image" && r.p) {
    const pic = await fetcher(r.p, { signal: AbortSignal.timeout(20_000) }).catch(() => null);
    if (pic?.ok && pic.body && (pic.headers.get("content-type") ?? "").startsWith("image/")) return pic;
  }
  if (!r.m) return "skip:E02|微信沒有提供這個檔案，請重新傳一次";
  const res = await wxCall(env, db, `/media/get?media_id=${encodeURIComponent(r.m)}`);
  if ((res.headers.get("content-type") ?? "").includes("json")) {
    const b = (await res.json().catch(() => null)) as { errcode?: number; errmsg?: string; video_url?: string } | null;
    if (b?.video_url) {
      const v = await fetcher(b.video_url, { signal: AbortSignal.timeout(20_000) });
      if (!v.ok || !v.body) throw Error(`下載微信影片失敗（${v.status}）`);
      return v;
    }
    if (b?.errcode === 40007) return "skip:E02|微信已經不保留這個檔案了（超過 3 天），請重新傳一次";
    if (b?.errcode === 45009) throw Error("微信今天的下載次數已經用完，明天會自動再試");
    throw Error(`讀取微信檔案失敗（${b?.errcode ?? res.status}）`);
  }
  if (!res.ok || !res.body) throw Error(`讀取微信檔案失敗（${res.status}）`);
  return res;
}

/** 加微信好友的 QR 碼網址（永久 QR 碼，存起來重複用 30 天）；拿不到回 null（畫面請他到測試號頁面掃）。 */
export async function wechatQrUrl(env: Env, db: D1Database): Promise<string | null> {
  if (!wechatConfigured(env)) return null;
  const cur = await stateGet(db, "qr").catch(() => null);
  if (cur) return cur;
  try {
    const res = await wxCall(env, db, "/qrcode/create", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action_name: "QR_LIMIT_STR_SCENE", action_info: { scene: { scene_str: "locker" } } }) });
    const b = (await res.json().catch(() => null)) as { url?: string } | null;
    if (!b?.url) return null;
    await stateSet(db, "qr", b.url, 30 * 86400);
    return b.url;
  } catch {
    return null;
  }
}

/** 這位會員在不在微信收件名單（第一階段只開放名單上的人，杜杜龍 2026-12-12）。 */
export const wechatAllowed = async (db: D1Database, sub: string) => !!(await db.prepare("SELECT 1 AS x FROM locker_wechat_members WHERE member_sub = ?").bind(sub).first().catch(() => null));
const NOT_ALLOWED = `微信收件目前只開放給受邀試用的會員。請改用 LINE 傳給「寰宇行動大學」官方帳號，一樣會存進你的儲存櫃。`;

const KIND: Record<string, string> = { image: "image", video: "video", shortvideo: "video", voice: "audio", text: "text", link: "text" };

/**
 * 收到微信傳來的一則訊息。回傳 reply＝要立刻回應的文字（null＝只回 success）、job＝要在背景繼續做的工作。
 * 微信沒收到回應會重送 3 次：同一則（MsgId）只處理一次。
 */
export async function handleWechatMessage(env: Env, db: D1Database, origin: string, x: Record<string, string>): Promise<{ reply: string | null; job?: Promise<unknown> }> {
  const openid = x.FromUserName ?? "";
  if (!openid) return { reply: null };
  const chatId = `wx:${openid}`;
  const type = x.MsgType ?? "";
  const bind = await db.prepare("SELECT line_user_id, member_sub, line_name, target_owner, last_reply_at FROM line_binds WHERE line_user_id = ?").bind(chatId).first<{ line_user_id: string; member_sub: string; line_name: string; target_owner: string; last_reply_at: string | null }>();
  if (type === "event") {
    if (x.Event !== "subscribe") return { reply: null };
    return { reply: bind ? `歡迎回來！把照片、影片或網址直接傳到這裡，就會自動存進「${LOCKER_NAME}」。` : `歡迎使用寰宇行動大學「${LOCKER_NAME}」！\n\n第一次使用${HOWTO}\n\n綁定後，把照片、影片或網址直接傳到這裡，就會自動存進你的儲存櫃。` };
  }
  const kind = KIND[type];
  if (!kind) return { reply: type === "file" ? "微信無法把檔案（PDF、Word 等）存進儲存櫃，請改用 LINE 傳。" : `這種訊息（${type === "location" ? "位置" : type || "未知類型"}）不會存進「${LOCKER_NAME}」。可以存的有：照片、影片、語音、網址、文字。` };
  let text = type === "text" ? (x.Content ?? "").slice(0, 5000) : type === "link" ? `${x.Title ?? ""}\n${x.Url ?? ""}`.trim() : "";
  if (type === "text") {
    const answer = await bindRequestReply(env, db, { chatUserId: chatId, chatName: async () => "", text, app: "微信", lockerName: LOCKER_NAME, openUrl: `${origin}/learning?tab=locker`, refuse: async (sub) => ((await wechatAllowed(db, sub)) ? null : NOT_ALLOWED) });
    if (answer) return { reply: answer };
    if (text.trim() && !extractUrls(text).length) {
      const cs = chatOrSave(text);
      if (cs.chat) return { reply: WX_BOT_ONLY + (bind ? "" : `\n\n這個微信帳號還沒有綁定行動大學會員。${HOWTO}`) };
      text = cs.text;
    }
  }
  const msgId = `wx:${x.MsgId || `${openid}-${x.CreateTime ?? Date.now()}`}`;
  const mediaRef = x.MediaId ? JSON.stringify({ m: x.MediaId, ...(x.PicUrl ? { p: x.PicUrl } : {}) }) : "";
  const ins = await db.prepare("INSERT OR IGNORE INTO line_inbox (message_id, line_user_id, kind, file_name, file_size, text, replied, media_ref) VALUES (?, ?, ?, '', 0, ?, ?, ?)").bind(msgId, chatId, kind, text, bind ? 0 : 1, mediaRef).run();
  if (!ins.meta?.changes) return { reply: null }; // 微信重送的同一則
  if (!bind) return { reply: `這個微信帳號還沒有綁定行動大學會員。\n\n${HOWTO}\n\n剛剛傳的內容已經先幫你保留，綁定完成後會自動存進你的儲存櫃。` };
  if (!(await wechatAllowed(db, bind.member_sub))) {
    await db.prepare("UPDATE line_inbox SET status = 'skip', replied = 1, error = ? WHERE message_id = ?").bind(`E01|${NOT_ALLOWED}`, msgId).run();
    return { reply: NOT_ALLOWED };
  }
  const dest = await destinationOf(env, db, bind);
  if (!dest.owner) {
    await db.prepare("UPDATE line_inbox SET status = 'skip', replied = 1, error = ? WHERE message_id = ?").bind(`E01|${dest.reason}`, msgId).run();
    return { reply: `${dest.reason}\n代碼：${lineErrorTag("E01", msgId)}` };
  }
  const where = `${dest.mine ? "你" : `「${dest.ownerName}」`}的${LOCKER_NAME}`;
  const started = Date.now();
  // 存好之後用客服訊息回報（和 LINE 一樣：同一批只回一次、先處理再回報結果）。
  const job = (async () => {
    const codePath = await lockerCodePath(env, dest.owner!).catch(() => null);
    const link = codePath ? `${origin}/${codePath}` : `${origin}/learning?tab=locker`;
    const hello = babyName(await realNameOf(env, db, bind.member_sub).catch(() => ""));
    const work = processLineInbox(env, db, { userId: chatId, messageId: msgId, budgetSec: 20 });
    await reportBatch(db, { userId: chatId, msgId, started, work, say: (rows) => wechatSend(env, db, openid, politeReply(hello, batchReplyText(rows, where, link).replaceAll("LK-", "WX-"))) });
    await work.catch(() => undefined);
  })().catch((e) => console.error("wechat job", e instanceof Error ? e.message : "error"));
  return { reply: null, job };
}
