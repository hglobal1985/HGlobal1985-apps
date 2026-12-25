/**
 * LINE 官方帳號串接（Line儲存櫃，杜杜龍 2026-12-11，規則見 docs/rules/line-locker.md）：
 * - 收訊（webhook）：驗證簽章 → 把訊息記進收件匣 → 立刻回應 LINE；下載與存檔在背景做，失敗由每 10 分鐘的排程重試。
 * - 綁定：還沒綁定的 LINE 帳號加好友或傳訊息時，回覆一個綁定連結，點開登入行動大學就完成。
 * - **只用「回覆訊息」（reply）**：回覆訊息不算在官方帳號每月的訊息則數裡；絕不使用會扣額度的主動推播（push／multicast／broadcast）。
 * 金鑰（Channel secret、Channel access token）由杜杜龍放在 Cloudflare 後台，程式庫與資料庫都不存。
 */
import { extractUrls, isLockerAudio, LOCKER_NAME, lockerKindOf } from "./contract.ts";
import { HttpError, notify, ranks } from "./core/base.ts";
import { startGrab } from "./core/locker-grab.ts";
import { addLockerFile, addLockerLink, duplicateTextFor, sameSizeItem, ensureLocker, lineOwnerState, LockerError, lockerGateRank, lockerRow, sameElsewhere, lockerDefault } from "./core/locker.ts";
import type { D1Database, Env } from "./d1.ts";
import { lockerCodeOf, lockerCodePath } from "./core/locker-code.ts";
import { holdShareCode } from "./core/locker-share-no.ts";
import { babyName, chatOrSave, editorPraise, politeReply, praiseLine } from "./line-phrases.ts";
import { lookupLegalNames } from "./central-lookups.ts";
import { loadConfig } from "./ui-config.ts";
import { streamToR2 } from "./material-files.ts";
import { parseMemberNumber } from "./core/chat-bind.ts";
import { loadReplies, replyText } from "./core/line-replies.ts";
import type { LineReplies, LineReplyKey } from "./contract.ts";
import { buildOffers, editorModeOf, editorPublish, editorStart, isEditorWord, handlePostback, itemsLabel, levelLabelsOf, levelLinks, newUndo, platinumBadgeOf, savedCard, savedItemsOf, undoDaysOf, type LineMessage } from "./line-actions.ts";
import { isFounder } from "./core/founder.ts";
import { isQuotaWord, quotaStatsText } from "./line-quota.ts";
import { linkBoundMenu } from "./line-menu.ts";
import { FOUNDER_LOCKER_LEVEL, LOCKER_LEVEL_DEFAULT } from "./contract/locker.ts";
import { lineInText, lineOutText, logLine } from "./core/chat-line.ts";

const API = "https://api.line.me";
const DATA_API = "https://api-data.line.me";
/** 測試時可以換掉對外連線。 */
let fetcher: typeof fetch = (...a) => fetch(...a);
export const setLineFetch = (f: typeof fetch | null) => void (fetcher = f ?? ((...a) => fetch(...a)));

export const lineConfigured = (env: Env) => !!env.LINE_CHANNEL_SECRET && !!env.LINE_CHANNEL_ACCESS_TOKEN;
export const lineAddFriendUrl = (env: Env) => (env.LINE_BOT_ID ? `https://line.me/R/ti/p/${encodeURIComponent(env.LINE_BOT_ID.startsWith("@") ? env.LINE_BOT_ID : `@${env.LINE_BOT_ID}`)}` : null);

/** LINE 的簽章：用 Channel secret 對原始內容做 HMAC-SHA256，再轉 base64，放在 x-line-signature。 */
export async function verifyLineSignature(secret: string, raw: string, signature: string | null): Promise<boolean> {
  if (!signature) return false;
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const mac = new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(raw)));
  const expected = btoa(String.fromCharCode(...mac));
  if (expected.length !== signature.length) return false;
  let diff = 0;
  for (let i = 0; i < expected.length; i++) diff |= expected.charCodeAt(i) ^ signature.charCodeAt(i);
  return diff === 0;
}

const auth = (env: Env) => ({ authorization: `Bearer ${env.LINE_CHANNEL_ACCESS_TOKEN ?? ""}` });

/** 回覆訊息（免費，不算每月則數）。replyToken 只能用一次、收到後很快就過期，所以失敗就算了，不重試。 */
async function reply(env: Env, replyToken: string | undefined, text: string, extra: LineMessage[] = []): Promise<void> {
  await replyMessages(env, replyToken, [{ type: "text", text: text.slice(0, 4500) }, ...extra]);
}
/** 一次回覆最多 5 則（文字＋按鈕卡片；一樣免費）。 */
/** 這一批回覆是回給誰（replyToken → LINE 使用者），聊天「LINE助理」記錄用（杜杜龍 2026-12-18）。 */
const replyUser = new Map<string, string>();
async function replyMessages(env: Env, replyToken: string | undefined, messages: LineMessage[]): Promise<void> {
  if (!replyToken || !env.LINE_CHANNEL_ACCESS_TOKEN || !messages.length) return;
  const who = replyUser.get(replyToken);
  if (who) await logLine(env.CHAT, who, "out", messages.slice(0, 5).map(lineOutText));
  const send = (m: LineMessage[]) => fetcher(`${API}/v2/bot/message/reply`, { method: "POST", headers: { ...auth(env), "content-type": "application/json" }, body: JSON.stringify({ replyToken, messages: m.slice(0, 5) }), signal: AbortSignal.timeout(5000) }).catch(() => null);
  const res = await send(messages);
  if (res?.ok) return void console.log("line reply ok");
  // 回覆失敗要留下紀錄（杜杜龍 2026-12-16 回報「傳課表完全沒回應」，以前失敗不留痕跡）；
  // 卡片被 LINE 退回時，改成只回第一則文字（LINE 退回的回覆不會用掉這次回覆機會）。
  console.error("line reply failed", res?.status ?? "network", res ? (await res.text().catch(() => "")).slice(0, 300) : "");
  if (res && res.status === 400 && messages.length > 1) {
    const qr = messages[messages.length - 1]?.quickReply;
    const again = await send([{ ...messages[0]!, ...(qr ? { quickReply: qr } : {}) }]);
    if (!again?.ok) console.error("line reply retry failed", again?.status ?? "network");
  }
}

async function lineDisplayName(env: Env, userId: string): Promise<string> {
  try {
    const res = await fetcher(`${API}/v2/bot/profile/${encodeURIComponent(userId)}`, { headers: auth(env), signal: AbortSignal.timeout(4000) });
    if (!res.ok) return "";
    const b = (await res.json().catch(() => null)) as { displayName?: unknown } | null;
    return typeof b?.displayName === "string" ? b.displayName.slice(0, 50) : "";
  } catch {
    return "";
  }
}

type Bind = { line_user_id: string; member_sub: string; line_name: string; target_owner: string; last_reply_at: string | null; menu_id?: string };
const bindOf = (db: D1Database, userId: string) => db.prepare("SELECT line_user_id, member_sub, line_name, target_owner, last_reply_at, menu_id FROM line_binds WHERE line_user_id = ?").bind(userId).first<Bind>();

/** 還沒綁定的 LINE 帳號：給它一個綁定代碼（一個帳號固定一個，重複要就回同一個）。 */
async function bindCodeFor(env: Env, db: D1Database, userId: string): Promise<{ code: string; lastReplyAt: string | null }> {
  const cur = await db.prepare("SELECT code, last_reply_at FROM line_bind_codes WHERE line_user_id = ?").bind(userId).first<{ code: string; last_reply_at: string | null }>();
  if (cur) return { code: cur.code, lastReplyAt: cur.last_reply_at };
  const a = crypto.getRandomValues(new Uint8Array(12));
  const code = [...a].map((b) => "abcdefghjkmnpqrstuvwxyz23456789"[b % 31]).join("");
  await db.prepare("INSERT OR IGNORE INTO line_bind_codes (code, line_user_id, line_name) VALUES (?, ?, ?)").bind(code, userId, await lineDisplayName(env, userId)).run();
  const row = await db.prepare("SELECT code, last_reply_at FROM line_bind_codes WHERE line_user_id = ?").bind(userId).first<{ code: string; last_reply_at: string | null }>();
  return { code: row?.code ?? code, lastReplyAt: row?.last_reply_at ?? null };
}
/** 綁定連結：加上 openExternalBrowser=1，LINE 會改用手機預設的瀏覽器打開（LINE 內建瀏覽器不能用 Google 登入）。 */
export const bindLink = (origin: string, code: string) => `${origin}/line-bind?c=${code}&openExternalBrowser=1`;

/** 一次傳很多張時只回一則：同一個人 60 秒內回過就不再回。 */
const REPLY_GAP_MS = 10_000;
const recently = (at: string | null) => !!at && Date.now() - Date.parse(at) < REPLY_GAP_MS;

/** 會員的本名（會員中心的真實姓名；讀不到就用他自己儲存櫃的名稱，那也是本名）。 */
async function realNameOf(env: Env, db: D1Database, sub: string): Promise<string> {
  const legal = (await lookupLegalNames(env.CENTRAL_SERVICE_SECRET, [sub]).catch(() => new Map<string, string>())).get(sub);
  return legal || (await db.prepare("SELECT owner_name FROM lockers WHERE owner_sub = ?").bind(sub).first<{ owner_name: string }>())?.owner_name || "";
}
/** 「綁定」這類字（App 的「取連結」會填好「綁定」）。 */
export const isBindWord = (t: string) => /^\s*(綁定|绑定|綁定\s*line|綁定帳號|bind)\s*[!！。.]?\s*$/i.test(t);
/** 「說明」這類字（LINE 下方選單的「使用說明」會傳「說明」，杜杜龍 2026-12-16）。 */
export const isHelpWord = (t: string) => /^\s*(說明|说明|使用說明|使用说明|教學|怎麼用|help|幫助|\?|？)\s*[!！。.?？]?\s*$/i.test(t);
const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
/** 同一批訊息的判斷：一則處理完後等這麼久，沒有更新的訊息進來才由它回覆（測試時可調短）。 */
let batchQuietMs = 2500;
export const setLineBatchQuiet = (ms: number) => void (batchQuietMs = ms);

/**
 * 背景處理的時間上限（杜杜龍 2026-12-12）：Cloudflare 回完 200 之後，背景工作大約只有 30 秒；回覆一定要在這之前送出。
 * 先處理最多 WORK_WAIT_MS，整批最多等到收到後 REPLY_BY_MS 就回報（還沒存完的寫「處理中」，排程會接手）。
 */
const WORK_WAIT_MS = 12_000;
const REPLY_BY_MS = 18_000;
/** 中心管理者的照片要讀圖判斷像不像課表／EDM：最晚到收到後這麼久（來不及的就不問，到儲存櫃點照片也能上架）。 */
const OFFER_BY_MS = 24_000;
/** 超過這個大小的檔案不在收到當下處理（30 秒內存不完），直接交給每 10 分鐘的排程，先回覆「已收到、處理中」。 */
const BIG_FILE_BYTES = 25 * 1024 * 1024;

/**
 * 錯誤代碼（杜杜龍 2026-12-12：卡在哪裡要給代碼，讓用戶複製給管理員）。收件匣的 error 欄存成「E03|原因」，
 * 回覆時顯示成 LK-E03-訊息編號後 6 碼（管理員用後 6 碼在 line_inbox 找得到那一則）。
 */
export const LINE_ERROR_CODES: Record<string, string> = {
  E01: "沒有可以存放的儲存櫃（資格不符或協作權限已取消）",
  E02: "LINE 已經不保留這個檔案",
  E03: "檔案超過單檔上限",
  E04: "儲存櫃空間已滿",
  E05: "向 LINE 讀取檔案失敗或逾時（系統會自動再試）",
  E06: "這種訊息不支援",
  E07: "會員中心暫時沒有回應（系統會自動再試）",
  E08: "網址格式不正確",
  E09: "存檔時發生錯誤",
  E99: "沒有預期到的錯誤",
};
const coded = (code: string, msg: string) => `${code}|${msg}`;
const splitCode = (error: string): { code: string; msg: string } => {
  const m = /^(E\d\d)\|/.exec(error);
  return m ? { code: m[1]!, msg: error.slice(4) } : { code: "", msg: error };
};
/** 回覆裡顯示的錯誤代碼＋中文說明（杜杜龍 2026-12-12：代碼後面一定要有中文說明），例：LK-E03-123456（檔案超過單檔上限）。 */
export const lineErrorTag = (code: string, messageId = "") => `LK-${code || "E99"}${messageId ? `-${messageId.slice(-6)}` : ""}（${LINE_ERROR_CODES[code || "E99"] ?? LINE_ERROR_CODES.E99}）`;

type BatchRow = { kind: string; status: string; error: string; file_name: string; text: string; message_id?: string };
const UNIT: Record<string, [string, string]> = { image: ["照片", "張"], video: ["影片", "支"], text: ["連結", "則"], audio: ["音檔", "個"], file: ["檔案", "個"] };
/** 一批訊息的處理結果寫成一則回覆：只有一則時寫得具體；多則時依結果分行統計（存好／重複／失敗／還在處理）。 */
const whatOf = (r: BatchRow) => (r.kind === "image" ? "照片" : r.kind === "video" ? "影片" : r.kind === "text" ? (extractUrls(r.text).length ? `${extractUrls(r.text).length} 個連結` : "文字") : r.file_name ? `${isLockerAudio({ kind: "file", mime: "", name: r.file_name }) ? "音檔" : "檔案"}「${r.file_name.slice(0, 40)}」` : r.kind === "audio" ? "音檔" : "檔案");
/** 一批裡存好的數量，例如「1 支影片、2 張照片」。 */
function countRows(list: BatchRow[]): string {
  const n = new Map<string, number>();
  for (const r of list) {
    const k = r.kind === "text" && !extractUrls(r.text).length ? "文字" : (UNIT[r.kind]?.[0] ?? "檔案");
    n.set(k, (n.get(k) ?? 0) + 1);
  }
  return [...n].map(([k, v]) => `${v} ${k === "文字" ? "則" : (Object.values(UNIT).find((u) => u[0] === k)?.[1] ?? "個")}${k}`).join("、");
}
/** 上傳成功卡片的狀態第一行：「✅ 1 張照片已上傳成功」（數量＋類型，不寫檔名；杜杜龍 2026-12-16）。存進別人的儲存櫃時寫出是誰的。 */
export function doneSummary(rows: BatchRow[], where: string): string {
  const done = rows.filter((r) => r.status === "done");
  return `✅ ${countRows(done)}已上傳成功${where.startsWith("你") ? "" : `（存進${where}）`}`;
}

/** 還在存的檔案的專屬網址：和存好的檔案同一種 /TW9475831/2026-k7m（杜杜龍 2026-12-23）；查不到會員編號才用 /f/L訊息編號。 */
export async function waitLink(env: Env, db: D1Database, origin: string, owner: string | null | undefined, r: BatchRow): Promise<string> {
  if (!r.message_id || r.kind === "text" || (r.status !== "pending" && r.status !== "work")) return "";
  const code = owner ? await lockerCodeOf(env, owner).catch(() => null) : null;
  const no = code ? await holdShareCode(db, owner!, r.message_id).catch(() => null) : null;
  return no ? `${origin}/${code}/${no}` : `${origin}/f/L${r.message_id}`;
}

/**
 * 一批的回覆文字。card＝已經有「上傳成功」卡片（杜杜龍 2026-12-16 方案 A）：存好的那一行與網址交給卡片，文字只留提醒、重複、失敗、處理中。
 */
export function batchReplyText(rows: BatchRow[], where: string, link: string, card = false, /** 只有一個檔案還在存時，這個檔案的專屬網址（waitLink，杜杜龍 2026-12-20 方案 A）；不給＝附儲存櫃網址。 */ own = ""): string {
  if (rows.length === 1) {
    const r = rows[0]!;
    const what = whatOf(r);
    if (r.status === "done") return card ? [r.error, link].filter(Boolean).join("\n") : `✅ ${what}已存進${where}。${r.error ? `\n${r.error}` : ""}\n${link}`;
    if (r.status === "skip" && r.error.startsWith("dup:")) return `ℹ️ ${r.error.slice(4)}`;
    if (r.status === "skip" || r.status === "fail") {
      const e = splitCode(r.error);
      return `⚠️ ${what}沒有存成功：${e.msg || "請再傳一次"}\n錯誤代碼：${lineErrorTag(e.code, r.message_id)}\n可長按複製給管理員`;
    }
    const e = splitCode(r.error);
    // 檔案的專屬連結（杜杜龍 2026-12-20 方案 A）：還沒存好時打開會顯示「正在存」，存好自動變成這個檔案；只回這一則，不再另外通知（杜杜龍：同一個訊息不重複打擾）。
    return `⏳ 已收到${what}，${e.code ? "第一次存還沒成功，系統會自動再存" : "檔案比較大，正在存"}進${where}，大約 10 分鐘內完成。${own ? "存好後點這個連結就能直接看：" : "請稍後到儲存櫃查看。"}${e.code ? `\n狀態代碼：${lineErrorTag(e.code, r.message_id)}\n一直沒出現時可長按複製給管理員` : ""}\n${own || link}`;
  }
  const count = countRows;
  const done = rows.filter((r) => r.status === "done");
  const dup = rows.filter((r) => r.status === "skip" && r.error.startsWith("dup:"));
  const bad = rows.filter((r) => (r.status === "skip" && !r.error.startsWith("dup:")) || r.status === "fail");
  const wait = rows.filter((r) => r.status === "pending" || r.status === "work");
  const lines: string[] = [];
  if (done.length && !card) lines.push(`✅ ${count(done)}已存進${where}。`);
  for (const n of [...new Set(done.map((r) => r.error).filter((e) => e.startsWith("提醒：")))].slice(0, 4)) lines.push(n);
  if (dup.length) lines.push(`ℹ️ ${count(dup)}已經存過了，這次不重複存。`);
  if (bad.length) {
    lines.push(`⚠️ ${count(bad)}沒有存成功：${[...new Set(bad.map((r) => splitCode(r.error).msg || "請再傳一次"))].slice(0, 3).join("；")}`);
    lines.push(`錯誤代碼：${bad.slice(0, 6).map((r) => lineErrorTag(splitCode(r.error).code, r.message_id)).join("、")}\n可長按複製給管理員`);
  }
  if (wait.length) lines.push(`⏳ ${count(wait)}還在處理，大約 10 分鐘內會自動存好。`);
  if (done.length || wait.length) lines.push(link);
  return lines.join("\n");
}

/** 沒預期到的錯誤寫進伺服器紀錄（問題回報功能 2026-12-22 移除，不再送後台、不通知）。 */
const logLineError = (messageId: string | undefined, code: string, detail: string) => console.error("line error", lineErrorTag(code, messageId), detail.slice(0, 500));

type LineEvent = { type?: string; replyToken?: string; source?: { type?: string; userId?: string }; message?: { id?: string; type?: string; text?: string; fileName?: string; fileSize?: number; /** 影片、語音的長度（毫秒）。 */ duration?: number }; postback?: { data?: string } };

/**
 * 收到 LINE 傳來的事件。回傳要在背景繼續做的工作（下載存檔）。
 * 只處理一對一聊天（群組裡的訊息不收）；每則訊息先記進收件匣（同一則重送不會記兩次）。
 */
export async function handleLineEvents(env: Env, db: D1Database, origin: string, events: LineEvent[]): Promise<Promise<unknown>[]> {
  const jobs: Promise<unknown>[] = [];
  // 回覆文字範本（杜杜龍 2026-12-12：後台「設定 › LINE 自動回覆」可以改）；這一批事件只讀一次。
  let replies: LineReplies | undefined;
  const T = async (key: LineReplyKey, vars?: Record<string, string | number>) => replyText((replies ??= await loadReplies(db)), key, { 儲存櫃: LOCKER_NAME, ...vars });
  for (const ev of events) {
    const userId = ev.source?.type === "user" ? ev.source.userId : undefined;
    if (!userId) continue;
    if (ev.replyToken) replyUser.set(ev.replyToken, userId);
    if (replyUser.size > 500) replyUser.delete(replyUser.keys().next().value!);
    // 會員傳來的訊息記進聊天「LINE助理」（杜杜龍 2026-12-18）。
    if (ev.type === "message" && ev.message) await logLine(env.CHAT, userId, "in", [lineInText(ev.message as { type?: string; text?: string; fileName?: string })]);
    try {
      // 按了訊息卡片上的按鈕（收回、上架；杜杜龍 2026-12-16）：LINE 給一個新的免費回覆機會。
      if (ev.type === "postback") {
        const helloOf = async () => {
          const b = await bindOf(db, userId);
          return b ? babyName(await realNameOf(env, db, b.member_sub).catch(() => "")) : "";
        };
        await replyMessages(env, ev.replyToken, await handlePostback(env, db, origin, userId, ev.postback?.data ?? "", helloOf));
        continue;
      }
      // 封鎖官方帳號：不再是好友，重新綁定時要從「加好友」開始（杜杜龍 2026-12-16 建議二）。
      if (ev.type === "unfollow") {
        await db.prepare("DELETE FROM line_friends WHERE line_user_id = ?").bind(userId).run();
        await setLineFollow(db, userId, false);
        continue;
      }
      if (ev.type === "follow") {
        await setLineFollow(db, userId, true);
        const bind = await bindOf(db, userId);
        if (bind) await reply(env, ev.replyToken, await T("welcomeBack"));
        else {
          const { code } = await bindCodeFor(env, db, userId);
          await db.prepare("UPDATE line_bind_codes SET last_reply_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE line_user_id = ?").bind(userId).run();
          await reply(env, ev.replyToken, await T("welcome", { 綁定連結: bindLink(origin, code) }));
        }
        continue;
      }
      if (ev.type !== "message" || !ev.message?.id) continue;
      const m = ev.message;
      const kind = m.type ?? "";
      if (!["image", "video", "audio", "file", "text"].includes(kind)) {
        // 貼圖、位置等不收；但一定要回覆（杜杜龍 2026-12-12：不可以已讀不回）。
        await reply(env, ev.replyToken, await T("unsupported", { 類型: kind === "sticker" ? "貼圖" : kind === "location" ? "位置" : kind || "未知類型", 代碼: lineErrorTag("E06", m.id) }));
        continue;
      }
      let text = kind === "text" ? (m.text ?? "").slice(0, 5000) : "";
      // 綁定一律按連結（杜杜龍 2026-12-15，取代「傳會員編號＋按是我」）：有人還是傳了會員編號，就告訴他改點連結（已綁定的回「已經綁定好了」）。
      if (kind === "text" && parseMemberNumber(text)) {
        const cur = await bindOf(db, userId);
        if (cur) await reply(env, ev.replyToken, await T("bindAlready"));
        else {
          const { code } = await bindCodeFor(env, db, userId);
          await db.prepare("UPDATE line_bind_codes SET last_reply_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE line_user_id = ?").bind(userId).run();
          await reply(env, ev.replyToken, await T("unbound", { 綁定連結: bindLink(origin, code) }));
        }
        continue;
      }
      const bind = await bindOf(db, userId);
      // 傳「綁定」（App 的「取連結」按鈕會幫忙填好這兩個字）：只回綁定連結，不回「這是機器人、無法回答」那段（杜杜龍 2026-12-16：兩段放一起很矛盾）。
      // 已經綁定的人傳「綁定」＝回「已經綁定好了」。
      if (kind === "text" && isBindWord(text)) {
        // 已綁定卻按到「綁定」＝還是舊選單：順手換成第一格「容量統計」的選單（杜杜龍 2026-12-16）。
        if (bind) await Promise.all([reply(env, ev.replyToken, await T("bindAlready")), linkBoundMenu(env, db, userId).catch(() => undefined)]);
        else {
          const { code } = await bindCodeFor(env, db, userId);
          await db.prepare("UPDATE line_bind_codes SET last_reply_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE line_user_id = ?").bind(userId).run();
          await reply(env, ev.replyToken, await T("unbound", { 綁定連結: bindLink(origin, code) }));
        }
        continue;
      }
      // 下方選單「小編專區」（杜杜龍 2026-12-16）：中心或團隊管理員才能用，問要上傳 EDM 還是課表；沒有管理員身分就說不能用。
      if (kind === "text" && isEditorWord(text)) {
        if (bind) await replyMessages(env, ev.replyToken, await editorStart(db, bind.member_sub, babyName(await realNameOf(env, db, bind.member_sub).catch(() => ""))));
        else {
          const { code } = await bindCodeFor(env, db, userId);
          await reply(env, ev.replyToken, await T("unbound", { 綁定連結: bindLink(origin, code) }));
        }
        continue;
      }
      // 下方選單「容量統計」（已綁定的人第一格，杜杜龍 2026-12-16）：文字＋emoji 排版的雲端容量統計；還沒綁定回綁定連結。
      if (kind === "text" && isQuotaWord(text)) {
        if (bind) {
          await reply(env, ev.replyToken, await quotaStatsText(env, db, bind.member_sub, babyName(await realNameOf(env, db, bind.member_sub).catch(() => ""))));
          // 已綁定卻還看到舊選單時，順手掛上已綁定選單。
          if (!bind.menu_id) await linkBoundMenu(env, db, userId).catch(() => undefined);
        } else {
          const { code } = await bindCodeFor(env, db, userId);
          await reply(env, ev.replyToken, await T("unbound", { 綁定連結: bindLink(origin, code) }));
        }
        continue;
      }
      // 傳「說明」（打字；下方選單原本的「使用說明」，杜杜龍 2026-12-16）：回使用說明；還沒綁定的人後面接綁定連結。
      if (kind === "text" && isHelpWord(text)) {
        const mine = bind ? await lockerCodePath(env, bind.member_sub).catch(() => null) : null;
        const help = await T("help", { 儲存櫃連結: `${origin}/${mine ?? "learning?tab=locker&openExternalBrowser=1"}`, 收回天數: await undoDaysOf(db) });
        if (bind) await reply(env, ev.replyToken, help);
        else {
          const { code } = await bindCodeFor(env, db, userId);
          await reply(env, ev.replyToken, `${help}\n\n${await T("unbound", { 綁定連結: bindLink(origin, code) })}`);
        }
        continue;
      }
      // 打字問問題、聊天（杜杜龍 2026-12-12）：沒有網址的文字先判斷是不是聊天（`chatOrSave`）；是聊天就回固定說明「這個LINE是機器人…」，
      // 不存進儲存櫃、不進收件匣。還沒綁定的人，60 秒內第一次再附上綁定連結。
      if (kind === "text" && text.trim() && !extractUrls(text).length) {
        const cs = chatOrSave(text);
        if (cs.chat) {
          // 還沒綁定的人打字：只回綁定連結（先綁定才用得到儲存櫃，杜杜龍 2026-12-16 不再和「機器人無法回答」放在一起）；已綁定的人才回「這是機器人」。
          if (!bind) {
            const { code } = await bindCodeFor(env, db, userId);
            await db.prepare("UPDATE line_bind_codes SET last_reply_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE line_user_id = ?").bind(userId).run();
            await reply(env, ev.replyToken, await T("unbound", { 綁定連結: bindLink(origin, code) }));
          } else await reply(env, ev.replyToken, await T("botOnly"));
          continue;
        }
        text = cs.text;
      }
      // 純文字（沒有網址）也收：存成一個文字檔（杜杜龍 2026-12-12）；聊天已在上面先回掉了。
      const hasContent = kind !== "text" || text.trim().length > 0;
      if (hasContent) await db.prepare("INSERT OR IGNORE INTO line_inbox (message_id, line_user_id, kind, file_name, file_size, text, replied, duration_ms) VALUES (?, ?, ?, ?, ?, ?, ?, ?)").bind(m.id, userId, kind, (m.fileName ?? "").slice(0, 200), Number(m.fileSize) || 0, text, bind ? 0 : 1, Math.max(0, Math.round(Number(m.duration) || 0))).run();
      if (!bind) {
        const { code, lastReplyAt } = await bindCodeFor(env, db, userId);
        if (!recently(lastReplyAt)) {
          await db.prepare("UPDATE line_bind_codes SET last_reply_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE line_user_id = ?").bind(userId).run();
          await reply(env, ev.replyToken, `${await T("unbound", { 綁定連結: bindLink(origin, code) })}${hasContent ? `

${await T("held", { 保留天數: HOLD_DAYS, 保留到: holdUntilText() })}` : ""}`);
        }
        // 還沒綁定：照片、影片、音檔、檔案收到就先從 LINE 下載暫存（杜杜龍 2026-12-16：保留 7 天要寫清楚，不能靠 LINE 不確定的保存期限）。
        // 大檔背景存不完，交給每 10 分鐘的排程 holdLineInbox。
        if (hasContent && kind !== "text" && (Number(m.fileSize) || 0) <= BIG_FILE_BYTES) jobs.push(holdOne(env, db, m.id!).catch(() => undefined));
        continue;
      }
      // 每一則都回（杜杜龍 2026-12-11：使用者要確定每個檔案都有收到；回覆訊息不扣額度，每則訊息各有自己的回覆權）。
      // 稱呼（杜杜龍 2026-12-12 最新）：本名去掉姓氏、不加獎銜，後面加「寶貝」（例：杜建龍 → 建龍寶貝）；查不到本名就不加。
      const hello = babyName(await realNameOf(env, db, bind.member_sub).catch(() => ""));
      const say = async (t0: string, extra: LineMessage[] = []) => {
        const t = politeReply(hello, t0);
        bind.last_reply_at = new Date().toISOString();
        await db.prepare("UPDATE line_binds SET last_reply_at = ? WHERE line_user_id = ?").bind(bind.last_reply_at, userId).run();
        await reply(env, ev.replyToken, t, extra);
      };
      if (!hasContent) {
        const mine = await lockerCodePath(env, bind.member_sub).catch(() => null);
        await say(await T("emptyText", { 儲存櫃連結: `${origin}/${mine ?? "learning?tab=locker&openExternalBrowser=1"}` }));
        continue;
      }
      const dest = await destinationOf(env, db, bind).catch((e) => {
        if (e instanceof CentralBusy) return null;
        throw e;
      });
      // 會員中心這次沒有回答：東西留在收件匣，每 10 分鐘的排程會自動存進去；這裡回一次就好，存好不再另外通知。
      if (!dest) {
        await db.prepare("UPDATE line_inbox SET replied = 1 WHERE message_id = ?").bind(m.id).run();
        await say(`收到了！系統正在忙，幾分鐘後會自動存進你的${LOCKER_NAME}，不用再傳一次。`);
        continue;
      }
      if (!dest.owner) {
        await db.prepare("UPDATE line_inbox SET status = 'skip', replied = 1, error = ? WHERE message_id = ?").bind(coded("E01", dest.reason), m.id).run();
        await say(`${dest.reason}\n代碼：${lineErrorTag("E01", m.id)}\n可長按複製給管理員`);
        continue;
      }
      // 先處理這一則、再回覆結果（杜杜龍 2026-12-11：重複的檔案要告知不存）。
      // 同一批傳送的只回一次（杜杜龍 2026-12-12）：每則處理完先等一下，後面還有新訊息就交給最後那一則回；最後那一則等整批處理完，一次回報全部結果。
      const where = `${dest.mine ? "你" : `「${dest.ownerName}」`}的${LOCKER_NAME}`;
      // 連結＝會員編號網址 /TW9475831/LINE（杜杜龍 2026-12-12）；會員中心查不到編號才用「我」頁的網址。
      const codePath = await lockerCodePath(env, dest.owner).catch(() => null);
      // 會員編號網址保持乾淨、不加任何參數（杜杜龍 2026-12-12）。
      const link = codePath ? `${origin}/${codePath}` : `${origin}/learning?tab=locker&openExternalBrowser=1`;
      const msgId = m.id;
      const started = Date.now();
      jobs.push(
        (async () => {
          // 大檔（已知大小超過 25MB）不在這裡處理：背景只有約 30 秒存不完，交給排程，這裡先回「已收到、處理中」。
          let big = (Number(m.fileSize) || 0) > BIG_FILE_BYTES;
          // 大檔先比對重複（杜杜龍 2026-12-12：本人重複傳的檔案要告知重複、不處理）：同類型、同大小（其他檔案再加同檔名）已經有了，就直接標成重複、不交給排程下載。
          if (big && dest.owner) {
            const k = kind === "video" ? "video" : kind === "audio" ? "file" : lockerKindOf("", m.fileName ?? "");
            const same = await sameSizeItem(db, dest.owner, k, Number(m.fileSize), m.fileName ?? "").catch(() => null);
            if (same) {
              await db.prepare("UPDATE line_inbox SET status = 'skip', error = ? WHERE message_id = ?").bind(`dup:${await duplicateTextFor(db, k, same)}`, msgId).run();
              big = false;
            }
          }
          const work = big || (await db.prepare("SELECT status FROM line_inbox WHERE message_id = ?").bind(msgId).first<{ status: string }>())?.status === "skip" ? Promise.resolve({ done: 0, failed: 0 }) : processLineInbox(env, db, { userId, messageId: msgId, budgetSec: 20 });
          let timer: ReturnType<typeof setTimeout> | undefined;
          await Promise.race([work.then(() => true, () => true), new Promise<false>((r) => (timer = setTimeout(() => r(false), WORK_WAIT_MS)))]);
          clearTimeout(timer);
          await sleep(batchQuietMs);
          const later = await db.prepare("SELECT 1 AS x FROM line_inbox WHERE line_user_id = ?1 AND replied = 0 AND rowid > (SELECT rowid FROM line_inbox WHERE message_id = ?2) LIMIT 1").bind(userId, msgId).first();
          if (!later) {
            // 我是這一批的最後一則：等其他則處理完（最多等到收到後 45 秒），再一次回報。很久以前留下來的（超過 10 分鐘）不算這一批。
            await db.prepare("UPDATE line_inbox SET replied = 1 WHERE line_user_id = ? AND replied = 0 AND created_at < strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-10 minutes')").bind(userId).run();
            while (Date.now() - started < REPLY_BY_MS) {
              // 只等「正在存」的；還沒開始的大檔（交給排程）不用等。
              const busy = await db.prepare("SELECT 1 AS x FROM line_inbox WHERE line_user_id = ? AND replied = 0 AND (status = 'work' OR (status = 'pending' AND tries = 0 AND file_size <= ?)) LIMIT 1").bind(userId, BIG_FILE_BYTES).first();
              if (!busy) break;
              await sleep(Math.max(batchQuietMs / 2, 50));
            }
            const { results: found } = await db.prepare("SELECT message_id, kind, status, error, file_name, text FROM line_inbox WHERE line_user_id = ? AND replied = 0 ORDER BY rowid LIMIT 60").bind(userId).all<BatchRow & { message_id: string }>();
            // 逐則搶下「由我回報」（同時有兩個執行個體在跑時，同一則只會被回報一次）。
            const results: BatchRow[] = [];
            for (const r of found) if ((await db.prepare("UPDATE line_inbox SET replied = 1 WHERE message_id = ? AND replied = 0").bind(r.message_id).run()).meta?.changes) results.push(r);
            // 存好的附一張「收回」卡片；中心管理者的照片像課表／EDM 時卡片上多一顆「上架」（杜杜龍 2026-12-16）。卡片出錯不影響回覆。
            // 這一批「誰看得到」（杜杜龍 2026-12-16 五種權限）：最後一則訊息掛快速回覆按鈕，按了這一批一起設定（沒按＝我的團隊）。
            // 創辦人王儷凱老師一律不問，直接是「寰宇白金以上」（例外清單，設定頁可以查看）。
            const founder = await isFounder(db, bind.member_sub).catch(() => false);
            // 上傳成功＝一張「按鈕卡片」（稱呼＋讚美、上傳狀態、開放給誰看、收回）＋一則只有網址的純文字（杜杜龍 2026-12-16 第三版：
            // 網址要能複製轉傳才用純文字；只存好 1 個＝那個檔案的專屬網址，多個＝儲存櫃個人首頁；純文字不再放讚美）。
            let textLink = link;
            let single = false;
            let pubText = "";
            const extra = await (async (): Promise<LineMessage[]> => {
              const ids = results.filter((r) => r.status === "done" && r.message_id).map((r) => r.message_id!);
              const items = ids.length ? await savedItemsOf(db, ids) : [];
              if (!items.length) return [];
              // 小編專區等照片中（按了 EDM 或課表月份 30 分鐘內）：照片直接上架到他的中心，回「已上架」按鈕卡片（杜杜龍 2026-12-16）。
              const mode = dest.mine ? await editorModeOf(db, userId) : null;
              if (mode) {
                const pub = await editorPublish(env, db, origin, { userId, mode, items, greet: editorPraise(hello) });
                if (pub) {
                  const t = pub[0] as { type: string; text?: string };
                  if (t.type === "text" && t.text) (textLink = ""), (pubText = t.text);
                  return t.type === "text" ? pub.slice(1) : pub;
                }
              }
              const undoId = await newUndo(db, { userId, sub: bind.member_sub, kind: "save", label: itemsLabel(items), data: { items: items.map((i) => i.id) } });
              const offers = dest.mine && items.some((i) => i.kind === "image") ? await buildOffers(env, db, { userId, sub: bind.member_sub, itemIds: items.map((i) => i.id), deadline: started + OFFER_BY_MS }).catch(() => []) : [];
              if (items.length === 1 && dest.owner) {
                const own = (await levelLinks(env, db, origin, dest.owner, [items[0]!.id], false).catch(() => []))[0];
                if (own) (textLink = own), (single = true);
              }
              const [labels, platinumBadge] = await Promise.all([levelLabelsOf(db), platinumBadgeOf(db)]);
              const status = [doneSummary(results, where), ...batchReplyText(results, where, "", true).split("\n").filter((t) => t.trim())];
              return [savedCard({ undoId, count: items.length, kinds: items.map((i) => i.kind), days: await undoDaysOf(db), offers, greet: praiseLine(hello), status, level: founder ? FOUNDER_LOCKER_LEVEL : "ask", now: founder || !dest.owner ? undefined : (await lockerDefault(db, dest.owner, "line"))?.level, labels, platinumBadge })];
            })().catch((e) => (console.error("line card", e instanceof Error ? e.message : "error"), [] as LineMessage[]));
            if (extra.length || pubText) {
              bind.last_reply_at = new Date().toISOString();
              await db.prepare("UPDATE line_binds SET last_reply_at = ? WHERE line_user_id = ?").bind(bind.last_reply_at, userId).run();
              // 聊天「LINE助理」要記下這則網址（杜杜龍 2026-12-18：那裡只顯示上傳成功的網址）；整批上傳可能在別的執行個體回覆，這裡再登記一次回覆對象。
              if (ev.replyToken) replyUser.set(ev.replyToken, userId);
              await reply(env, ev.replyToken, pubText || (single ? `按此開啟檔案 👉 ${textLink}` : `按此開啟我的儲存櫃 👉 ${link}`), extra);
            } else if (results.length) await say(batchReplyText(results, where, link, false, results.length === 1 ? await waitLink(env, db, origin, dest.owner, results[0]!) : ""));
          }
          await work.catch(() => undefined);
        })().catch(async (e) => {
          // 任何沒料到的錯誤也要告知（杜杜龍 2026-12-11）。
          console.error("line reply", e instanceof Error ? e.message : "error");
          logLineError(msgId, "E99", e instanceof Error ? e.message : String(e));
          await reply(env, ev.replyToken, await T("error", { 代碼: lineErrorTag("E99", msgId) })).catch(() => undefined);
        }),
      );
    } catch (e) {
      // 連這裡都出錯也要回覆（杜杜龍 2026-12-12：不可以已讀不回）。
      console.error("line event", e instanceof Error ? e.message : "error");
      logLineError(ev.message?.id, "E99", e instanceof Error ? e.message : String(e));
      await reply(env, ev.replyToken, await T("error", { 代碼: lineErrorTag("E99", ev.message?.id) }).catch(() => "⚠️ 處理時發生錯誤，請稍後再傳一次。")).catch(() => undefined);
    }
  }
  return jobs;
}

/** 會員中心這次沒有回答，不知道他符不符合資格：東西先留在收件匣，排程會再存（不可以回「不符合資格」）。 */
export class CentralBusy extends Error {
  constructor() {
    super("會員中心這次沒有回答，稍後再存");
  }
}
/** 資格查不到（CentralBusy）或容量查不到（busy()）：都是會員中心這次沒有回答，不是檔案的問題。 */
const isCentralBusy = (e: unknown) => e instanceof CentralBusy || (e instanceof HttpError && e.code === "identity_busy");
/** 會員中心一直沒有回答時，最多等多久（從收到或綁定起算），以及一輪裡幾位會員都沒有回答就先停。 */
const BUSY_MAX_MS = 24 * 3600_000;
const BUSY_STOP = 3;
/**
 * 這個 LINE 帳號傳來的東西放進自己的儲存櫃（共同協作者已於杜杜龍 2026-12-16 永久移除）；自己不符合資格就不收；會員中心沒有回答就丟 CentralBusy。
 */
export async function destinationOf(env: Env, db: D1Database, bind: { member_sub: string }): Promise<{ owner: string | null; ownerName: string; mine: boolean; reason: string }> {
  const me = bind.member_sub;
  const { state, facts } = await lineOwnerState(env, db, me);
  if (state === "unknown" || (facts.unsure && !(await lockerRow(db, me)))) throw new CentralBusy();
  if (state === "yes") {
    const row = await ensureLocker(db, me, facts);
    return { owner: row.owner_sub, ownerName: row.owner_name, mine: true, reason: "" };
  }
  const cfg = (await loadConfig(db)).app;
  const rankMap = await ranks(db);
  const rankName = rankMap.get(lockerGateRank(cfg, rankMap))?.name ?? "指定獎銜";
  return { owner: null, ownerName: "", mine: false, reason: `「${LOCKER_NAME}」目前開放給「${rankName}」以上的會員使用。` };
}

const pad = (n: number) => String(n).padStart(2, "0");
/** 沒有檔名的照片、影片、語音：用台灣時間命名。 */
function stampName(prefix: string, iso: string, ext: string): string {
  const d = new Date(Date.parse(iso) + 8 * 3600_000);
  return `${prefix}_${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}_${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}${pad(d.getUTCSeconds())}.${ext}`;
}
const EXT_OF_TYPE: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/gif": "gif", "image/webp": "webp", "video/mp4": "mp4", "video/quicktime": "mov", "audio/mp4": "m4a", "audio/x-m4a": "m4a", "audio/mpeg": "mp3", "audio/aac": "aac" };

type InboxRow = { message_id: string; line_user_id: string; kind: string; file_name: string; file_size: number; text: string; tries: number; created_at: string; /** 這個 LINE 帳號綁定的時間（處理收件匣時帶出）。 */ bound_at?: string; duration_ms?: number; /** 還沒綁定時先暫存的檔案（R2 鍵；空字串＝沒有暫存，直接向 LINE 拿）。 */ media_ref?: string };

/**
 * 還沒綁定時傳來的內容保留幾天（杜杜龍 2026-12-16「要寫清楚，不可能無限期」）：
 * 照片、影片、音檔、檔案收到就先從 LINE 下載暫存到 R2（`line-hold/訊息編號`，影片的預覽圖 `.preview`）；
 * 期限內綁定就自動存進儲存櫃，存好就刪暫存；超過期限，暫存檔與收件匣紀錄都刪掉（`cleanLineInbox`）。
 */
export const HOLD_DAYS = 7;
const HOLD_SQL = `strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-${HOLD_DAYS} days')`;
const holdKey = (id: string) => `line-hold/${id.replace(/[^\w-]/g, "_")}`;
/** 保留到哪一天（台灣時間，例：12月23日）。 */
export function holdUntilText(now = Date.now()): string {
  const d = new Date(now + HOLD_DAYS * 86400_000 + 8 * 3600_000);
  return `${d.getUTCMonth() + 1}月${d.getUTCDate()}日`;
}

/** 把一則還沒綁定的訊息內容從 LINE 下載暫存。已綁定、已暫存、文字或連結就不做。成功回 true。 */
export async function holdOne(env: Env, db: D1Database, messageId: string): Promise<boolean> {
  const bucket = env.MEDIA;
  if (!bucket || !env.LINE_CHANNEL_ACCESS_TOKEN) return false;
  const row = await db.prepare(`SELECT i.message_id, i.kind, i.tries FROM line_inbox i WHERE i.message_id = ? AND i.media_ref = '' AND i.status = 'pending' AND i.kind IN ('image', 'video', 'audio', 'file') AND i.created_at >= ${HOLD_SQL} AND NOT EXISTS (SELECT 1 FROM line_binds b WHERE b.line_user_id = i.line_user_id)`).bind(messageId).first<{ message_id: string; kind: string; tries: number }>();
  if (!row) return false;
  const key = holdKey(row.message_id);
  const fail = (code: string, msg: string) => db.prepare("UPDATE line_inbox SET status = 'fail', error = ? WHERE message_id = ?").bind(coded(code, msg), row.message_id).run();
  try {
    const res = await fetcher(`${DATA_API}/v2/bot/message/${encodeURIComponent(row.message_id)}/content`, { headers: auth(env), signal: AbortSignal.timeout(20_000) });
    if (res.status === 404 || res.status === 410) return void (await fail("E02", "LINE 已經不保留這個檔案了，請重新傳一次")), false;
    if (!res.ok || !res.body) throw Error(`讀取 LINE 內容失敗（${res.status}）`);
    const type = (res.headers.get("content-type") ?? "").split(";")[0]!.trim().toLowerCase() || "application/octet-stream";
    const maxMb = (await loadConfig(db)).app.lockerFileMaxMb;
    if ((Number(res.headers.get("content-length")) || 0) > maxMb * 1024 * 1024) return void (await res.body.cancel().catch(() => undefined), await fail("E03", `檔案超過單檔上限 ${maxMb}MB`)), false;
    await streamToR2(bucket, key, res.body as ReadableStream<Uint8Array>, type, maxMb * 1024 * 1024);
    if (row.kind === "video") {
      const p = await fetcher(`${DATA_API}/v2/bot/message/${encodeURIComponent(row.message_id)}/content/preview`, { headers: auth(env), signal: AbortSignal.timeout(8000) }).catch(() => null);
      if (p?.ok) await bucket.put(`${key}.preview`, await p.arrayBuffer(), { httpMetadata: { contentType: "image/jpeg" } }).catch(() => undefined);
    }
    await db.prepare("UPDATE line_inbox SET media_ref = ? WHERE message_id = ?").bind(key, row.message_id).run();
    return true;
  } catch (e) {
    await bucket.delete(key).catch(() => undefined);
    if (e instanceof Error && /too_large|超過/.test(e.message)) await fail("E03", `檔案超過單檔上限`);
    else await db.prepare("UPDATE line_inbox SET tries = tries + 1 WHERE message_id = ?").bind(row.message_id).run();
    return false;
  }
}

/** 排程：還沒綁定、還沒暫存的檔案（背景沒做完、大檔）補下載暫存。最多試 6 次。 */
export async function holdLineInbox(env: Env, db: D1Database, budgetSec = 60): Promise<number> {
  const until = Date.now() + budgetSec * 1000;
  const { results } = await db.prepare(`SELECT i.message_id FROM line_inbox i WHERE i.media_ref = '' AND i.status = 'pending' AND i.tries < 6 AND i.kind IN ('image', 'video', 'audio', 'file') AND i.created_at >= ${HOLD_SQL} AND NOT EXISTS (SELECT 1 FROM line_binds b WHERE b.line_user_id = i.line_user_id) ORDER BY i.created_at LIMIT 30`).all<{ message_id: string }>();
  let n = 0;
  for (const r of results) {
    if (Date.now() > until) break;
    if (await holdOne(env, db, r.message_id)) n++;
  }
  return n;
}

/** 存好之後的提醒：別的會員也存過一樣的（寫出本名）。沒有就回空字串。 */
async function sameNote(db: D1Database, ids: (string | null)[], what: string): Promise<string> {
  const names = new Set<string>();
  for (const id of ids) if (id) for (const n of await sameElsewhere(db, id).catch(() => [])) names.add(n);
  return names.size ? `提醒：${[...names].slice(0, 5).join("、")}也存過一樣的${what}。` : "";
}
const doneWith = (note: string) => (note ? `done:${note}` : "done");

/** LINE 傳來的檔案預設是「自訂」時，把條件補到這則訊息存好的檔案上（杜杜龍 2026-12-22）。 */
async function saveLineRule(db: D1Database, owner: string, messageId: string): Promise<void> {
  const d = await lockerDefault(db, owner, "line");
  if (d?.level !== "custom" || !d.rule) return;
  await db.prepare("UPDATE locker_items SET level_rule = ? WHERE owner_sub = ? AND level = 'custom' AND level_rule IS NULL AND (src_ref = ? OR substr(src_ref, 1, ?) = ?)").bind(JSON.stringify(d.rule), owner, messageId, messageId.length + 1, `${messageId}#`).run();
}

/** 把收件匣裡一則訊息存進儲存櫃。成功回 "done"；暫時拿不到（LINE 還在轉檔、連線失敗）丟出例外讓排程重試；確定不能存回 "skip:原因"。 */
async function storeOne(env: Env, db: D1Database, row: InboxRow, bind: Bind): Promise<string> {
  const dest = await destinationOf(env, db, bind);
  if (!dest.owner) return `skip:${coded("E01", dest.reason)}`;
  // 誰看得到（杜杜龍 2026-12-16；2026-12-21 預設改「公開」）：當下就存成預設（LOCKER_LEVEL_DEFAULT＝公開），主人可按回覆下面的按鈕改；創辦人固定「寰宇白金以上」、不用問（永久不可改）。
  // 2026-12-22 杜杜龍：會員可在儲存櫃設定改「LINE 傳來的檔案」預設；設成「自訂」的條件由 saveLineRule 補上（補上之前只有主人看得到，不會外流）。
  // 2026-12-21 杜杜龍：收到的當下就直接存成「公開」，不再等主人選（不再標 level_pending），訂閱通知照一般檔案只發一次；主人之後仍可在卡片上改。
  const lv = (await isFounder(db, bind.member_sub).catch(() => false)) ? { level: FOUNDER_LOCKER_LEVEL } : { level: (await lockerDefault(db, dest.owner, "line"))?.level ?? LOCKER_LEVEL_DEFAULT };
  const who = { sub: bind.member_sub, name: (await db.prepare("SELECT name FROM member_profiles WHERE sub = ?").bind(bind.member_sub).first<{ name: string }>())?.name || bind.line_name || "會員" };
  if (row.kind === "text") {
    const urls = extractUrls(row.text);
    if (!urls.length) {
      // 純文字：存成文字檔，檔名＝文字開頭（最多 30 個字），點開就是全文；一模一樣的文字再傳一次算重複。
      const body = row.text.trim();
      const title = (body.split(/\r?\n/)[0] ?? "").replace(/[\\/:*?"<>|]/g, " ").trim().slice(0, 30) || "文字";
      const id = await addLockerFile(env, db, { owner: dest.owner, by: who, source: "line", name: `${title}.txt`, mime: "text/plain", data: new TextEncoder().encode(`\uFEFF${body}`).buffer as ArrayBuffer, srcRef: row.message_id, ...lv });
      return doneWith(await sameNote(db, [id], "文字"));
    }
    let saved = 0;
    let dups = 0;
    let sph = 0; // 視頻號連結：背景下載成影片（杜杜龍 2026-12-22）；只在這一次回覆說明，下載好不再通知
    const linkIds: (string | null)[] = [];
    for (let i = 0; i < urls.length; i++) {
      try {
        const id = await addLockerLink(db, { owner: dest.owner, by: who, source: "line", url: urls[i]!, srcRef: `${row.message_id}#${i}`, ...lv });
        if (id) (saved++, linkIds.push(id));
        if (await startGrab(env, db, id).catch(() => false)) sph++;
      } catch (e) {
        if (e instanceof LockerError && e.code === "duplicate") dups++;
        else throw e;
      }
    }
    if (!saved && dups) return `dup:${dups === 1 ? "這個連結已經存過了，這次不重複存。" : `這 ${dups} 個連結都已經存過了，這次不重複存。`}`;
    const note = [sph ? "提醒：視頻號影片正在下載成 MP4，幾分鐘後會在雲頻道自動換成影片。" : "", await sameNote(db, linkIds, "連結")].filter(Boolean).join("\n");
    return dups ? `done:${saved} 個連結已存好；另外 ${dups} 個之前存過，沒有重複存。${note ? `\n${note}` : ""}` : doneWith(note);
  }
  // 還沒綁定時先暫存過的：從暫存拿（杜杜龍 2026-12-16 保留 7 天）；暫存已被清掉就當成 LINE 不保留。
  const held = row.media_ref && env.MEDIA ? await env.MEDIA.get(row.media_ref) : null;
  if (row.media_ref && !held) return `skip:${coded("E02", `已超過 ${HOLD_DAYS} 天保留期限，請重新傳一次`)}`;
  const res = held
    ? new Response(held.body as unknown as ReadableStream, { headers: { "content-type": held.httpMetadata?.contentType ?? "application/octet-stream", "content-length": String(held.size) } })
    : await fetcher(`${DATA_API}/v2/bot/message/${encodeURIComponent(row.message_id)}/content`, { headers: auth(env), signal: AbortSignal.timeout(20_000) });
  if (res.status === 202 || res.status >= 500 || res.status === 429) throw Error(`LINE 內容還沒準備好（${res.status}）`);
  if (res.status === 404 || res.status === 410) return `skip:${coded("E02", "LINE 已經不保留這個檔案了，請重新傳一次")}`;
  if (!res.ok || !res.body) throw Error(`讀取 LINE 內容失敗（${res.status}）`);
  const type = (res.headers.get("content-type") ?? "").split(";")[0]!.trim().toLowerCase() || "application/octet-stream";
  const size = Number(res.headers.get("content-length")) || row.file_size || 0;
  const ext = EXT_OF_TYPE[type] ?? (row.kind === "image" ? "jpg" : row.kind === "video" ? "mp4" : row.kind === "audio" ? "m4a" : "bin");
  const name = row.file_name || stampName(row.kind === "image" ? "LINE照片" : row.kind === "video" ? "LINE影片" : row.kind === "audio" ? "LINE語音" : "LINE檔案", row.created_at, ext);
  const base = { owner: dest.owner, by: who, source: "line" as const, name, mime: row.kind === "file" && type === "application/octet-stream" ? "" : type, srcRef: row.message_id, durationSec: (row.duration_ms ?? 0) / 1000, ...lv };
  if (row.kind === "image" && size <= 40 * 1024 * 1024) {
    const id = await addLockerFile(env, db, { ...base, mime: type.startsWith("image/") ? type : "image/jpeg", data: await res.arrayBuffer() });
    return doneWith(await sameNote(db, [id], "照片"));
  }
  // 影片的預覽圖（LINE 提供）：當縮圖用；拿不到就沒有縮圖。
  let thumb: ArrayBuffer | null = null;
  if (row.kind === "video" && held) {
    const p = await env.MEDIA!.get(`${row.media_ref}.preview`).catch(() => null);
    thumb = p ? await new Response(p.body as unknown as ReadableStream).arrayBuffer() : null;
  } else if (row.kind === "video") {
    try {
      const p = await fetcher(`${DATA_API}/v2/bot/message/${encodeURIComponent(row.message_id)}/content/preview`, { headers: auth(env), signal: AbortSignal.timeout(8000) });
      if (p.ok) thumb = await p.arrayBuffer();
    } catch {
      thumb = null;
    }
  }
  const id = await addLockerFile(env, db, { ...base, mime: row.kind === "video" && !type.startsWith("video/") ? "video/mp4" : base.mime, stream: res.body as ReadableStream<Uint8Array>, size, thumb });
  return doneWith(await sameNote(db, [id], row.kind === "video" ? "影片（依檔案大小判斷）" : "檔案"));
}

/**
 * 處理收件匣（背景、排程共用）：已綁定的人、還沒處理的訊息，由舊到新走一遍，**同一則一輪最多試一次**
 * （2026-12-25；以前失敗的會在同一輪馬上再試，幾秒鐘就把 6 次用完、標成失敗）。
 * 暫時失敗的最多試 6 次（排程每 10 分鐘一輪，等於一小時）；卡在「處理中」超過 6 分鐘的當成沒處理過。
 * 會員中心這次沒有回答（資格或容量查不到）不算失敗：同一位會員的都留到下一輪，最多等 1 天；一輪有 3 位都沒有回答＝會員中心斷線，先停、下一輪再來。
 */
export async function processLineInbox(env: Env, db: D1Database, opts: { userId?: string; budgetSec?: number; /** 只處理這一則（收到訊息時先處理、再回覆結果）。 */ messageId?: string } = {}): Promise<{ done: number; failed: number }> {
  if (!env.LINE_CHANNEL_ACCESS_TOKEN || !env.MEDIA) return { done: 0, failed: 0 };
  const until = Date.now() + (opts.budgetSec ?? 120) * 1000;
  let done = 0;
  let failed = 0;
  // 背景被中斷而卡在「處理中」的，6 分鐘後當成沒處理過（下一次排程接手）；已經試滿 6 次的標成失敗，不可以一直顯示「正在存」。
  await db.prepare("UPDATE line_inbox SET status = CASE WHEN tries < 6 THEN 'pending' ELSE 'fail' END, error = CASE WHEN tries < 6 THEN error ELSE ? END WHERE status = 'work' AND updated_at < strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-6 minutes')").bind(coded("E09", "試了 6 次都沒有存完，請重新傳一次")).run();
  // 剛綁定（只給 userId）：綁定前暫存沒成功的次數不算，重新開始。
  if (opts.userId && !opts.messageId) await db.prepare("UPDATE line_inbox SET tries = 0 WHERE line_user_id = ? AND status = 'pending' AND tries > 0").bind(opts.userId).run();
  let last: InboxRow | null = null; // 走到哪一則了
  const waiting: string[] = []; // 這一輪會員中心沒有回答的 LINE 帳號
  while (Date.now() < until) {
    const row: InboxRow | null = await db
      .prepare(`SELECT i.message_id, i.line_user_id, i.kind, i.file_name, i.file_size, i.text, i.tries, i.created_at, i.media_ref, i.duration_ms, b.bound_at FROM line_inbox i JOIN line_binds b ON b.line_user_id = i.line_user_id WHERE i.status = 'pending' AND i.tries < 6 AND i.created_at >= ${HOLD_SQL} ${opts.userId ? "AND i.line_user_id = ?" : ""} ${opts.messageId ? "AND i.message_id = ?" : ""} ${last ? "AND (i.created_at, i.message_id) > (?, ?)" : ""} ${waiting.length ? `AND i.line_user_id NOT IN (${waiting.map(() => "?").join(", ")})` : ""} ORDER BY i.created_at, i.message_id LIMIT 1`)
      .bind(...(opts.userId ? [opts.userId] : []), ...(opts.messageId ? [opts.messageId] : []), ...(last ? [last.created_at, last.message_id] : []), ...waiting)
      .first<InboxRow>();
    if (!row) break;
    last = row;
    // 先搶下這一則（別的執行個體同時在跑時，只有一個搶得到）。
    const took = await db.prepare("UPDATE line_inbox SET status = 'work', tries = tries + 1, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE message_id = ? AND status = 'pending'").bind(row.message_id).run();
    if (!took.meta?.changes) continue;
    const mark = (status: string, error = "", tries: number | null = null) => db.prepare("UPDATE line_inbox SET status = ?, error = ?, tries = COALESCE(?, tries), updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE message_id = ?").bind(status, error.slice(0, 300), tries, row.message_id).run();
    try {
      const bind = await bindOf(db, row.line_user_id);
      if (!bind) {
        await mark("pending");
        break;
      }
      const r = await storeOne(env, db, row, bind);
      if (row.media_ref) await dropHold(env, row.media_ref);
      if (r.startsWith("done")) {
        await saveLineRule(db, bind.member_sub, row.message_id).catch((e) => console.error("line rule", e instanceof Error ? e.message : "error"));
        await mark("done", r.slice(5));
        done++;
      } else {
        await mark("skip", r.startsWith("dup:") ? r : r.slice(5));
        failed++;
      }
    } catch (e) {
      const msg = e instanceof Error ? e.message : "error";
      // 空間滿了、檔案太大：再試也一樣，直接標成失敗；其他（連線、LINE 還在轉檔）留給排程再試。
      if (e instanceof LockerError && e.code === "duplicate") await mark("skip", `dup:${msg}`);
      else if (isCentralBusy(e)) {
        waiting.push(row.line_user_id);
        const since = Math.max(Date.parse(row.created_at), Date.parse(row.bound_at ?? "") || 0);
        if (Date.now() - since > BUSY_MAX_MS) {
          await mark("fail", coded("E09", "超過 1 天都沒有存成功，請重新傳一次"));
          logLineError(row.message_id, "E09", "會員中心超過 1 天沒有回答");
        } else await mark("pending", coded("E07", "會員中心這次沒有回答，下一輪再存"), Math.max(1, row.tries)); // 次數不增加；至少記 1，等著回覆的那邊才知道已經試過
      } else if (e instanceof LockerError) {
        const code = e.code === "too_large" ? "E03" : e.code === "quota" ? "E04" : e.code === "bad_url" ? "E08" : "E09";
        await (row.media_ref ? dropHold(env, row.media_ref) : Promise.resolve());
        await mark("fail", coded(code, msg));
        if (code === "E09") logLineError(row.message_id, code, msg);
      } else {
        await mark(row.tries + 1 >= 6 ? "fail" : "pending", coded("E05", msg));
        if (row.tries + 1 >= 6) logLineError(row.message_id, "E05", `試了 6 次還是失敗：${msg}`);
      }
      failed++;
      if (!(e instanceof LockerError)) console.error("line store", msg);
      if ((opts.userId && !(e instanceof LockerError)) || waiting.length >= BUSY_STOP) break; // 這一輪先停，交給下一輪的排程
    }
  }
  return { done, failed };
}

const dropHold = (env: Env, key: string) => (env.MEDIA ? Promise.all([env.MEDIA.delete(key), env.MEDIA.delete(`${key}.preview`)]).catch(() => undefined) : Promise.resolve());

/**
 * 收件匣保留 30 天就清掉（已處理與失敗的紀錄）；沒人點的綁定代碼保留 90 天。每天的例行清理呼叫。
 * 還沒綁定的內容只保留 HOLD_DAYS（7）天（杜杜龍 2026-12-16）：超過就刪暫存檔與那幾則紀錄；已綁定但沒存成功、超過期限的暫存檔也刪。
 */
export async function cleanLineInbox(db: D1Database, env?: Env): Promise<void> {
  const { results: old } = await db.prepare(`SELECT message_id, media_ref FROM line_inbox WHERE media_ref <> '' AND created_at < ${HOLD_SQL} LIMIT 500`).all<{ message_id: string; media_ref: string }>().catch(() => ({ results: [] as { message_id: string; media_ref: string }[] }));
  if (env) for (const o of old) await dropHold(env, o.media_ref);
  if (old.length) await db.batch(old.map((o) => db.prepare("UPDATE line_inbox SET media_ref = '' WHERE message_id = ?").bind(o.message_id)));
  await db.prepare(`DELETE FROM line_inbox WHERE status = 'pending' AND created_at < ${HOLD_SQL} AND NOT EXISTS (SELECT 1 FROM line_binds b WHERE b.line_user_id = line_inbox.line_user_id)`).run();
  await db.prepare(`UPDATE line_inbox SET status = 'fail', error = ? WHERE status = 'pending' AND created_at < ${HOLD_SQL}`).bind(coded("E02", `已超過 ${HOLD_DAYS} 天保留期限，請重新傳一次`)).run(); // 已綁定、超過期限還沒存成的：處理收件匣不會再挑到，不可以一直顯示「正在存」
  await db.batch([db.prepare("DELETE FROM line_inbox WHERE created_at < strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-30 days')"), db.prepare("DELETE FROM line_bind_codes WHERE created_at < strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-90 days')"), db.prepare("DELETE FROM locker_bind_requests WHERE created_at < strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-1 days')")]);
}

/** 記下這個 LINE 帳號是不是官方帳號好友（follow／unfollow 事件或查詢結果）。 */
export async function setLineFollow(db: D1Database, userId: string, friend: boolean): Promise<void> {
  await db.prepare("INSERT INTO line_follow (line_user_id, friend, checked_at) VALUES (?, ?, strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) ON CONFLICT(line_user_id) DO UPDATE SET friend = excluded.friend, checked_at = excluded.checked_at").bind(userId, friend ? 1 : 0).run().catch(() => undefined);
}
/**
 * 這些 LINE 帳號裡有沒有「不是官方帳號好友」的（杜杜龍 2026-12-22）。紀錄超過一天或沒有紀錄：向 LINE 查個人資料
 * （GET /v2/bot/profile/{id}：200＝好友，404＝沒加或封鎖；免費、不是推播）。查不到（LINE 沒回應）就當作是好友，不打擾。
 */
export async function lineNotFriend(env: Env, db: D1Database, userIds: string[]): Promise<boolean> {
  if (!userIds.length || !env.LINE_CHANNEL_ACCESS_TOKEN) return false;
  const { results } = await db.prepare(`SELECT line_user_id AS id, friend, checked_at AS at FROM line_follow WHERE line_user_id IN (${userIds.map(() => "?").join(", ")})`).bind(...userIds).all<{ id: string; friend: number; at: string }>();
  const known = new Map(results.map((r) => [r.id, r]));
  const dayAgo = new Date(Date.now() - 86_400_000).toISOString();
  for (const id of userIds) {
    const k = known.get(id);
    if (k && k.at >= dayAgo) {
      if (!k.friend) return true;
      continue;
    }
    const r = await fetch(`${API}/v2/bot/profile/${encodeURIComponent(id)}`, { headers: auth(env) }).catch(() => null);
    if (!r || (r.status !== 200 && r.status !== 404)) continue;
    await setLineFollow(db, id, r.status === 200);
    if (r.status === 404) return true;
  }
  return false;
}
